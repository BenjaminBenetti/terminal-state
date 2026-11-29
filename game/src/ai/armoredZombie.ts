// Task studio-surface-military-base-20261128-204709-01 (lane ARMOR): ARMORED SOLDIER ZOMBIES — the Military Base's own enemy. Pure (no
// three.js at run time, no RNG stream): the rule, the numbers and the soldier wardrobe pool. The look (helmet + plate carrier on the rig,
// the plate / helmet flying off): ai/armoredGear.ts; the hit feedback shared by every bullet path: combat/armorHit.ts.
//
// User: "Add visibly distinct, stronger armored zombie enemies exclusive to the base. Give their body armor a real, readable gameplay effect,
// not just a tint."
//
// WHO: a spawn tagged `armored: true` (gen/stationTypes.ts ZombieSpawn.armored) of the ORDINARY infected family (archetype absent /
// 'zombie'; either type, shambler or coated). Lane GEN places them only inside a version-3 district's Military Base; a special family's
// spawn never is one, whatever its tag (isArmored). Every other spawn of every level is unchanged.
//
// THE ZOMBIE (ai/brain.ts ARMORED_STATS via spawnStats — it wins over the irradiated and sprinter variants, and it never sprints):
// its type's stats with hp x ARMORED.hpScale (shambler 100 -> 140, coated 165 -> 231), its swipe x ARMORED.damageScale (10 -> 12.5,
// 15 -> 18.75) and a hit stagger only from ARMORED.staggerMin damage in one hit (everyone else: 20). Speeds, reach, swing timing, senses,
// radius and turn rate are its type's.
//
// THE ARMOR (resolveArmorHit; per actor, ArmorState): a PLATE (the plate carrier) over the torso hit zone and a HELMET over the head zone.
//  - A bullet / pellet / blade on a STANDING piece passes only `pen` of its damage (after the weapon's part multiplier: the headshot bonus
//    applies to what gets through); the rest is spent on the piece's hp. When the piece's hp is spent it breaks off (it stopped what it had
//    left, the remainder of that hit goes through) and later hits on that zone are full again.
//  - Limbs are bare: full damage, always.
//  - Never zero: pen is at least ARMORED.minPen, so a stopped hit still hurts a little, alerts the zombie and counts as a hit.
//  - pen = WeaponDef.armorPen when the weapon sets it (lane ARMS: the base's three guns), else the per-caliber default (defaultArmorPen):
//    9 mm 0.15 · 12 gauge 0.2 per pellet · 5.56 0.35 · .50 0.8 · melee 0.3 · any other caliber 0.25.
//  - Fire, explosions, acid, the Blightbelly burst and the train's armour are PART-LESS damage: they never come through this rule, so they
//    ignore the armour (they hurt an armored zombie like any other).
//  - The state lives on the living actor only: a revisit rebuilds a living armored zombie at full armour (kills are remembered by the
//    layout's kill memory as for every spawn; nothing refills a dead one). A carried body records which pieces it still wore
//    (corpse/bodyRecord.ts `armored`).

import type {ZombieSpawn} from '../gen/stationTypes';
import type {ZombiePool} from './wardrobe';

export const ARMORED = {
  /** Stable key (own-stream hash prefix of the actor's draws: game.ts spawnEnemy). Never rename. */
  key: 'armored',
  /** hp: this x its type's (shambler 140, coated 231). */
  hpScale: 1.4,
  /** Swipe damage: this x its type's (shambler 12.5, coated 18.75). */
  damageScale: 1.25,
  /** One hit must deal at least this much (after the armour) to stagger it (ai/brain.ts: 20 for every other enemy). */
  staggerMin: 35,
  /** The plate carrier's hp: damage it stops before it breaks off. */
  plateHp: 120,
  /** The helmet's hp. */
  helmetHp: 60,
  /** The least fraction any hit passes through a standing piece (never a zero-damage hit). */
  minPen: 0.05,
} as const;

/** Per-caliber through-fractions when the weapon sets no `armorPen` (keys: the caliber id lower-cased without punctuation). */
export const CALIBER_ARMOR_PEN: Readonly<Record<string, number>> = {
  '9x19mm': 0.15,
  '12ga': 0.2,
  '556x45mm': 0.35,
  '50ae': 0.8,
};
/** A melee weapon's through-fraction (blade / club on a plate). */
export const MELEE_ARMOR_PEN = 0.3;
/** Any other caliber (one this table does not know yet). */
export const OTHER_ARMOR_PEN = 0.25;

/** A hit zone (ai/zombieActor.ts HitPart). */
export type ArmorPart = 'head' | 'torso' | 'limb';
/** An armour piece. */
export type ArmorPiece = 'plate' | 'helmet';

/** What the rule reads from the weapon (WeaponDef satisfies it). */
export interface ArmorSource {
  armorPen?: number;
  caliber?: string;
  melee?: unknown;
}

/** A living armored zombie's armour (per actor, never persisted). */
export interface ArmorState {
  /** The piece still stands. */
  plate: boolean;
  helmet: boolean;
  /** Damage each piece can still stop. */
  plateHp: number;
  helmetHp: number;
}

/** One hit through the rule. */
export interface ArmorHit {
  /** Damage that reaches the zombie (> 0 for any positive hit). */
  amount: number;
  /** Damage the piece stopped. */
  absorbed: number;
  /** A standing piece took (part of) the hit: metal sparks and ring, no blood / wound / flesh confirm. */
  deflected: boolean;
  /** This hit broke the plate / helmet off (it leaves the body; later hits on that zone are full). */
  plateBroke: boolean;
  helmetBroke: boolean;
}

