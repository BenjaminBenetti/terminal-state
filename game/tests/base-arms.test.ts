// Task studio-surface-military-base-20261128-204709-01 (lane ARMS): the Military Base's three BASE-ONLY guns — the Barrage (5.56 LMG,
// 100-round box), the Breacher (sawed-off semi-auto 12 gauge, 4 + 1) and the Magistrate (.50 AE hand cannon, 7) — and the base-only .50 AE
// rounds. User: "three functional weapons found only at the base ... Make them worthwhile, distinct in game handling".
// Covers: the defs and the pure HANDLING TABLE (per shot, burst / sustained damage, time to empty, reload) with the distinctness rules
// (the Hornet stays the fastest cadence, the Thresher the heaviest, the Overwatch the tightest aim; armour piercing only on these three);
// the items (kinds, icons, tooltips, dims, damage class, physics); the .50 AE caliber kept OUT of the generic ammo (genericAmmo, HANDFUL,
// the dev drop); reloads (box magazine vs shell by shell) through the real WeaponController; EXCLUSIVITY, registry-driven (no loot table,
// weapon-find pool / leaf, merchant draw, dev drop, starter kit or bench recipe has one; a placed one is left alone by the weapon-find plan;
// selling is allowed); the audio routing (shared approved cues + runtime processing, fake Web Audio); casings; the held-view anchors; the
// lazily delivered processed models (registry, allowlist, provenance, the GLB itself) and the pickups' lying sizes. No browser.
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync, statSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {describe, expect, it} from 'vitest';
import {NodeIO} from '@gltf-transform/core';
import {WEAPONS, WeaponController, reserveFor, weaponAmmoItem, type TriggerInput, type WeaponDef} from '../src/weapons/weapons';
import {BASE_ARMS_DEFS, BASE_GUN_HOLD, BASE_GUN_LENGTHS} from '../src/weapons/baseArms';
import {BASE_ARMS_MODELS} from '../src/assets/baseArmsModels.generated';
import {BASE_AMMO_50_ID, BASE_HANDCANNON_ID, BASE_LMG_ID, BASE_SHOTGUN_ID, BASE_WEAPON_IDS} from '../src/items/militaryBaseIds';
import {AMMO_50AE_STACK, BASE_ARMS_DIMS, BASE_ARMS_ITEMS, BASE_FIND_AMMO, BASE_GUN_DESIGN_DIMS, BASE_ONLY_ITEM_IDS, isBaseOnlyItem} from '../src/items/baseArmsItems';
import {ITEMS, ITEM_DIMS} from '../src/items/items';
import {ALL_CALIBER_IDS, AMMO_ITEM_IDS, BASE_AMMO_ITEM_IDS, CALIBER_IDS, ammoText, caliberOfItem, genericAmmo, isBaseAmmoItem} from '../src/items/calibers';
import {HANDFUL} from '../src/items/lootTables';
import {Inventory} from '../src/items/inventory';
import {ICONS} from '../src/ui/icons';
import {BASE_ARMS_ICONS} from '../src/ui/baseArmsIcons';
import {ITEM_CLASS, ITEM_PHYSICS} from '../src/damage/materials';
import {EJECTION_PORTS} from '../src/physics/world';
import {GUN_VOICE_PROCESS, GUN_VOICE_SHARES, gunCue, gunVoiceProcess} from '../src/audio/gunVoices';
import {CUE_GAIN, Sfx} from '../src/audio/sfx';
import {CUES, type CueId} from '../src/audio/bank';
import {LAZY_EXTRA_WEAPON_IDS, LAZY_MODEL_WEAPON_IDS, isLazyModelWeapon, lazyWeaponModelUrl} from '../src/weapons/lazyWeaponModels';
import {HOLD_RULES, anchoredHip} from '../src/weapons/varietyGuns';
import {isVarietyWeapon} from '../src/weapons/varietyIds';
import * as lootTables from '../src/items/lootTables';
import * as loot from '../src/items/loot';
import * as weaponVariety from '../src/items/weaponVariety';
import * as weaponFinds from '../src/gen/weaponFinds';
import * as gearLoot from '../src/gen/gearLoot';
import * as maskLoot from '../src/gen/maskLoot';
import {starterInventory} from '../src/run/starter';
import {devGrantBundle} from '../src/items/devGrant';
import {BENCH_RECIPES} from '../src/craft/recipes';
import {stallDraws, stockRng} from '../src/market/trade/stock';
import {baseCents} from '../src/market/trade/value';
import {TRADE_STALL_IDS} from '../src/gen/market/marketTypes';
import type {LevelId} from '../src/levels/types';
import {FakeCtx, fakeBank} from './helpers/fakeAudio';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const sha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const GUNS = BASE_WEAPON_IDS;
const idle = (o: Partial<TriggerInput> = {}): TriggerInput => ({held: false, pressed: false, reload: false, lowered: false, ...o});
const run = (wc: WeaponController, inv: Inventory, secs: number, inp: Partial<TriggerInput> = {}) => { const ev = []; for (let t = 0; t < secs; t += 0.02) ev.push(...wc.update(0.02, idle(inp), inv)); return ev; };

// ---------------------------------------------------------------------------------------------------------------------------------------
// The handling table (pure)

/** A gun's full reload from empty (s): a magazine's empty time, a shell / break loader's start + one per shell + end. */
const fullReload = (d: WeaponDef): number => (d.reload.kind === 'magazine' ? d.reload.emptyTime : d.reload.start + d.reload.each * d.magazine + d.reload.end);
function handling(d: WeaponDef) {
  const perShot = d.damage * d.pellets, burst = perShot / d.interval, empty = d.magazine * d.interval, reload = fullReload(d);
  const firstSecond = perShot * Math.min(d.magazine, Math.floor(1 / d.interval + 1e-9) + 1); // the damage of the shots fired in the first second
  return {perShot, burstDps: burst, firstSecond, timeToEmpty: empty, reload, perMagazine: perShot * d.magazine, sustainedDps: (perShot * d.magazine) / (empty + reload)};
}
const GUN_DEFS = Object.values(WEAPONS).filter(d => d.caliber && !d.melee && !d.stream);
const r1 = (v: number) => Math.round(v * 10) / 10;

