// Task studio-surface-military-base-20261128-204709-01 (lane ARMS): the Military Base's three BASE-ONLY guns' WeaponDefs (ids:
// items/militaryBaseIds.ts). weapons.ts spreads them into WEAPONS after every existing weapon (the flamethrower / putter EXTRA route: they are
// NOT weapon-variety identities, weapons/varietyIds.ts, and never enter a find pool). One of each lies in each version-3 district's base as a
// layout pickup (lane GEN); never loot, a weapon find, market stock or the dev drop (items/baseArmsItems.ts BASE_ONLY_ITEM_IDS).
// A leaf module: import only TYPES from weapons.ts (runtime helpers: weapons/recoil.ts, the hold rules of weapons/varietyGuns.ts).
//
// User: "The prize is three functional weapons found only at the base: LMG, sawed-off combat shotgun, and Deagle-style hand cannon. Make
// them worthwhile, distinct in game handling". Each one is the best of its kind at ONE thing and pays for it (tests/base-arms.test.ts has
// the table). References: rifle auto 0.1 s / 24 / 30 (2.1 s reload); pump 0.82 s / 9 x 15 / 6 shells; pistol semi 0.16 s / 17 / 15;
// Overwatch 46 per shot; Hornet 0.07 s (stays the fastest cadence); Thresher equip 0.8 s / moveMult 0.88 (stay the heaviest extremes).
//  - BARRAGE (LMG, 5.56, 100-round box): SUSTAINED HEAVY FIRE — auto at 0.085 s with heavier 5.56 rounds (26: ~306 dps), 100 rounds = 8.5 s
//    of fire (2600 damage a box: the most of any gun); then a long box change (5.0 s, 6.2 s from empty: open the cover, lay a new belt).
//    Heavy: a poor hip cone, a large move penalty, slow to raise (0.78 s), you walk slower (0.89); the recoil CLIMBS over a long string
//    (x2 by the 14th round) with sideways jitter and the cone BLOOMS (to 0.05 rad) and recovers slowly; aiming must settle (0.5 s).
//  - BREACHER (sawed-off semi-auto combat shotgun, 12 gauge, 4 + 1): the FASTEST-CYCLING repeating shotgun — semi at 0.24 s (vs the
//    Thresher's 0.45), 10 x 13 per shell, five shells (four in the tube + one chambered), loaded shell by shell quickly (2.3 s for all five
//    vs the pump's 3.7 s for six); the WIDEST cone of every shotgun and the HARSHEST falloff (full damage only to 4 m, 15 % by 16 m), a
//    bloom with fast follow-ups; quick to raise (0.36 s) and light (0.96).
//  - MAGISTRATE (.50 AE hand cannon, 7-round magazine): HUGE PER-SHOT damage — 74 a round (the most of any single-projectile gun; head x2.8
//    = 207: one head shot drops even a coated zombie, two body shots a standard one) with a big kick and push; slow (0.42 s), a 7-round
//    magazine, each shot resets its aim settle; its .50 rounds are found only at the base (ammo_50ae).
// `armorPen` (the contract's field; ai/armoredZombie.ts, lane ARMOR): the share of a hit that passes a standing plate / helmet — Barrage 0.45
// a round, Breacher 0.2 a pellet, Magistrate 0.85. The older guns set none (the per-caliber default).
//
// HELD VIEW: the weapon-variety guns' anchored hip (weapons/varietyGuns.ts anchoredHip / HOLD_RULES: the Grip at the starter pistol's hand
// depth, the Sight where the pistol's shows) from the cooked model's markers (assets/baseArmsModels.generated.ts); until a model is
// delivered the fallback hips below (rounded anchored poses) stand and the gun is simply not drawn in the hands. ADS from its `Sight`.
import type {WeaponDef} from './weapons';
import {firingRecoil} from './recoil';
import {HOLD_RULES, anchoredHip} from './varietyGuns';
import {BASE_HANDCANNON_ID, BASE_LMG_ID, BASE_SHOTGUN_ID, type BaseWeaponId} from '../items/militaryBaseIds';
import {BASE_ARMS_MODELS} from '../assets/baseArmsModels.generated';

/** Real overall lengths (m) the cook scales the models to (the registry's own length wins once delivered). */
export const BASE_GUN_LENGTHS: Readonly<Record<BaseWeaponId, number>> = {[BASE_LMG_ID]: 1.04, [BASE_SHOTGUN_ID]: 0.62, [BASE_HANDCANNON_ID]: 0.27};
/** Each gun's hold rule (weapons/varietyGuns.ts HOLD_RULES): the two long guns' shouldered hold, the hand cannon's pistol hold. */
export const BASE_GUN_HOLD: Readonly<Record<BaseWeaponId, 'long' | 'handgun'>> = {[BASE_LMG_ID]: 'long', [BASE_SHOTGUN_ID]: 'long', [BASE_HANDCANNON_ID]: 'handgun'};
/** The .50 AE caliber (items/calibers.ts BASE_CALIBER_IDS: base-only; its item is items/militaryBaseIds.ts BASE_AMMO_50_ID). */
export const BASE_50_CALIBER = '.50AE' as const;