/** A spawn that is an armored zombie: tagged by lane GEN and of the ordinary family (a special family never is, whatever its tag). */
export function isArmored(s: Pick<ZombieSpawn, 'archetype' | 'armored'>): boolean {
  return s.armored === true && (s.archetype ?? 'zombie') === 'zombie';
}

/** Full armour (a newly built living armored zombie). */
export function newArmorState(): ArmorState {
  return {plate: true, helmet: true, plateHp: ARMORED.plateHp, helmetHp: ARMORED.helmetHp};
}

const caliberKey = (c: string): string => c.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The per-caliber default through-fraction of a weapon without `armorPen` (see the header). */
export function defaultArmorPen(src: Pick<ArmorSource, 'caliber' | 'melee'>): number {
  if (src.caliber) {
    const k = caliberKey(src.caliber);
    const exact = CALIBER_ARMOR_PEN[k];
    if (exact !== undefined) return exact;
    // (a spelling this table does not list: '.50 AE', '50ae', '5.56mm', '9mm', '12-gauge' ...)
    if (k.startsWith('50')) return CALIBER_ARMOR_PEN['50ae'];
    if (k.startsWith('556')) return CALIBER_ARMOR_PEN['556x45mm'];
    if (k.startsWith('12')) return CALIBER_ARMOR_PEN['12ga'];
    if (k.startsWith('9')) return CALIBER_ARMOR_PEN['9x19mm'];
    return OTHER_ARMOR_PEN;
  }
  return src.melee ? MELEE_ARMOR_PEN : OTHER_ARMOR_PEN;
}

/** The through-fraction of a weapon on a standing piece: its own `armorPen`, else the caliber default; within [ARMORED.minPen, 1]. */
export function armorPenOf(src: ArmorSource): number {
  const p = typeof src.armorPen === 'number' && Number.isFinite(src.armorPen) ? src.armorPen : defaultArmorPen(src);
  return Math.min(1, Math.max(ARMORED.minPen, p));
}

/** The piece covering a hit zone (limbs: none). */
export function pieceFor(part: ArmorPart): ArmorPiece | null {
  return part === 'torso' ? 'plate' : part === 'head' ? 'helmet' : null;
}

/**
 * One hit of `amount` (after falloff and the weapon's part multiplier) on hit zone `part` of an armored zombie whose armour is `state`
 * (mutated: the piece's hp is spent, a spent piece breaks). Returns what gets through and what happened (see the header).
 */
export function resolveArmorHit(state: ArmorState, part: ArmorPart, amount: number, src: ArmorSource): ArmorHit {
  const out: ArmorHit = {amount: amount > 0 ? amount : 0, absorbed: 0, deflected: false, plateBroke: false, helmetBroke: false};
  const piece = pieceFor(part);
  if (!(amount > 0) || !piece || !state[piece]) return out;
  const pen = armorPenOf(src), through = amount * pen, stopped = amount - through;
  const hpKey = piece === 'plate' ? 'plateHp' : 'helmetHp';
  const left = Math.max(0, state[hpKey]);
  out.deflected = true;
  if (stopped < left) {
    state[hpKey] = left - stopped;
    out.amount = through;
    out.absorbed = stopped;
    return out;
  }
  // spent: the piece stops what it had left and breaks off; the rest of this hit goes through
  state[hpKey] = 0;
  state[piece] = false;
  out.amount = through + (stopped - left);
  out.absorbed = left;
  if (piece === 'plate') out.plateBroke = true; else out.helmetBroke = true;
  return out;
}

/**
 * The soldier look (ai/wardrobe.ts pickZombieLook pool; game.ts buildEnemyActor passes it for an armored spawn): olive cargo pants, no hat
 * (the helmet goes on), a gas mask or respirator on about half of them, and a DRAB top whenever one fits the body. Only the existing tops
 * whose own base colour map is already drab qualify (measured: the charcoal blazer, mean OKLab chroma 0.007, and the khaki trench coat,
 * 0.043 — the coated type wears the trench where it fits); never the red hoodie, the mustard sweater, the red plaid flannel, the hi-vis
 * vest or the hi-vis parka ('coat'). Only a body a drab top fits is a soldier: never the pale bodies (they need a top none of the drab
 * ones fits) or the station agent (no top fits it: its own light-blue shirt would show). The body is otherwise the ordinary seeded pick.
 * Hash-seeded like every look (no RNG stream: nothing else moves). game/tests/armored-zombie-actor.test.ts measures every top on its
 * shipped map (exactly the drab ones allowed) and checks each allowed body has a drab top variant.
 */
export const ARMORED_LOOK_POOL: ZombiePool = {
  bodies: {paleGaze: 0, paleRevenant: 0, paleApparition: 0, agent: 0},
  wearables: {
    cargo: 1, jeans: 0, slacks: 0,
    hardhat: 0, cap: 0, beanie: 0,
    gasmask: 1, respirator: 0.6,
    blazer: 1, trench: 1, hoodie: 0, sweater: 0, flannel: 0, hivis: 0, coat: 0, puffer: 0,
  },
  none: {lower: 0, head: 1, face: 1.2, upper: 0},
};