describe('the three base guns: defs, handling and distinctness', () => {
  it('ordinary WeaponDefs on the EXTRA route: spread at the END of WEAPONS (catalogue order of the others unchanged), never variety identities', () => {
    expect(Object.keys(WEAPONS).slice(-3)).toEqual([...GUNS]);
    for (const id of GUNS) {
      expect(WEAPONS[id]).toBe(BASE_ARMS_DEFS[id]);
      expect(WEAPONS[id]).toMatchObject({id, itemId: id});
      expect(isVarietyWeapon(id), id).toBe(false);
    }
    expect([WEAPONS.barrage.caliber, WEAPONS.breacher.caliber, WEAPONS.magistrate.caliber]).toEqual(['5.56x45mm', '12ga', '.50AE']);
    expect([WEAPONS.barrage.magazine, WEAPONS.breacher.magazine, WEAPONS.magistrate.magazine]).toEqual([100, 5, 7]);
    expect([WEAPONS.barrage.reload.kind, WEAPONS.breacher.reload.kind, WEAPONS.magistrate.reload.kind]).toEqual(['magazine', 'shell', 'magazine']);
    expect([WEAPONS.barrage.auto, WEAPONS.breacher.auto, WEAPONS.magistrate.auto]).toEqual([true, false, false]);
  });

  it('the handling table (per shot, burst / sustained damage per second, time to empty, full reload): each is the best at ONE thing', () => {
    const table = Object.fromEntries(GUN_DEFS.map(d => [d.id, handling(d)]));
    const row = (id: string) => table[id];
    // (printed for the report: the base guns beside their references)
    const show = ['barrage', 'rifle', 'stub', 'hornet', 'breacher', 'thresher', 'shotgun', 'coach_gun', 'magistrate', 'overwatch', 'longslide', 'pistol'];
    console.log(show.map(id => `${id.padEnd(10)} shot ${String(r1(row(id).perShot)).padStart(6)}  burst ${String(r1(row(id).burstDps)).padStart(6)}/s  1st s ${String(r1(row(id).firstSecond)).padStart(5)}  sustained ${String(r1(row(id).sustainedDps)).padStart(6)}/s  empty ${row(id).timeToEmpty.toFixed(2)} s  reload ${row(id).reload.toFixed(2)} s  per mag ${r1(row(id).perMagazine)}`).join('\n'));
    // BARRAGE: the most damage of any magazine, the longest string of fire, the highest sustained fire of every single-projectile gun (a
    // shotgun's figures assume every pellet lands at point blank) — and the longest magazine change of all
    for (const d of GUN_DEFS) if (d.id !== 'barrage') {
      expect(row('barrage').perMagazine, d.id).toBeGreaterThan(row(d.id).perMagazine);
      if (d.pellets === 1) expect(row('barrage').sustainedDps, d.id).toBeGreaterThan(row(d.id).sustainedDps);
      expect(row('barrage').timeToEmpty, d.id).toBeGreaterThan(row(d.id).timeToEmpty);
      if (d.reload.kind === 'magazine') expect(WEAPONS.barrage.reload.kind === 'magazine' && WEAPONS.barrage.reload.time, d.id).toBeGreaterThan(d.reload.time);
    }
    expect(row('barrage').burstDps).toBeGreaterThan(row('rifle').burstDps);
    expect(row('barrage').timeToEmpty).toBeGreaterThan(8);
    // BREACHER: the fastest-cycling repeating shotgun, the most damage in the first second of fire of every gun — over in about a second,
    // at short range only
    const shotguns = GUN_DEFS.filter(d => d.pellets > 1);
    expect(shotguns.map(d => d.id).sort()).toEqual(['breacher', 'coach_gun', 'shotgun', 'thresher', 'turnstile']);
    for (const d of GUN_DEFS) if (d.id !== 'breacher') expect(row('breacher').firstSecond, d.id).toBeGreaterThan(row(d.id).firstSecond);
    for (const d of shotguns) if (d.id !== 'breacher' && d.id !== 'coach_gun') expect(WEAPONS.breacher.interval, d.id).toBeLessThan(d.interval); // (the coach gun's two barrels: a break action)
    expect(WEAPONS.breacher.interval).toBeLessThan(WEAPONS.thresher.interval);
    expect(row('breacher').timeToEmpty).toBeLessThan(1.5);
    expect(row('breacher').reload).toBeLessThan(row('shotgun').reload); // five shells in, quicker than the pump's six
    // MAGISTRATE: the most damage of any single-projectile shot; one head shot drops a coated (165 hp) zombie
    for (const d of GUN_DEFS) if (d.id !== 'magistrate' && d.pellets === 1) expect(WEAPONS.magistrate.damage, d.id).toBeGreaterThan(d.damage);
    expect(WEAPONS.magistrate.damage).toBeGreaterThanOrEqual(70);
    expect(WEAPONS.magistrate.damage * WEAPONS.magistrate.headMult).toBeGreaterThanOrEqual(165);
    // a head multiplier second only to the scoped Overwatch's (3.0), so the biggest head shot of any single projectile (~207)
    for (const d of GUN_DEFS) if (d.id !== 'overwatch') expect(WEAPONS.magistrate.headMult, d.id).toBeGreaterThanOrEqual(d.headMult);
    for (const d of GUN_DEFS) if (d.id !== 'magistrate' && d.pellets === 1) expect(WEAPONS.magistrate.damage * WEAPONS.magistrate.headMult, d.id).toBeGreaterThan(d.damage * d.headMult);
  });

  it('the costs that make them distinct, and the existing extremes kept: Hornet fastest, Thresher heaviest, Overwatch tightest aim', () => {
    const others = GUN_DEFS.filter(d => !(GUNS as readonly string[]).includes(d.id));
    // the Hornet stays the fastest cadence; the Thresher keeps the slowest raise and the heaviest carry; the Overwatch the tightest aim
    for (const d of GUN_DEFS) if (d.id !== 'hornet') expect(WEAPONS.hornet.interval, d.id).toBeLessThan(d.interval);
    for (const d of GUN_DEFS) if (d.id !== 'thresher') { expect(WEAPONS.thresher.equipTime, d.id).toBeGreaterThan(d.equipTime); expect(WEAPONS.thresher.moveMult, d.id).toBeLessThan(d.moveMult); }
    for (const d of GUN_DEFS) if (d.id !== 'overwatch') expect(WEAPONS.overwatch.spreadAim, d.id).toBeLessThan(d.spreadAim);
    // BARRAGE: heavy (slow to raise, slows the walk), a poor hip cone, climbing recoil, a blooming cone, an aim that must settle
    const b = WEAPONS.barrage;
    expect(b.interval).toBeGreaterThan(0.07);
    expect(b.equipTime).toBeLessThan(0.8);
    expect(b.moveMult).toBeGreaterThan(0.88);
    for (const d of others) if (!d.melee && d.id !== 'thresher') expect(b.equipTime, d.id).toBeGreaterThanOrEqual(d.equipTime);
    expect(b.moveMult).toBeLessThan(WEAPONS.rifle.moveMult);
    expect(b.spreadHip).toBeGreaterThan(WEAPONS.rifle.spreadHip);
    expect(b.recoilClimb).toBeDefined(); expect(b.bloom).toBeDefined(); expect(b.aimSettle).toBeDefined();
    expect(b.recoilClimb!.cap).toBeGreaterThanOrEqual(10);
    expect(b.reload.kind === 'magazine' && b.reload.time).toBeGreaterThanOrEqual(4.5);
    // BREACHER: the widest cone and the harshest falloff of every shotgun; quick to raise
    const s = WEAPONS.breacher;
    for (const d of GUN_DEFS.filter(x => x.pellets > 1 && x.id !== 'breacher')) {
      expect(s.spreadHip, d.id).toBeGreaterThan(d.spreadHip);
      expect(s.falloffStart, d.id).toBeLessThan(d.falloffStart);
      expect(s.falloffMin, d.id).toBeLessThan(d.falloffMin);
      expect(s.range, d.id).toBeLessThanOrEqual(d.range);
    }
    expect(s.equipTime).toBeLessThan(0.4);
    expect(s.shotCycle).toBe('none'); // a semi-auto: no pump rack after a shot
    // MAGISTRATE: the biggest kick of any handgun, slow follow-ups, an aim that resets every shot, the strongest push
    const m = WEAPONS.magistrate;
    for (const id of ['pistol', 'longslide', 'hornet']) { expect(m.recoil.pitch, id).toBeGreaterThan(WEAPONS[id].recoil.pitch * 1.8); expect(m.interval, id).toBeGreaterThan(WEAPONS[id].interval * 1.4); }
    expect(m.aimSettle?.shot).toBe(1);
    for (const d of others) expect(m.knockback, d.id).toBeGreaterThanOrEqual(d.knockback);
  });

  it('armour piercing (the contract\'s armorPen): Barrage ~0.45, Breacher ~0.2 a pellet, Magistrate ~0.85; no other weapon sets one', () => {
    expect([WEAPONS.barrage.armorPen, WEAPONS.breacher.armorPen, WEAPONS.magistrate.armorPen]).toEqual([0.45, 0.2, 0.85]);
    for (const d of Object.values(WEAPONS)) if (!(GUNS as readonly string[]).includes(d.id)) expect(d.armorPen, d.id).toBeUndefined();
  });
});

