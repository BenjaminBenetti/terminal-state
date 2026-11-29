// Task studio-surface-military-base-20261128-204709-01 (lane ARMOR): the ARMORED soldier zombie's pure rule (ai/armoredZombie.ts) and its
// stats (ai/brain.ts ARMORED_STATS / spawnStats precedence; ai/sprinter.ts: it never sprints).
import {describe, expect, it} from 'vitest';
import {
  ARMORED, ARMORED_LOOK_POOL, CALIBER_ARMOR_PEN, MELEE_ARMOR_PEN, OTHER_ARMOR_PEN, armorPenOf, defaultArmorPen, isArmored, newArmorState,
  pieceFor, resolveArmorHit, type ArmorSource, type ArmorState,
} from '../src/ai/armoredZombie';
import {ARMORED_STATS, IRRADIATED_STATS, SPRINTER_STATS, ZOMBIE_STATS, ZombieBrain, spawnStats} from '../src/ai/brain';
import {applySprinters, isSprinter, sprinterEligible} from '../src/ai/sprinter';
import {WEAPONS} from '../src/weapons/weapons';
import {ZOMBIE_BODIES, ZOMBIE_WEARABLES} from '../src/ai/outfits';
import type {ZombieSpawn} from '../src/gen/stationTypes';

const PISTOL: ArmorSource = {caliber: '9x19mm'};
const RIFLE: ArmorSource = {caliber: '5.56x45mm'};

/** Shots to kill (no falloff): every pellet of each shot on `part` through the rule; the head / limb multiplier as the game applies it. */
function shotsToKill(hp: number, src: ArmorSource, damage: number, pellets: number, part: 'head' | 'torso' | 'limb', mult = 1): number {
  const st = newArmorState();
  for (let shot = 1; shot < 500; shot++) {
    for (let p = 0; p < pellets; p++) hp -= resolveArmorHit(st, part, damage * mult, src).amount;
    if (hp <= 0) return shot;
  }
  return Infinity;
}

describe('armored rule: plate / helmet pass only armorPen, spend their hp, break off, then hits are full', () => {
  it('a torso hit on the standing plate passes pen x amount; the rest is spent on the plate (metal: deflected)', () => {
    const st = newArmorState();
    const r = resolveArmorHit(st, 'torso', 20, PISTOL);
    expect(r.amount).toBeCloseTo(20 * 0.15, 12);
    expect(r.absorbed).toBeCloseTo(17, 12);
    expect(r.deflected).toBe(true);
    expect(r.plateBroke || r.helmetBroke).toBe(false);
    expect(st.plateHp).toBeCloseTo(ARMORED.plateHp - 17, 12);
    expect(st.helmetHp).toBe(ARMORED.helmetHp); // the helmet is another piece
    expect(st.plate && st.helmet).toBe(true);
  });

  it('the breaking hit: the plate stops what it had left, the rest goes through; then torso hits are full and bare', () => {
    const st: ArmorState = {...newArmorState(), plateHp: 5};
    const r = resolveArmorHit(st, 'torso', 20, PISTOL);
    expect(r.plateBroke).toBe(true);
    expect(r.helmetBroke).toBe(false);
    expect(r.deflected).toBe(true); // (it still took the hit: sparks + the clang, not blood)
    expect(r.absorbed).toBe(5);
    expect(r.amount).toBeCloseTo(20 * 0.15 + (17 - 5), 12);
    expect(r.amount + r.absorbed).toBeCloseTo(20, 12); // nothing is lost or made up
    expect(st.plate).toBe(false);
    expect(st.plateHp).toBe(0);
    const after = resolveArmorHit(st, 'torso', 20, PISTOL);
    expect(after).toEqual({amount: 20, absorbed: 0, deflected: false, plateBroke: false, helmetBroke: false});
  });

  it('an exactly spent plate breaks on that hit (no zero-hp plate left standing)', () => {
    const st: ArmorState = {...newArmorState(), plateHp: 17};
    const r = resolveArmorHit(st, 'torso', 20, PISTOL);
    expect(r.plateBroke).toBe(true);
    expect(st.plate).toBe(false);
    expect(r.amount).toBeCloseTo(3, 12);
  });

  it('the helmet does the same for head hits (the part multiplier already in the amount: it applies to what gets through)', () => {
    const st = newArmorState();
    const head = 17 * WEAPONS.pistol.headMult;
    const r = resolveArmorHit(st, 'head', head, PISTOL);
    expect(r.amount).toBeCloseTo(head * 0.15, 12);
    expect(st.helmetHp).toBeCloseTo(ARMORED.helmetHp - head * 0.85, 12);
    expect(st.plateHp).toBe(ARMORED.plateHp);
    resolveArmorHit(st, 'head', head, PISTOL);
    expect(st.helmet).toBe(false);
    expect(resolveArmorHit(st, 'head', head, PISTOL).amount).toBe(head);
    expect(st.plate).toBe(true);
  });

  it('limbs are bare: full damage, no armour touched', () => {
    const st = newArmorState();
    for (let i = 0; i < 20; i++) expect(resolveArmorHit(st, 'limb', 13, RIFLE)).toEqual({amount: 13, absorbed: 0, deflected: false, plateBroke: false, helmetBroke: false});
    expect(st).toEqual(newArmorState());
    expect(pieceFor('limb')).toBeNull();
    expect(pieceFor('torso')).toBe('plate');
    expect(pieceFor('head')).toBe('helmet');
  });

  it('never zero: the least pen is ARMORED.minPen, so a stopped hit still hurts (and alerts) — even with armorPen 0', () => {
    const st = newArmorState();
    const r = resolveArmorHit(st, 'torso', 10, {armorPen: 0, caliber: '9x19mm'});
    expect(r.amount).toBeCloseTo(10 * ARMORED.minPen, 12);
    expect(r.amount).toBeGreaterThan(0);
    expect(armorPenOf({armorPen: -3})).toBe(ARMORED.minPen);
    expect(armorPenOf({armorPen: 4})).toBe(1);
    expect(armorPenOf({armorPen: Number.NaN, caliber: '12ga'})).toBe(0.2);
    // a non-positive amount is nothing (no piece hp spent)
    expect(resolveArmorHit(st, 'torso', 0, PISTOL)).toEqual({amount: 0, absorbed: 0, deflected: false, plateBroke: false, helmetBroke: false});
    expect(resolveArmorHit(st, 'torso', -5, PISTOL).amount).toBe(0);
  });

  it('armorPen 1 passes everything yet still dents the plate by nothing (a full-pen round)', () => {
    const st = newArmorState();
    const r = resolveArmorHit(st, 'torso', 30, {armorPen: 1});
    expect(r.amount).toBe(30);
    expect(r.absorbed).toBe(0);
    expect(st.plateHp).toBe(ARMORED.plateHp);
  });
});