type Vec3 = [number, number, number];

/** The view config of a base gun (model key = its id; hip anchored on the delivered model's markers, else the fallback). */
function baseView(id: BaseWeaponId, fallbackHip: Vec3, ads: {sightRelief: number; sightLift: number; aim: Vec3}): WeaponDef['view'] {
  const kind = BASE_GUN_HOLD[id], r = HOLD_RULES[kind], m = BASE_ARMS_MODELS[id];
  return {
    model: id, hip: anchoredHip(m, kind, fallbackHip), aim: ads.aim, hipYaw: r.yaw, hipPitch: r.pitch, hipRoll: r.roll,
    length: m?.length ?? BASE_GUN_LENGTHS[id], sightRelief: ads.sightRelief, sightLift: ads.sightLift,
    ...(r.kickTravel !== 1 ? {kickTravel: r.kickTravel} : {}),
  };
}

export const BASE_ARMS_DEFS: Readonly<Record<BaseWeaponId, WeaponDef>> = {
  barrage: {
    id: BASE_LMG_ID, itemId: BASE_LMG_ID, caliber: '5.56x45mm', magazine: 100, auto: true, interval: 0.085,
    damage: 26, pellets: 1, spreadHip: 0.045, spreadAim: 0.006, spreadMove: 0.04,
    range: 100, falloffStart: 50, falloffMin: 0.7, headMult: 2.4, limbMult: 0.7, armorPen: 0.45, knockback: 0.3,
    reload: {kind: 'magazine', time: 5.0, emptyTime: 6.2},
    recoil: firingRecoil({pitch: 0.011, yaw: 0.009, kick: 0.04, recover: 7}),
    recoilClimb: {climb: 0.07, cap: 14, jitter: 0.01},
    bloom: {per: 0.003, max: 0.05, decay: 0.04},
    aimSettle: {time: 0.5, extra: 0.015, shot: 0.12},
    equipTime: 0.78, aimFov: 54, moveMult: 0.89, noise: 36, sound: 'rifle',
    view: baseView(BASE_LMG_ID, [0.16, -0.24, -0.36], {sightRelief: 0.3, sightLift: 0.012, aim: [0, -0.15, -0.3]}),
  },
  breacher: {
    id: BASE_SHOTGUN_ID, itemId: BASE_SHOTGUN_ID, caliber: '12ga', magazine: 5, auto: false, interval: 0.24,
    damage: 13, pellets: 10, spreadHip: 0.1, spreadAim: 0.08, spreadMove: 0.014,
    range: 16, falloffStart: 4, falloffMin: 0.15, headMult: 1.7, limbMult: 0.75, armorPen: 0.2, knockback: 0.6,
    reload: {kind: 'shell', start: 0.3, each: 0.34, end: 0.28},
    recoil: firingRecoil({pitch: 0.068, yaw: 0.024, kick: 0.1, recover: 9}),
    bloom: {per: 0.012, max: 0.036, decay: 0.08},
    equipTime: 0.36, aimFov: 64, moveMult: 0.96, noise: 40, sound: 'shotgun', shotCycle: 'none',
    view: baseView(BASE_SHOTGUN_ID, [0.2, -0.24, -0.36], {sightRelief: 0.3, sightLift: 0.015, aim: [0, -0.12, -0.3]}),
  },
  magistrate: {
    id: BASE_HANDCANNON_ID, itemId: BASE_HANDCANNON_ID, caliber: BASE_50_CALIBER, magazine: 7, auto: false, interval: 0.42,
    damage: 74, pellets: 1, spreadHip: 0.032, spreadAim: 0.0035, spreadMove: 0.035,
    range: 70, falloffStart: 30, falloffMin: 0.6, headMult: 2.8, limbMult: 0.75, armorPen: 0.85, knockback: 0.7,
    reload: {kind: 'magazine', time: 1.9, emptyTime: 2.3},
    recoil: firingRecoil({pitch: 0.065, yaw: 0.012, kick: 0.08, recover: 6}),
    aimSettle: {time: 0.35, extra: 0.012, shot: 1},
    equipTime: 0.45, aimFov: 56, moveMult: 0.99, noise: 36, sound: 'pistol',
    view: baseView(BASE_HANDCANNON_ID, [0.159, -0.16, -0.36], {sightRelief: 0.32, sightLift: 0.012, aim: [0, -0.1, -0.32]}),
  },
};