describe('the items: weapons + the .50 AE rounds, appended last', () => {
  it('appended after every existing item; one weapon item per gun, the rounds a caliber ammo item; icons, tooltips, names', () => {
    expect(Object.keys(ITEMS).slice(-4)).toEqual([...BASE_ONLY_ITEM_IDS]);
    expect([...BASE_ONLY_ITEM_IDS]).toEqual(['barrage', 'breacher', 'magistrate', 'ammo_50ae']);
    for (const id of GUNS) {
      expect(ITEMS[id]).toBe(BASE_ARMS_ITEMS[id]);
      expect(ITEMS[id]).toMatchObject({kind: 'weapon', stackMax: 1, weaponId: id});
      expect(ITEMS[id].description).toMatch(/found only at the base/);
      expect(ITEMS[id].short).toBe(id[0].toUpperCase() + id.slice(1));
    }
    expect(ITEMS.ammo_50ae).toMatchObject({kind: 'ammo', caliber: '.50AE', stackMax: AMMO_50AE_STACK, short: '.50 AE'});
    expect(AMMO_50AE_STACK).toBe(21); // three full Magistrate magazines
    for (const id of BASE_ONLY_ITEM_IDS) {
      const svg = ICONS[ITEMS[id].icon];
      expect(svg, id).toContain('<svg viewBox="0 0 64 32"');
      expect(BASE_ARMS_ICONS[ITEMS[id].icon as keyof typeof BASE_ARMS_ICONS]).toBe(svg);
    }
    expect(ICONS.ammo50ae).toContain('.50AE');
    expect(isBaseOnlyItem('barrage') && isBaseOnlyItem('ammo_50ae')).toBe(true);
    expect([null, undefined, '', 'rifle', 'ammo_556', 'thresher'].some(isBaseOnlyItem)).toBe(false);
  });

  it('damage class and loose-item physics: steel guns (an ~8 kg LMG, the heaviest loose weapon), a small steel can of rounds', () => {
    for (const id of GUNS) { expect(ITEM_CLASS[id], id).toBe('steel'); expect(ITEM_PHYSICS[id]).toMatchObject({shape: 'box', mat: 'heavy'}); }
    expect(ITEM_PHYSICS.barrage.mass).toBeGreaterThanOrEqual(7.5);
    for (const [id, p] of Object.entries(ITEM_PHYSICS)) if (ITEMS[id]?.kind === 'weapon' && id !== 'barrage') expect(ITEM_PHYSICS.barrage.mass, id).toBeGreaterThan(p.mass);
    expect(ITEM_PHYSICS.breacher.mass).toBeLessThan(ITEM_PHYSICS.thresher?.mass ?? 4);
    expect(ITEM_PHYSICS.magistrate.mass).toBeGreaterThan(ITEM_PHYSICS.pistol.mass);
    expect(ITEM_CLASS.ammo_50ae).toBe('sheetMetal');
    expect(ITEM_PHYSICS.ammo_50ae).toMatchObject({shape: 'box', mat: 'metal'});
  });

  it('pickup sizes: each gun lying on its side = its model\'s bounds (length x height x width); the .50 can = 0.8 of the 5.56 can', () => {
    for (const id of GUNS) {
      const m = BASE_ARMS_MODELS[id], d = ITEM_DIMS[id];
      expect(d).toEqual(BASE_ARMS_DIMS[id]);
      expect(d.shape).toBe('flat');
      if (!m) { expect(d).toEqual(BASE_GUN_DESIGN_DIMS[id]); continue; }
      expect(d.w).toBeCloseTo(m.bounds.max[2] - m.bounds.min[2], 3);
      expect(d.d).toBeCloseTo(m.bounds.max[1] - m.bounds.min[1], 3);
      expect(d.h).toBeCloseTo(m.bounds.max[0] - m.bounds.min[0], 3);
      expect(d.w).toBeCloseTo(BASE_GUN_LENGTHS[id], 3);
    }
    const can = ITEM_DIMS.ammo_556, c50 = ITEM_DIMS.ammo_50ae;
    expect([c50.w / can.w, c50.h / can.h, c50.d / can.d].map(v => Math.round(v * 100) / 100)).toEqual([0.8, 0.8, 0.8]);
    expect(c50.h + 0.004).toBeLessThanOrEqual(0.18);
  });
});