describe('per-caliber defaults and the armorPen override', () => {
  it('9 mm 0.15 · 12 gauge 0.2 per pellet · 5.56 0.35 · .50 0.8 · melee 0.3 · other 0.25', () => {
    expect(defaultArmorPen({caliber: '9x19mm'})).toBe(0.15);
    expect(defaultArmorPen({caliber: '12ga'})).toBe(0.2);
    expect(defaultArmorPen({caliber: '5.56x45mm'})).toBe(0.35);
    for (const c of ['.50AE', '.50 AE', '50ae', '.50 Action Express']) expect(defaultArmorPen({caliber: c}), c).toBe(0.8);
    expect(defaultArmorPen({melee: {windup: 0.1}})).toBe(MELEE_ARMOR_PEN);
    expect(defaultArmorPen({caliber: '7.62x39mm'})).toBe(OTHER_ARMOR_PEN);
    expect(defaultArmorPen({})).toBe(OTHER_ARMOR_PEN);
    expect(CALIBER_ARMOR_PEN['50ae']).toBe(0.8);
  });

  it('the game\'s weapons resolve through their own caliber (no armorPen on them yet: lane ARMS sets it on the base guns)', () => {
    expect(armorPenOf(WEAPONS.pistol)).toBe(0.15);
    expect(armorPenOf(WEAPONS.rifle)).toBe(0.35);
    expect(armorPenOf(WEAPONS.shotgun)).toBe(0.2);
    expect(armorPenOf(WEAPONS.knife)).toBe(MELEE_ARMOR_PEN);
    for (const d of Object.values(WEAPONS)) {
      const p = armorPenOf(d);
      expect(p, d.id).toBeGreaterThanOrEqual(ARMORED.minPen);
      expect(p, d.id).toBeLessThanOrEqual(1);
    }
  });

  it('armorPen overrides the caliber default', () => {
    expect(armorPenOf({armorPen: 0.45, caliber: '5.56x45mm'})).toBe(0.45);
    expect(armorPenOf({armorPen: 0.2, caliber: '12ga'})).toBe(0.2);
    expect(armorPenOf({armorPen: 0.85, caliber: '.50AE'})).toBe(0.85);
    const st = newArmorState();
    expect(resolveArmorHit(st, 'torso', 22, {armorPen: 0.45, caliber: '5.56x45mm'}).amount).toBeCloseTo(9.9, 12);
  });
});