describe('the .50 AE caliber: a real caliber, never generic ammo', () => {
  it('caliberOfItem / labels resolve it; the generic calibers, genericAmmo and HANDFUL are the three they were', () => {
    expect(CALIBER_IDS).toEqual(['9x19mm', '5.56x45mm', '12ga']);
    expect(AMMO_ITEM_IDS).toEqual(['ammo_9mm', 'ammo_556', 'ammo_12ga']);
    expect(ALL_CALIBER_IDS).toEqual(['9x19mm', '5.56x45mm', '12ga', '.50AE']);
    expect(BASE_AMMO_ITEM_IDS).toEqual([BASE_AMMO_50_ID]);
    expect(caliberOfItem('ammo_50ae')).toBe('.50AE');
    expect(isBaseAmmoItem('ammo_50ae') && !isBaseAmmoItem('ammo_556')).toBe(true);
    expect(ammoText('ammo_50ae', 7)).toBe('7 .50 AE rounds');
    expect(genericAmmo(3).map(r => r[0])).toEqual(['ammo_9mm', 'ammo_556', 'ammo_12ga']);
    expect(Object.keys(HANDFUL).sort()).toEqual([...AMMO_ITEM_IDS].sort());
    expect(weaponAmmoItem(WEAPONS.magistrate)).toBe('ammo_50ae');
  });

  it('the finds\' matching boxes: a full box for the LMG, two reloads for the shotgun, two magazines for the hand cannon', () => {
    expect(BASE_FIND_AMMO).toEqual({barrage: ['ammo_556', 100], breacher: ['ammo_12ga', 10], magistrate: ['ammo_50ae', 14]});
    for (const id of GUNS) expect(BASE_FIND_AMMO[id][0], id).toBe(weaponAmmoItem(WEAPONS[id]));
  });
});

describe('reloads through the real WeaponController', () => {
  it('the Barrage changes its 100-round box from the common 5.56 (slowly); the Magistrate loads only .50 AE', () => {
    const inv = new Inventory();
    inv.add(inv.makeStack('ammo_556', 120));
    const lmg = inv.makeStack('barrage', 1, 0), wc = new WeaponController();
    wc.equip(lmg); run(wc, inv, 1);
    expect(reserveFor(WEAPONS.barrage, inv)).toBe(120);
    run(wc, inv, 3, {reload: true});
    expect(lmg.mag).toBe(0); // still changing the box after 3 s
    run(wc, inv, 4);
    expect(lmg.mag).toBe(100);
    expect(inv.count('ammo_556')).toBe(20);
    // the hand cannon: no 9mm / 5.56 fits it
    inv.add(inv.makeStack('ammo_9mm', 30));
    const hc = inv.makeStack('magistrate', 1, 0), wc2 = new WeaponController();
    wc2.equip(hc); run(wc2, inv, 1);
    expect(reserveFor(WEAPONS.magistrate, inv)).toBe(0);
    expect(wc2.canReload(inv)).toBe(false);
    inv.add(inv.makeStack('ammo_50ae', 10));
    run(wc2, inv, 3, {reload: true});
    expect(hc.mag).toBe(7);
    expect(inv.count('ammo_50ae')).toBe(3);
    expect(inv.count('ammo_9mm')).toBe(30);
  });

  it('the Breacher loads shell by shell up to four + one, from the common 12 gauge, interruptible like the pump', () => {
    const inv = new Inventory();
    inv.add(inv.makeStack('ammo_12ga', 12));
    const sg = inv.makeStack('breacher', 1, 0), wc = new WeaponController();
    wc.equip(sg); run(wc, inv, 1);
    const ev = run(wc, inv, 3, {reload: true});
    expect(ev.filter(e => e.type === 'shellIn').length).toBe(5);
    expect(ev.filter(e => e.type === 'reloadEnd').length).toBe(1);
    expect(sg.mag).toBe(5);
    expect(inv.count('ammo_12ga')).toBe(7);
    // semi-auto: one shot per pull (holding the trigger fires no more), and pulls cycle no faster than ~0.24 s
    const first = wc.update(0.02, idle({held: true, pressed: true}), inv);
    const held = run(wc, inv, 1, {held: true});
    expect([...first, ...held].filter(e => e.type === 'fire').length).toBe(1);
    const spam = run(wc, inv, 0.7, {held: true, pressed: true}).filter(e => e.type === 'fire').length;
    expect(spam).toBe(3); // 0.7 s at 0.24 s a pull
    expect(sg.mag).toBe(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// Exclusivity

function mentions(v: unknown, ids: readonly string[], path = '', seen = new Set<unknown>(), out: string[] = []): string[] {
  if (typeof v === 'string') { if (ids.includes(v)) out.push(path); return out; }
  if (!v || typeof v !== 'object' || seen.has(v)) return out;
  seen.add(v);
  if (v instanceof Set) { for (const x of v) mentions(x, ids, `${path}{}`, seen, out); return out; }
  if (v instanceof Map) { for (const [k, x] of v) { mentions(k, ids, `${path}<key>`, seen, out); mentions(x, ids, `${path}.${String(k)}`, seen, out); } return out; }
  if (Array.isArray(v)) { v.forEach((x, i) => mentions(x, ids, `${path}[${i}]`, seen, out)); return out; }
  for (const [k, x] of Object.entries(v)) {
    if (ids.includes(k)) out.push(`${path}.${k} (key)`);
    mentions(x, ids, `${path}.${k}`, seen, out);
  }
  return out;
}
/** The base's own ammo-crate tables (lane CRATE: items/militaryBaseIds.ts AMMO_CRATE_TABLES) are where the .50 rounds DO belong. */
const crateTable = (p: string) => /crate/i.test(p);
function sourcesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(`${SRC}${dir}`)) {
    const rel = `${dir}/${name}`;
    if (statSync(`${SRC}${rel}`).isDirectory()) out.push(...sourcesUnder(rel));
    else if (name.endsWith('.ts')) out.push(rel);
  }
  return out;
}

describe('found only at the base: never loot, a find, market stock, a recipe, the starter kit or the dev drop', () => {
  it('no base-only id in any loot module\'s data (except the base\'s own ammo-crate tables); the weapon pool and its leaves are unchanged', () => {
    expect(mentions(weaponVariety, ['knife']).length).toBeGreaterThan(0); // (the walker finds what IS loot)
    const modules = {lootTables, loot, weaponVariety, weaponFinds, gearLoot, maskLoot};
    for (const [name, m] of Object.entries(modules)) expect(mentions(m, BASE_ONLY_ITEM_IDS).filter(p => !crateTable(p)), name).toEqual([]);
    expect([...weaponVariety.GUN_LEAVES]).toEqual(['pistol', 'hornet', 'longslide', 'rifle', 'stub', 'overwatch', 'shotgun', 'coach_gun', 'thresher', 'turnstile']);
    for (const ids of Object.values(weaponVariety.GUN_CATEGORIES)) for (const id of ids) expect(isBaseOnlyItem(id), id).toBe(false);
    expect(weaponVariety.WEAPON_POOL_VERSION).toBe(2);
  });

  it('no level, loot or starter source names one — except the base\'s own generator / crate modules', () => {
    const files = [...sourcesUnder('gen'), ...sourcesUnder('levels'), 'items/loot.ts', 'items/lootTables.ts', 'items/lootEconomy.ts', 'items/naturalFood.ts', 'items/pantryVariety.ts',
      'items/weaponVariety.ts', 'items/weaponVarietyItems.ts', 'run/starter.ts', 'world/containers.ts', 'world/openablesSpec.ts', 'craft/recipes.ts', 'items/devGrant.ts'];
    expect(files.length).toBeGreaterThan(100);
    const re = /BASE_LMG_ID|BASE_SHOTGUN_ID|BASE_HANDCANNON_ID|BASE_AMMO_50_ID|BASE_WEAPON_IDS|['"](barrage|breacher|magistrate|ammo_50ae)['"]/;
    const named = files.filter(f => re.test(readFileSync(`${SRC}${f}`, 'utf8')));
    // the base's own placement (lane GEN: gen/surface/**) and its ammo crates (lane CRATE) may name them; the dev drop names them to exclude them
    const own = (f: string) => /^gen\/surface\//.test(f) || /crate/i.test(f) || f === 'items/devGrant.ts' || f === 'items/lootTables.ts';
    expect(named.filter(f => !own(f))).toEqual([]);
    expect(readFileSync(`${SRC}items/devGrant.ts`, 'utf8')).toMatch(/!isBaseOnlyItem\(d\.id\)/);
    expect(readFileSync(`${SRC}market/trade/stock.ts`, 'utf8')).toMatch(/!isBaseOnlyItem\(d\.id\) && !WEAPONS\[d\.weaponId\]\.stream && !isGolfEventItem\(d\.id\)\)/);
  });

  it('the rolls never give one: level gear, mask loot, every weapon slot of every pool, the finds, both starter kits, the dev drop, the bench', () => {
    const rolled = new Set<string>();
    const levels = Object.keys(lootTables.PROFILES) as LevelId[];
    for (const level of levels) for (let seed = 1; seed <= 40; seed++) {
      for (const a of Object.values(gearLoot.rollLevelGear(seed * 7919, level, ['main', 'b', 'c'])).flat()) rolled.add(a.itemId);
      for (const a of Object.values(maskLoot.rollMaskLoot(seed * 7919, level, ['main', 'b', 'c'])).flat()) rolled.add(a.itemId);
    }
    for (const kind of ['weapon', 'gun', 'pistol', 'rifle', 'shotgun', 'melee'] as const) for (let pool = 1; pool <= weaponVariety.WEAPON_POOL_VERSION + 1; pool++) for (const [id] of weaponVariety.slotRows(kind, pool)) rolled.add(id);
    for (const start of ['rifle', 'pistol'] as const) {
      for (const id of weaponFinds.findWeaponsFor(start)) rolled.add(id);
      for (const s of starterInventory(start).allStacks(true)) rolled.add(s.itemId);
    }
    const drop = devGrantBundle();
    for (const l of drop) rolled.add(l.itemId);
    expect(rolled.has('knife') && rolled.has('turnstile') && rolled.has('thresher')).toBe(true);
    expect(drop.some(l => l.itemId === 'thresher') && drop.some(l => l.itemId === 'ammo_556')).toBe(true); // (the drop still has the other guns / ammo)
    for (const id of BASE_ONLY_ITEM_IDS) expect(rolled.has(id), id).toBe(false);
    expect(mentions(BENCH_RECIPES, BASE_ONLY_ITEM_IDS)).toEqual([]);
  });

  it('no market stall ever stocks one (every stall, 200 seeds); one sold to a trader is priced from its def like every weapon', () => {
    const stocked = new Set<string>();
    for (const stall of TRADE_STALL_IDS) for (let seed = 1; seed <= 200; seed++) for (const d of stallDraws(stall, stockRng(`st-${seed % 17}`, seed, stall))) stocked.add(d.itemId);
    expect(stocked.has('pistol') || stocked.has('rifle')).toBe(true);
    for (const id of BASE_ONLY_ITEM_IDS) expect(stocked.has(id), id).toBe(false);
    for (const id of BASE_ONLY_ITEM_IDS) expect(baseCents(id), id).toBeGreaterThan(0);
    expect(baseCents('barrage')).toBeGreaterThan(baseCents('rifle'));
  });

  it('a base gun PLACED in a layout is left alone by the weapon-find plan (never re-rolled into a find, never its family)', () => {
    const area = {purpose: 'armory', type: 'room'};
    const pickups = [
      {itemId: 'barrage', x: 4, z: 4, count: 1, area: 0}, {itemId: 'breacher', x: 5, z: 4, count: 1, area: 0}, {itemId: 'magistrate', x: 6, z: 4, count: 1, area: 0},
      {itemId: 'ammo_50ae', x: 6.4, z: 4, count: 14, area: 0},
      {itemId: 'pistol', x: 8, z: 8, count: 1, area: 0}, {itemId: 'ammo_9mm', x: 8.4, z: 8, count: 12, area: 0},
    ];
    for (let seed = 1; seed <= 40; seed++) {
      const plan = weaponVariety.weaponFindPlan({seed, pickups, areas: [area]} as never, 'surface', 'st-01');
      expect(plan.finds.map(f => f.index), `seed ${seed}`).toEqual([4]);
      for (const i of [0, 1, 2, 3]) expect(plan.changes.has(i), `seed ${seed} ${i}`).toBe(false);
      for (const c of plan.changes.values()) expect(isBaseOnlyItem(c.itemId), `seed ${seed}`).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// Audio + casings

const settle = () => new Promise(r => setTimeout(r, 40));
async function audio() {
  const made: FakeCtx[] = [];
  const {bank} = fakeBank({variants: 2});
  const sfx = new Sfx(() => { const c = new FakeCtx(); made.push(c); return c as unknown as AudioContext; }, bank);
  sfx.init();
  sfx.suspend(false);
  await settle();
  const ctx = made[0];
  const owner = new Map<unknown, CueId>();
  for (const cue of CUES) for (const c of bank.get(cue)) owner.set(c.buffer, cue);
  const played = (from = 0) => ctx.started.slice(from).map(s => ({cue: owner.get(s.buffer), at: s.startArgs[0], gain: (s.outputs[0] as unknown as {gain: {value: number}}).gain.value,
    rate: (s as unknown as {playbackRate: {value: number}}).playbackRate.value}));
  return {sfx, ctx, played};
}

describe('audio: existing approved cues, made distinct by runtime processing (no new sound)', () => {
  it('the exact mapping: shared parts (GUN_VOICE_SHARES) + rate / gain processing (GUN_VOICE_PROCESS); no gun before them changes', () => {
    expect(GUN_VOICE_SHARES.barrage).toEqual({Shot: 'stub', MagOut: 'thresher', MagIn: 'thresher'});
    expect(GUN_VOICE_SHARES.breacher).toEqual({Shot: 'coach_gun'});
    expect(GUN_VOICE_SHARES.magistrate).toEqual({Shot: 'longslide', MagOut: 'longslide', MagIn: 'longslide'});
    expect([gunCue('barrage', 'Shot'), gunCue('barrage', 'MagOut'), gunCue('barrage', 'MagIn')]).toEqual(['gunStubShot', 'gunThresherMagOut', 'gunThresherMagIn']);
    expect([gunCue('breacher', 'Shot'), gunCue('breacher', 'MagOut')]).toEqual(['gunCoachGunShot', null]);
    expect([gunCue('magistrate', 'Shot'), gunCue('magistrate', 'MagOut'), gunCue('magistrate', 'MagIn')]).toEqual(['gunLongslideShot', 'gunLongslideMagOut', 'gunLongslideMagIn']);
    expect(Object.keys(GUN_VOICE_PROCESS).sort()).toEqual([...GUNS].sort());
    for (const id of Object.keys(WEAPONS)) if (!(GUNS as readonly string[]).includes(id)) expect(gunVoiceProcess(id), id).toBeNull();
    // every processed shot stays at or under full scale; each is pitched away from its source gun
    for (const id of GUNS) {
      const p = GUN_VOICE_PROCESS[id].Shot!;
      expect((p.gain ?? 1) * CUE_GAIN[gunCue(id, 'Shot')!], id).toBeLessThanOrEqual(1);
      expect(Math.abs((p.rate ?? 1) - 1), id).toBeGreaterThanOrEqual(0.05);
    }
  });

  it('Sfx: each base gun fires its shared shot at its processed rate / gain; the source guns still play theirs unprocessed', async () => {
    const {sfx, ctx, played} = await audio();
    const cases = [['rifle', undefined, 'barrage', 'gunStubShot'], ['shotgun', 'none', 'breacher', 'gunCoachGunShot'], ['pistol', undefined, 'magistrate', 'gunLongslideShot'],
      ['rifle', undefined, 'stub', 'gunStubShot'], ['shotgun', 'none', 'coach_gun', 'gunCoachGunShot'], ['pistol', undefined, 'longslide', 'gunLongslideShot']] as const;
    for (const [kind, cycle, gun, cue] of cases) {
      ctx.currentTime += 5;
      const n = ctx.started.length;
      sfx.shot(kind, cycle, gun);
      const p = played(n), first = p[0], proc = gunVoiceProcess(gun)?.Shot;
      expect(first.cue, gun).toBe(cue);
      const g = CUE_GAIN[cue] * (proc?.gain ?? 1), r = proc?.rate ?? 1;
      expect(first.gain, gun).toBeGreaterThanOrEqual(g * Math.pow(10, -1.001 / 20));
      expect(first.gain, gun).toBeLessThanOrEqual(g * Math.pow(10, 1.001 / 20));
      expect(first.rate, gun).toBeGreaterThanOrEqual(r * 0.97 - 1e-9);
      expect(first.rate, gun).toBeLessThanOrEqual(r * 1.03 + 1e-9);
      expect(p.some(x => x.cue === 'shotgunPump'), gun).toBe(false);
    }
  });

  it('reload cues fit the reload: the box / magazine guns their shared magazine out / in; the Breacher shells in and closes its bolt (no pump)', async () => {
    const {sfx, ctx, played} = await audio();
    for (const [kind, gun, empty] of [['rifle', 'barrage', true], ['pistol', 'magistrate', false]] as const) {
      ctx.currentTime += 5;
      const t0 = ctx.currentTime, n = ctx.started.length, def = WEAPONS[gun];
      if (def.reload.kind !== 'magazine') throw new Error(gun);
      const T = empty ? def.reload.emptyTime : def.reload.time;
      sfx.reloadStart(kind, empty, T, gun);
      const p = played(n);
      expect(p.map(x => x.cue), gun).toEqual([gunCue(gun, 'MagOut'), ...(empty ? ['rifleMagDrop'] : []), gunCue(gun, 'MagIn')]);
      expect(p[p.length - 1].at - t0).toBeCloseTo(T * 0.5, 6);
      const proc = gunVoiceProcess(gun)!;
      expect(p[0].rate / proc.MagOut!.rate!).toBeGreaterThanOrEqual(0.97 - 1e-9);
      expect(p[0].rate / proc.MagOut!.rate!).toBeLessThanOrEqual(1.03 + 1e-9);
      const m = ctx.started.length;
      sfx.reloadEnd(kind, gun);
      const end = played(m);
      expect(end.map(x => x.cue)).toEqual([empty ? 'rifleCharge' : 'dryFire']);
      if (empty) expect(Math.abs(end[0].rate / proc.boltRelease!.rate! - 1)).toBeLessThanOrEqual(0.03 + 1e-9);
    }
    // the Breacher: shells in, then the bolt (an empty reload) or a seat click — never the pump's rack
    for (const empty of [true, false]) {
      ctx.currentTime += 5;
      const n = ctx.started.length;
      sfx.reloadStart('shotgun', empty, undefined, 'breacher');
      sfx.shellIn(); sfx.shellIn();
      sfx.reloadEnd('shotgun', 'breacher');
      const cues = played(n).map(x => x.cue);
      expect(cues.filter(c => c === 'shellInsert').length).toBe(2);
      expect(cues).not.toContain('shotgunPump');
      expect(cues[cues.length - 1]).toBe(empty ? 'rifleCharge' : 'dryFire');
    }
    // the baseline pump still racks after its shells (unchanged)
    ctx.currentTime += 5;
    const n = ctx.started.length;
    sfx.reloadEnd('shotgun', 'shotgun');
    expect(played(n).map(x => x.cue)).toEqual(['shotgunPump']);
  });

  it('casings: each gun has its ejection port (5.56 brass, .50 brass, 12-gauge hulls)', () => {
    expect(EJECTION_PORTS.barrage.kind).toBe('rifle');
    expect(EJECTION_PORTS.magistrate.kind).toBe('rifle');
    expect(EJECTION_PORTS.breacher.kind).toBe('shell');
    for (const id of GUNS) expect(EJECTION_PORTS[id].dir.x, id).toBeGreaterThan(0); // out of the right side
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// Held view + models

describe('the held view and the processed models (lazily delivered)', () => {
  it('lazy model weapons on the EXTRA route; their url is the registry\'s (or empty = undelivered)', () => {
    for (const id of GUNS) {
      expect(isLazyModelWeapon(id), id).toBe(true);
      expect(LAZY_EXTRA_WEAPON_IDS).toContain(id);
      expect(LAZY_MODEL_WEAPON_IDS).toContain(id);
      const url = BASE_ARMS_MODELS[id]?.url;
      expect(lazyWeaponModelUrl(id) ?? '', id).toBe(url ?? '');
    }
  });

  it('the hip pose is anchored on the model\'s Grip / Sight (the variety guns\' rule); its length the model\'s; ADS from its Sight', () => {
    for (const id of GUNS) {
      const v = WEAPONS[id].view, kind = BASE_GUN_HOLD[id], r = HOLD_RULES[kind], m = BASE_ARMS_MODELS[id];
      expect(v.model).toBe(id);
      expect([v.hipYaw, v.hipPitch, v.hipRoll]).toEqual([r.yaw, r.pitch, r.roll]);
      expect(v.hip).toEqual(anchoredHip(m, kind, v.hip as [number, number, number]));
      expect(v.hip[2]).toBe(m ? r.gripZ : v.hip[2]);
      expect(v.length).toBe(m?.length ?? BASE_GUN_LENGTHS[id]);
      expect(v.sightRelief).toBeGreaterThan(0.25);
      // the gun sits right of and below the eye, its grip ahead of it
      expect(v.hip[0]).toBeGreaterThan(0.08); expect(v.hip[1]).toBeLessThan(-0.05); expect(v.hip[2]).toBeLessThan(-0.2);
    }
    expect([BASE_GUN_HOLD.barrage, BASE_GUN_HOLD.breacher, BASE_GUN_HOLD.magistrate]).toEqual(['long', 'long', 'handgun']);
  });

  const delivered = GUNS.filter(id => BASE_ARMS_MODELS[id]);
  it.runIf(delivered.length > 0)('the registry: real lengths, centred bounds, the four markers, the Barrage\'s feed box a Magazine part', () => {
    expect(delivered).toEqual([...GUNS]);
    for (const id of GUNS) {
      const m = BASE_ARMS_MODELS[id]!;
      expect(m).toMatchObject({itemId: id, kind: 'gun', url: `assets/models/weapon-${id}.glb`});
      expect(m.length).toBeCloseTo(BASE_GUN_LENGTHS[id], 3);
      for (let k = 0; k < 3; k++) expect(m.bounds.min[k] + m.bounds.max[k], `${id} ${k}`).toBeCloseTo(0, 3);
      for (const n of ['Grip', 'Muzzle', 'Sight', 'Eject']) expect(m.markers[n], `${id} ${n}`).toHaveLength(3);
      expect(m.markers.Muzzle[2]).toBeLessThan(m.markers.Grip[2]); // muzzle toward -Z
      expect(m.markers.Muzzle[2] - m.bounds.min[2]).toBeLessThan(0.006);
      expect(m.markers.Sight[1]).toBeGreaterThan(m.markers.Grip[1]);
      expect(m.markers.Eject[0]).toBeGreaterThan(m.markers.Grip[0] - 0.005); // the port on the right
    }
    expect(BASE_ARMS_MODELS.barrage!.parts).toEqual(['Magazine']);
    expect(BASE_ARMS_MODELS.breacher!.parts).toEqual([]);
    expect(BASE_ARMS_MODELS.magistrate!.parts).toEqual([]);
  });

  it.runIf(delivered.length > 0)('the public GLBs + provenance: allowlisted by hash; processing only, from approved repository models checked by sha256', async () => {
    const allow = JSON.parse(readFileSync(`${ROOT}tools/release/public-inputs.json`, 'utf8')) as {files: {path: string; bytes: number; sha256: string}[]};
    const io = new NodeIO();
    for (const id of GUNS) {
      const m = BASE_ARMS_MODELS[id]!, glb = `${PUBLIC}${m.url}`, provRel = `assets/derivatives/weapon-${id}.json`;
      expect(existsSync(glb), id).toBe(true);
      for (const rel of [m.url, provRel]) {
        const e = allow.files.find(f => f.path === rel);
        expect(e, rel).toBeDefined();
        expect(e!.sha256, rel).toBe(sha256(`${PUBLIC}${rel}`));
        expect(e!.bytes, rel).toBe(readFileSync(`${PUBLIC}${rel}`).length);
      }
      const text = readFileSync(`${PUBLIC}${provRel}`, 'utf8'), prov = JSON.parse(text);
      expect(text).not.toMatch(/https?:|token=|reference\/|\/workspace|\.cache\//i);
      expect(prov).toMatchObject({itemId: id, kind: 'gun'});
      expect(prov.route).toMatch(/^processing only/);
      expect(prov.whyNoNewModel).toMatch(/Meshy/);
      expect(prov.output.sha256).toBe(sha256(glb));
      expect(prov.sources.length).toBeGreaterThan(0);
      for (const s of prov.sources) expect(sha256(`${ROOT}${s.file}`), s.file).toBe(s.sha256); // the inputs are the approved files in Git
      // the GLB: the registry's markers as empty nodes, the length, the textures within the held-gun budget
      const doc = await io.readBinary(new Uint8Array(readFileSync(glb)));
      const nodes = doc.getRoot().listNodes();
      for (const [n, p] of Object.entries(m.markers)) {
        const node = nodes.find(x => x.getName() === n && !x.getMesh());
        expect(node, `${id} ${n}`).toBeDefined();
        node!.getTranslation().forEach((v, k) => expect(v, `${id} ${n} ${k}`).toBeCloseTo(p[k], 4));
      }
      for (const t of doc.getRoot().listTextures()) expect(t.getSize()![0], `${id} ${t.getName()}`).toBeLessThanOrEqual(2048);
      expect(nodes.filter(n => n.getMesh()).map(n => n.getName()).sort()).toEqual([id, ...m.parts].sort());
    }
  });
});