describe('the numbers (shots to kill at point blank, torso / head / limb)', () => {
  const hp = ZOMBIE_STATS.shambler.hp * ARMORED.hpScale;
  it('armored shambler: 140 hp; pistol 16 / 5 / 12, rifle 11 / 4 / 9, pump shotgun 2 blasts, Magistrate 3 (ordinary: 6 / 5 / 1 / 2)', () => {
    expect(hp).toBe(140);
    const P = WEAPONS.pistol, R = WEAPONS.rifle, S = WEAPONS.shotgun;
    expect(shotsToKill(hp, P, P.damage, 1, 'torso')).toBe(16);
    expect(shotsToKill(hp, P, P.damage, 1, 'head', P.headMult)).toBe(5);
    expect(shotsToKill(hp, P, P.damage, 1, 'limb', P.limbMult)).toBe(12);
    expect(shotsToKill(hp, R, R.damage, 1, 'torso')).toBe(11);
    expect(shotsToKill(hp, R, R.damage, 1, 'head', R.headMult)).toBe(4);
    expect(shotsToKill(hp, R, R.damage, 1, 'limb', R.limbMult)).toBe(9);
    expect(shotsToKill(hp, S, S.damage, S.pellets, 'torso')).toBe(2);
    // the ordinary shambler for comparison (no armour)
    expect(Math.ceil(100 / P.damage)).toBe(6);
    expect(Math.ceil(100 / R.damage)).toBe(5);
  });

  // lane ARMS's REAL base guns (weapons/baseArms.ts: Barrage 26 pen 0.45, Breacher 13 x 10 pen 0.2, Magistrate 74 pen 0.85) and the
  // ordinary pistol / rifle / pump shotgun (caliber defaults): torso / head / limb shots at point blank, armored vs the same type bare
  const table = (type: 'shambler' | 'coated', id: string, armored: boolean) => {
    const W = WEAPONS[id], h = ZOMBIE_STATS[type].hp * (armored ? ARMORED.hpScale : 1);
    const bare = (part: 'head' | 'torso' | 'limb', mult: number) => Math.ceil(h / (W.damage * W.pellets * mult));
    return (['torso', 'head', 'limb'] as const).map(part => {
      const mult = part === 'head' ? W.headMult : part === 'limb' ? W.limbMult : 1;
      return armored ? shotsToKill(h, W, W.damage, W.pellets, part, mult) : bare(part, mult);
    }).join('/');
  };
  it('the shots-to-kill table with the real weapon defs (armored vs bare)', () => {
    const rows: Record<string, string> = {};
    for (const type of ['shambler', 'coated'] as const) {
      for (const id of ['pistol', 'rifle', 'shotgun', 'barrage', 'breacher', 'magistrate']) rows[`${type} ${id}`] = `${table(type, id, true)} vs ${table(type, id, false)}`;
    }
    expect(rows).toEqual({
      'shambler pistol': '16/5/12 vs 6/3/9',
      'shambler rifle': '11/4/9 vs 5/2/6',
      'shambler shotgun': '2/1/2 vs 1/1/1',
      'shambler barrage': '11/4/8 vs 4/2/6',
      'shambler breacher': '3/1/2 vs 1/1/2',
      'shambler magistrate': '3/1/3 vs 2/1/2',
      'coated pistol': '21/8/20 vs 10/5/14',
      'coated rifle': '15/5/14 vs 7/3/10',
      'coated shotgun': '3/2/3 vs 2/1/2',
      'coated barrage': '14/5/13 vs 7/3/10',
      'coated breacher': '3/2/3 vs 2/1/2',
      'coated magistrate': '4/2/5 vs 3/1/3',
    });
  });
});

describe('stats: armored wins over every variant, never sprints', () => {
  const base: ZombieSpawn = {x: 0, z: 0, yaw: 0, type: 'shambler', area: 0};
  it('ARMORED_STATS: hp x 1.4, swipe x 1.25, stagger only from 35; every other number its type\'s', () => {
    for (const t of ['shambler', 'coated'] as const) {
      const a = ARMORED_STATS[t], z = ZOMBIE_STATS[t];
      expect(a.hp).toBeCloseTo(z.hp * 1.4, 12);
      expect(a.attackDamage).toBeCloseTo(z.attackDamage * 1.25, 12);
      expect(a.staggerMin).toBe(35);
      const {hp: _h, attackDamage: _d, staggerMin: _s, ...rest} = a;
      const {hp: _h2, attackDamage: _d2, ...zrest} = z;
      expect(rest).toEqual(zrest);
    }
    expect(ARMORED_STATS.shambler.hp).toBe(140);
    expect(ARMORED_STATS.coated.hp).toBeCloseTo(231, 12);
  });

  it('precedence: armored > irradiated > sprinter > type; a special family ignores the tag', () => {
    expect(spawnStats({...base, armored: true})).toBe(ARMORED_STATS.shambler);
    expect(spawnStats({...base, type: 'coated', armored: true})).toBe(ARMORED_STATS.coated);
    expect(spawnStats({...base, armored: true, sprinter: true})).toBe(ARMORED_STATS.shambler);
    expect(spawnStats({...base, armored: true, irradiated: true})).toBe(ARMORED_STATS.shambler);
    expect(spawnStats({...base, irradiated: true})).toBe(IRRADIATED_STATS.shambler);
    expect(spawnStats({...base, sprinter: true})).toBe(SPRINTER_STATS.shambler);
    expect(spawnStats(base)).toBe(ZOMBIE_STATS.shambler);
    expect(isArmored({armored: true})).toBe(true);
    expect(isArmored({archetype: 'zombie', armored: true})).toBe(true);
    expect(isArmored({archetype: 'strainer', armored: true})).toBe(false);
    expect(isArmored({})).toBe(false);
    expect(spawnStats({...base, archetype: 'strainer', armored: true} as ZombieSpawn)).toBe(ZOMBIE_STATS.shambler); // (spawnStats is the ordinary family's: a family's own stats come from its actor)
  });

  it('never a sprinter: not eligible, never tagged by the roster pass, isSprinter false even with a stale tag; the other spawns\' rolls unchanged', () => {
    expect(sprinterEligible({armored: true})).toBe(false);
    expect(isSprinter({armored: true, sprinter: true})).toBe(false);
    const mk = (n: number, armored: (i: number) => boolean): ZombieSpawn[] => Array.from({length: n}, (_, i) => ({...base, x: i, ...(armored(i) ? {armored: true as const} : {})}));
    for (const seed of [1, 7, 4242, 99991]) {
      const plain = mk(80, () => false), mixed = mk(80, i => i % 3 === 0);
      applySprinters(plain, seed);
      const rep = applySprinters(mixed, seed);
      mixed.forEach((s, i) => {
        if (s.armored) expect(s.sprinter, `${seed}/${i}`).toBeUndefined();
        else expect(s.sprinter, `${seed}/${i}`).toBe(plain[i].sprinter); // the per-index roll: no other tag moves
      });
      expect(rep.eligible).toBe(80 - mixed.filter(s => s.armored).length);
    }
  });

  it('the brain: an armored hit under 35 never staggers (it still alerts / chases); 35+ staggers; other zombies keep 20', () => {
    const a = new ZombieBrain('shambler', 0, 0, 0, ARMORED_STATS.shambler);
    expect(a.hp).toBe(140);
    a.damage(30, 5, 5);
    expect(a.state).toBe('chase');
    expect(a.aware).toBe(true);
    const b = new ZombieBrain('shambler', 0, 0, 0, ARMORED_STATS.shambler);
    b.damage(35, 5, 5);
    expect(b.state).toBe('stagger');
    const z = new ZombieBrain('shambler', 0, 0, 0, ZOMBIE_STATS.shambler);
    z.damage(20, 5, 5);
    expect(z.state).toBe('stagger');
    const z2 = new ZombieBrain('shambler', 0, 0, 0, ZOMBIE_STATS.shambler);
    z2.damage(19.9, 5, 5);
    expect(z2.state).toBe('chase');
    // a deflected pistol round (2.55 through) still alerts an idle armored zombie
    const c = new ZombieBrain('shambler', 0, 0, 0, ARMORED_STATS.shambler);
    expect(c.aware).toBe(false);
    c.damage(resolveArmorHit(newArmorState(), 'torso', 17, PISTOL).amount, 3, 3);
    expect(c.aware).toBe(true);
    expect(c.hp).toBeCloseTo(140 - 2.55, 12);
  });
});

describe('the soldier look pool', () => {
  it('cargo pants always, no hat, masks; a drab top whenever one fits (blazer / trench only), never a bright one; no pale body', () => {
    const w = ARMORED_LOOK_POOL.wearables!;
    expect(w.cargo).toBeGreaterThan(0);
    for (const k of ['jeans', 'slacks', 'hardhat', 'cap', 'beanie']) expect(w[k], k).toBe(0);
    expect(ARMORED_LOOK_POOL.none?.lower).toBe(0);
    expect(ARMORED_LOOK_POOL.none?.upper).toBe(0);
    // every upper garment of the registry is decided: only the drab ones (their shipped maps: armored-zombie-actor.test.ts) may be worn
    const tops = ZOMBIE_WEARABLES.filter(x => x.slot === 'upper').map(x => x.id);
    for (const t of tops) expect(w[t], t).toBeTypeOf('number');
    expect(tops.filter(t => w[t]! > 0).sort()).toEqual(['blazer', 'trench']);
    for (const b of ZOMBIE_BODIES.filter(b => b.nude)) expect(ARMORED_LOOK_POOL.bodies?.[b.id], b.id).toBe(0);
    expect(ARMORED_LOOK_POOL.bodies?.agent).toBe(0); // (no top fits the station agent: its light-blue shirt would show)
  });
});
