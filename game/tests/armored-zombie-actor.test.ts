// Task studio-surface-military-base-20261128-204709-01 (lane ARMOR): THE ARMORED SOLDIER ZOMBIE IN THE GAME — the worn pieces and every
// bullet path through the one armour step (the pure rule: tests/armored-zombie.test.ts).
//  - Game.buildEnemyActor (the real method, on a Game shell with REAL stripped bodies): a spawn tagged `armored` wears a helmet on its Head
//    bone and a plate carrier on its Chest bone, has full armour, the soldier wardrobe (no hat) and the armored stats; the same spawn
//    untagged wears nothing and is built exactly as before; the build is deterministic; the pieces ride the bones and are never disposed
//    with an actor (shared with the gear item).
//  - Game.fire (the real method on a Game shell over a generated Subway station, real Levels rays, real ZombieActors and hit volumes):
//    pistol rounds on the plate pass 15 % with metal sparks + the ring and NO wound / blood / flesh confirm (the steel hit marker); the
//    plate breaks (clang, hidden, a rigid chunk thrown off) and the next round is full flesh damage; the shotgun's nine pellets — one
//    ring per shot, sparks per pellet, aggregated damage; the helmet; an untagged zombie takes the old path exactly.
//  - The train's roof sentry (world/sentryTurret.ts, helpers/sentryFixture.ts): its 5.56 rounds through the same step.
//  - A carried body records the pieces it still wore (corpse/bodyRecord.ts `armored`); the soldier tops (drab on their shipped maps).
//  - The worn pieces are the cooked Meshy helmet / plate carrier (enemy-armored-*.glb, boot-loaded): their own material as generated, the
//    helmet shell over the cranium, the carrier's hollow wrapping the chest band, the break chunk the same piece; the files, allowlist,
//    provenance and credits.
import * as THREE from 'three';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterAll, afterEach, beforeAll, describe, expect, it} from 'vitest';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {installCanvasShim} from './helpers/canvas2d';
import {loadStripped} from './helpers/openablesFixture';
import {loadZombieModels, recorder, sentryWorld, teardownSentryWorlds, type SentryWorld} from './helpers/sentryFixture';
import {MODEL_FILES} from '../src/assets/manifest';
import {ARMORED_CARRIER_CAVITY, ARMORED_GEAR_MODELS, ARMORED_HELMET_SHELL} from '../src/assets/armoredGear.generated';
import {LEVEL_ONLY_RULES} from '../src/assets/levelAssets';
import {ZOMBIE_BODIES, ZOMBIE_WEARABLES, ZombieLookLibrary} from '../src/ai/outfits';
import {ZombieActor} from '../src/ai/zombieActor';
import type {EnemyActor} from '../src/ai/creatureArchetypes';
import {ARMORED, ARMORED_LOOK_POOL, CALIBER_ARMOR_PEN, newArmorState, resolveArmorHit, type ArmorPart, type ArmorState} from '../src/ai/armoredZombie';
import {ARMOR_FIT, ARMOR_PIECE_MODEL, applyArmorWorn, armorWorn, breakArmorPiece, installArmor, measureArmorFit, registerArmorPieceModel, resetArmorFits, wornStandin} from '../src/ai/armoredGear';
import {nearestEnemyHit} from '../src/combat/enemyRay';
import {aimPoint, type V3} from '../src/craft/sentry';
import {turretMount} from '../src/craft/trainFixtures';
import {mulberry32} from '../src/core/rng';
import {bodyProblem, copyBody, type BodyRecordJSON} from '../src/corpse/bodyRecord';
import type {ZombieSpawn} from '../src/gen/stationTypes';
import {WEAPONS, WeaponController, type WeaponDef} from '../src/weapons/weapons';
import {PLAYER_TRAIN_SPEC as SPEC} from '../src/world/playerTrainSpec';

installCanvasShim(false);
afterEach(teardownSentryWorlds);

const GAME = fileURLToPath(new URL('..', import.meta.url));
const {Game} = await import('../src/game');

const models: Record<string, GLTF> = {};
let looks: ZombieLookLibrary;
const KEYS = ['zombieBody_lastshift', 'zombieBody_scavenger', 'zombieBody_courier', 'zombieBody_heavyset', 'zombieBody_tall', 'outfit_cargo', 'outfit_jeans', 'outfit_gasmask', 'outfit_respirator',
  'outfit_hoodie', 'outfit_sweater', 'outfit_beanie', 'outfit_cap', 'outfit_hardhat', 'outfit_hivis', 'outfit_blazer', 'outfit_trench', 'outfit_coat'] as const;

beforeAll(async () => {
  for (const k of KEYS) models[k] = await loadStripped(MODEL_FILES[k].url);
  looks = new ZombieLookLibrary(models);
  await loadZombieModels();
}, 240000);

/** Game.buildEnemyActor (the real method) on a shell: the loaded models, no lazily loaded enemy models. */
function builder() {
  const shell = Object.create(Game.prototype) as {buildEnemyActor(s: ZombieSpawn, i: number, seed: number, rand: () => number): {actor: EnemyActor; fallback: boolean}};
  Object.assign(shell, {assets: {models}, zombieLooks: undefined, propModels: new Map()});
  return shell;
}

const SPAWN: ZombieSpawn = {x: 0, z: 0, yaw: 0, type: 'shambler', area: 0};
const wrapsOf = (root: THREE.Object3D) => { const out: THREE.Object3D[] = []; root.traverse(o => { if (/^armor-/.test(o.name)) out.push(o); }); return out; };

describe('armored zombie: the worn pieces (Game.buildEnemyActor)', () => {
  it('a tagged spawn wears a helmet on Head and a plate carrier on Chest, full armour, armored stats, no hat; untagged: none of it', () => {
    resetArmorFits();
    const g = builder();
    let hats = 0, brightTops = 0;
    const tops = new Map<string, number>();
    for (let i = 0; i < 12; i++) {
      for (const type of ['shambler', 'coated'] as const) {
        const a = g.buildEnemyActor({...SPAWN, type, armored: true}, i, 4242, mulberry32(i)).actor as ZombieActor;
        expect(a.armor, `armored #${i}`).toBeTruthy();
        const w = a.armor!;
        expect(w.state).toEqual(newArmorState());
        expect(w.helmet!.parent!.name).toBe('Head');
        expect(w.plate!.parent!.name).toBe('Chest');
        let pieces = 0;
        for (const p of [w.helmet!, w.plate!]) p.traverse(o => { if ((o as THREE.Mesh).isMesh) { pieces++; expect(o.castShadow).toBe(true); } });
        expect(pieces).toBeGreaterThanOrEqual(2);
        expect(w.source.helmet).toMatch(/stand-in/); // (Node: the gear derivatives are not loaded — the labelled worn stand-in)
        expect(a.brain.hp).toBeCloseTo(type === 'shambler' ? 140 : 231, 9);
        expect(a.brain.stats.staggerMin).toBe(ARMORED.staggerMin);
        expect(a.meshes.some(m => m.userData.slot === 'head')).toBe(false); // the soldier pool: no hat (the helmet goes on)
        // a drab top on every body one fits (these three bodies all fit the blazer; the courier the trench too: coated wears it)
        const top = a.meshes.filter(m => m.userData.slot === 'upper').map(m => m.userData.wearable as string);
        expect(top, `armored #${i} ${type}`).toHaveLength(1);
        expect(['blazer', 'trench']).toContain(top[0]);
        tops.set(`${type}:${top[0]}`, (tops.get(`${type}:${top[0]}`) ?? 0) + 1);
        a.dispose();
        const b = g.buildEnemyActor({...SPAWN, type}, i, 4242, mulberry32(i)).actor as ZombieActor;
        expect(b.armor).toBeNull();
        expect(wrapsOf(b.root)).toEqual([]);
        expect(b.brain.hp).toBeCloseTo(type === 'shambler' ? 100 : 165, 9);
        if (b.meshes.some(m => m.userData.slot === 'head')) hats++;
        if (b.meshes.some(m => m.userData.slot === 'upper' && ['hoodie', 'sweater', 'hivis', 'coat'].includes(m.userData.wearable as string))) brightTops++;
        b.dispose();
      }
    }
    expect(hats).toBeGreaterThan(0); // (the ordinary wardrobe still wears hats and bright tops: the pool is the armored spawn's only)
    expect(brightTops).toBeGreaterThan(0);
    expect(tops.get('coated:trench')).toBeGreaterThan(0); // the coated soldiers' khaki trench where it fits
    expect(tops.get('shambler:blazer')).toBeGreaterThan(0);
    expect(tops.has('shambler:trench')).toBe(false); // (a heavy coat is the coated type's)
  });

  it('deterministic: the same spawn / index / seed builds the same look, fit and pieces; the build draws only from the stream handed in', () => {
    resetArmorFits();
    const g = builder();
    const shape = (a: ZombieActor) => {
      a.root.updateMatrixWorld(true);
      return {
        meshes: a.meshes.map(m => `${m.userData.slot}:${m.name}`),
        helmet: a.armor!.helmet!.matrix.toArray().map(v => +v.toFixed(6)),
        plate: a.armor!.plate!.matrix.toArray().map(v => +v.toFixed(6)),
      };
    };
    for (const i of [0, 3, 7]) {
      let d1 = 0, d2 = 0;
      const r1 = mulberry32(99), r2 = mulberry32(99);
      const a = g.buildEnemyActor({...SPAWN, armored: true}, i, 777, () => { d1++; return r1(); }).actor as ZombieActor;
      resetArmorFits(); // (the fit cache never changes the answer)
      const b = g.buildEnemyActor({...SPAWN, armored: true}, i, 777, () => { d2++; return r2(); }).actor as ZombieActor;
      expect(shape(b)).toEqual(shape(a));
      expect(d2).toBe(d1);
      // the armour adds no draw: an untagged build of the same index draws exactly as many from its stream
      let d3 = 0;
      const r3 = mulberry32(99);
      const c = g.buildEnemyActor({...SPAWN}, i, 777, () => { d3++; return r3(); }).actor as ZombieActor;
      expect(d3).toBe(d1);
      a.dispose(); b.dispose(); c.dispose();
    }
  });

  it('the pieces ride the rig (a Run frame moves the helmet with the Head bone); dispose leaves the shared gear geometry / material alone', () => {
    resetArmorFits();
    const a = builder().buildEnemyActor({...SPAWN, armored: true}, 2, 4242, mulberry32(5)).actor as ZombieActor;
    const w = a.armor!, head = a.bone('Head')!;
    a.root.updateMatrixWorld(true);
    const offset = new THREE.Matrix4().copy(head.matrixWorld).invert().multiply(w.helmet!.matrixWorld);
    const p0 = new THREE.Vector3().setFromMatrixPosition(w.helmet!.matrixWorld);
    for (let k = 0; k < 8; k++) a.animate(0.06, 'Run', 2.5);
    a.root.updateMatrixWorld(true);
    const p1 = new THREE.Vector3().setFromMatrixPosition(w.helmet!.matrixWorld);
    expect(p1.distanceTo(p0)).toBeGreaterThan(0.05); // it moved with the clip
    const offset1 = new THREE.Matrix4().copy(head.matrixWorld).invert().multiply(w.helmet!.matrixWorld);
    for (let i = 0; i < 16; i++) expect(offset1.elements[i]).toBeCloseTo(offset.elements[i], 6); // rigidly on the bone
    let disposed = 0;
    w.helmet!.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.addEventListener('dispose', () => disposed++); (m.material as THREE.Material).addEventListener('dispose', () => disposed++); } });
    a.dispose();
    expect(disposed).toBe(0);
  });

  it('a break hides the worn piece and throws ONE rigid metal chunk (its posed shape, bounded chunk physics); without a sink it only hides', () => {
    resetArmorFits();
    const a = builder().buildEnemyActor({...SPAWN, armored: true}, 1, 4242, mulberry32(3)).actor as ZombieActor;
    const calls: {half: THREE.Vector3; s: {mat: string; density: number; vel: THREE.Vector3}}[] = [];
    const sink = {spawnFlesh: (geo: THREE.BufferGeometry, _m: THREE.Material, _p: THREE.Vector3, _q: THREE.Quaternion, half: THREE.Vector3, s: {mat: 'metal'; density: number; vel: THREE.Vector3; spin: THREE.Vector3}) => {
      calls.push({half: half.clone(), s}); return new THREE.Mesh(geo);
    }};
    const thrown = breakArmorPiece(a.armor!, 'plate', new THREE.Vector3(0, 0, -1), sink);
    expect(thrown).toBeTruthy();
    expect(a.armor!.plate!.visible).toBe(false);
    expect(calls).toHaveLength(1);
    expect(calls[0].s.mat).toBe('metal');
    expect(calls[0].s.vel.z).toBeLessThan(0); // along the shot
    expect(Math.max(calls[0].half.x, calls[0].half.y, calls[0].half.z)).toBeLessThan(0.5);
    expect(a.armor!.counts).toMatchObject({broken: 1, thrown: 1});
    expect(breakArmorPiece(a.armor!, 'plate', new THREE.Vector3(0, 0, -1), sink)).toBeNull(); // (once)
    expect(breakArmorPiece(a.armor!, 'helmet', new THREE.Vector3(1, 0, 0), null)).toBeNull();
    expect(a.armor!.helmet!.visible).toBe(false);
    expect(calls).toHaveLength(1);
    a.dispose();
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// Game.fire on a shell over a generated Subway station (the sentry fixture's world: real Levels, the parked train's boxes)

const MNT = turretMount(SPEC);

/** A real armored (or plain) zombie with its feet at `feet`, built like Game.spawnEnemy (the armour fitted at the rest pose), idling. */
function zombieAt(feet: V3, armored: boolean, hp = 1e6, yaw = Math.PI / 2): ZombieActor {
  const spawn: ZombieSpawn = {x: feet.x, z: feet.z, yaw, type: 'shambler', area: 0, y: feet.y, ...(armored ? {armored: true as const} : {})};
  const a = new ZombieActor(looks.build({body: 'lastshift', wear: {lower: 'cargo'}}), spawn, mulberry32(11));
  if (armored) installArmor(a);
  a.brain.y = feet.y;
  for (let i = 0; i < 4; i++) { a.animate(1 / 30, 'Idle', 0); a.syncTransform(); a.root.position.y = a.brain.y; a.root.updateMatrixWorld(true); a.updateVolumes(); }
  a.brain.hp = hp;
  return a;
}

/** The Game shell fire() runs on: real rays / volumes / falloff, recorded sound / effects / wounds / HUD. */
function fireShell(s: SentryWorld, eye: THREE.Vector3, zombies: EnemyActor[]) {
  const sfx = recorder(), fx = recorder(), hud = recorder(), wounds: {part: string; damage: number}[] = [];
  const chunks: {mat: string}[] = [];
  const sink = {spawnFlesh: (geo: THREE.BufferGeometry, _m: unknown, _p: unknown, _q: unknown, _h: unknown, o: {mat: string}) => { chunks.push({mat: o.mat}); return new THREE.Mesh(geo); }};
  const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 70);
  camera.position.copy(eye);
  let fwd = new THREE.Vector3(0, 0, -1);
  const shell = Object.create(Game.prototype) as Record<string, unknown> & {fire(def: WeaponDef): void};
  Object.assign(shell, {
    prof: {begin() {}, end() {}}, stats: {shots: 0, hits: 0, headshots: 0, kills: 0}, shotCounter: 0,
    damage: {beginShot() {}, hitZombie: (_z: unknown, _p: unknown, _d: unknown, part: string, shot: {damage: number}) => { wounds.push({part, damage: shot.damage}); },
      corpseHit: () => null, knockPickups: () => false, hitWorld() {}},
    sfx: sfx.target, fx: fx.target, hud: hud.target,
    viewmodel: {fire() {}, muzzleWorld: () => eye.clone()}, muzzleT: 0, muzzleLight: new THREE.Object3D(),
    forward: () => fwd.clone(), currentSpread: () => 0, aiming: false, weapon: {streak: 0}, rand: mulberry32(1),
    recoilPitch: 0, recoilYaw: 0, bloom: 0, camera,
    player: {x: eye.x, y: eye.y - 1.62, z: eye.z, pitch: 0, crouched: false},
    physics: {onFire() {}, ragdoll: () => true, chunks: sink},
    levels: s.levels, layout: s.lay, propIndex: s.host.propIndex, skywaysCar: null, zombies, corpses: null,
    marketCombat: {rayHit: () => null, endShot: () => ({hit: false, kill: false}), pellet() {}},
    stock: {pelletHit: () => null, shoot() {}}, alertZombies() {}, bulletHitHandlers: [],
    armorHost: {fx: fx.target, sfx: sfx.target, chunks: sink},
  });
  return {
    shell, sfx, fx, hud, wounds, chunks,
    /** One trigger pull of `def` aimed at world point `at` (no spread). */
    shoot(def: WeaponDef, at: V3) {
      fwd = new THREE.Vector3(at.x - eye.x, at.y - eye.y, at.z - eye.z).normalize();
      camera.lookAt(at.x, at.y, at.z);
      shell.fire(def);
    },
  };
}

/** The rule on a COPY of `state` for the hits of one shot: what the zombie should lose, how many hits reached flesh, whether it broke. */
function expectShot(state: ArmorState, part: ArmorPart, amounts: number[], def: WeaponDef) {
  const st = {...state};
  let dealt = 0, flesh = 0, broke = false;
  for (const a of amounts) { const r = resolveArmorHit(st, part, a, def); dealt += r.amount; if (!r.deflected) flesh++; broke ||= r.plateBroke || r.helmetBroke; }
  return {dealt, flesh, broke};
}

const metalSparks = (fx: ReturnType<typeof recorder>) => fx.of('impact').filter(c => c.args[2] === 'metal');
const sounds = (sfx: ReturnType<typeof recorder>, surface: string) => sfx.of('impact').filter(c => c.args[3] === surface).length;

/** A shooter's eye on the platform with a clear line to the zombie's chest AND head (the first candidate that has both). */
function range(s: SentryWorld, armored: boolean) {
  const feet = s.stand(MNT.x, -8)!;
  const z = zombieAt(feet, armored);
  const chest = {x: 0, y: 0, z: 0}, head = {x: 0, y: 0, z: 0};
  expect(aimPoint(z.hitVolumes, 'torso', chest)).toBe(true);
  expect(aimPoint(z.hitVolumes, 'head', head)).toBe(true);
  /** The hit along the clear line from `eye` to `to` (null: the world first). */
  const line = (eye: THREE.Vector3, to: V3) => {
    const d = new THREE.Vector3(to.x - eye.x, to.y - eye.y, to.z - eye.z), dist = d.length();
    d.normalize();
    const eh = nearestEnemyHit(eye, d, dist + 1, [z]), w = s.levels.raycast(eye, d, dist + 1);
    return eh && w.t > eh.t ? eh : null;
  };
  for (const [dx, dz] of [[4, 0], [-4, 0], [5, 0], [-5, 0], [3, -1], [-3, -1], [6, 0], [-6, 0]]) {
    const f = s.stand(MNT.x + dx, -8 + dz);
    if (!f) continue;
    const eye = new THREE.Vector3(f.x, f.y + 1.62, f.z);
    const c = line(eye, chest), h = line(eye, head);
    if (c?.part === 'torso' && h?.part === 'head') return {z, eye, chest, head, dist: c.t, headDist: h.t};
  }
  throw new Error('no clear line on this platform');
}

describe('armored zombie: Game.fire (hitscan + pellets) through the one armour step', () => {
  it('pistol: 15 % through the plate with sparks + ring and no flesh; the plate breaks (clang, thrown); then full flesh damage', () => {
    resetArmorFits();
    const s = sentryWorld({ammo: 0});
    const {z, eye, chest, dist} = range(s, true);
    const F = fireShell(s, eye, [z]);
    const def = WEAPONS.pistol, full = def.damage * WeaponController.falloff(def, dist), pen = CALIBER_ARMOR_PEN['9x19mm'];
    F.shoot(def, chest);
    expect(z.brain.hp).toBeCloseTo(1e6 - full * pen, 6);
    expect(metalSparks(F.fx)).toHaveLength(1);
    expect(metalSparks(F.fx)[0].args[3]).toMatchObject({decal: false});
    expect(sounds(F.sfx, 'metal')).toBe(1);
    expect(F.wounds).toEqual([]); // no wound / blood / flesh pieces
    expect(F.sfx.count('hitConfirm')).toBe(0); // no flesh confirm
    expect(F.hud.of('hitmarker').map(c => c.args)).toEqual([[false, true]]); // the steel marker
    expect(z.armor!.state.plateHp).toBeCloseTo(ARMORED.plateHp - full * (1 - pen), 6);
    // keep shooting the plate until it breaks: each shot loses what the rule says; the break shot clangs and throws the plate off
    let shots = 1;
    while (z.armor!.state.plate && shots < 40) {
      const want = expectShot(z.armor!.state, 'torso', [full], def), hp0 = z.brain.hp;
      F.shoot(def, chest);
      shots++;
      expect(hp0 - z.brain.hp).toBeCloseTo(want.dealt, 6);
      expect(want.flesh).toBe(0);
    }
    const st = newArmorState();
    let toBreak = 0;
    while (st.plate) { resolveArmorHit(st, 'torso', full, def); toBreak++; }
    expect(shots).toBe(toBreak);
    expect(toBreak).toBe(Math.ceil(ARMORED.plateHp / (full * (1 - pen)))); // (9 pistol rounds at full range damage)
    expect(F.sfx.count('armorClang')).toBe(1);
    expect(z.armor!.plate!.visible).toBe(false);
    expect(F.chunks).toEqual([{mat: 'metal'}]);
    expect(F.wounds).toEqual([]);
    // the next round: full damage, the wound and the flesh confirm, the ordinary hit marker
    const hp = z.brain.hp;
    F.hud.calls.length = 0;
    F.shoot(def, chest);
    expect(hp - z.brain.hp).toBeCloseTo(full, 6);
    expect(F.wounds).toEqual([{part: 'torso', damage: full}]);
    expect(F.sfx.count('hitConfirm')).toBe(1);
    expect(F.hud.of('hitmarker').map(c => c.args)).toEqual([[false, false]]);
  });

  it('shotgun: nine pellets on the plate — sparks per pellet, ONE ring per shot, aggregated 20 %; the second shot breaks it mid-volley', () => {
    resetArmorFits();
    const s = sentryWorld({ammo: 0});
    const {z, eye, chest, dist} = range(s, true);
    const F = fireShell(s, eye, [z]);
    const def = WEAPONS.shotgun, per = def.damage * WeaponController.falloff(def, dist), pen = CALIBER_ARMOR_PEN['12ga'];
    expect(def.pellets).toBe(9);
    F.shoot(def, chest);
    expect(z.brain.hp).toBeCloseTo(1e6 - 9 * per * pen, 6);
    expect(metalSparks(F.fx)).toHaveLength(9);
    expect(sounds(F.sfx, 'metal')).toBe(1);
    expect(F.wounds).toEqual([]);
    expect(F.sfx.count('hitConfirm')).toBe(0);
    // the second shot: the plate has 120 - 9 x per x 0.8 left; the pellet that spends it breaks it, the rest hit flesh in full
    const want = expectShot(z.armor!.state, 'torso', Array(9).fill(per), def);
    expect(want.broke).toBe(true);
    expect(want.flesh).toBeGreaterThan(0);
    expect(want.flesh).toBeLessThan(9);
    const hp = z.brain.hp;
    F.shoot(def, chest);
    expect(hp - z.brain.hp).toBeCloseTo(want.dealt, 6);
    expect(z.armor!.state.plate).toBe(false);
    expect(F.sfx.count('armorClang')).toBe(1);
    expect(F.chunks).toEqual([{mat: 'metal'}]);
    expect(F.wounds).toHaveLength(want.flesh); // the flesh pellets only
    expect(F.sfx.count('hitConfirm')).toBe(1); // once per enemy per shot (aggregated)
  });

  it('the helmet: a head round passes 15 % x the head multiplier (no skull crack, no headshot tally) until it is shot off; then a headshot', () => {
    resetArmorFits();
    const s = sentryWorld({ammo: 0});
    const {z, eye, head, headDist} = range(s, true);
    const F = fireShell(s, eye, [z]);
    const def = WEAPONS.pistol;
    const amount = def.damage * WeaponController.falloff(def, headDist) * def.headMult, pen = CALIBER_ARMOR_PEN['9x19mm'];
    F.shoot(def, head);
    expect(1e6 - z.brain.hp).toBeCloseTo(amount * pen, 6);
    expect(z.armor!.state.helmetHp).toBeCloseTo(ARMORED.helmetHp - amount * (1 - pen), 6);
    expect((F.shell.stats as {headshots: number}).headshots).toBe(0);
    expect(F.sfx.count('hitConfirm')).toBe(0);
    expect(metalSparks(F.fx)).toHaveLength(1);
    expect(z.armor!.state.plate).toBe(true); // a head hit never touches the plate
    // the second head round spends the helmet (60 hp: 40.8 x 0.85 per round): it breaks, the next is a real headshot
    F.shoot(def, head);
    expect(z.armor!.state.helmet).toBe(false);
    expect(z.armor!.helmet!.visible).toBe(false);
    expect(F.chunks).toEqual([{mat: 'metal'}]);
    expect(F.sfx.count('armorClang')).toBe(1);
    const hp = z.brain.hp;
    F.shoot(def, head);
    expect(hp - z.brain.hp).toBeCloseTo(amount, 6);
    expect((F.shell.stats as {headshots: number}).headshots).toBe(1);
    expect(F.sfx.of('hitConfirm').map(c => c.args[4])).toEqual([true]); // the skull crack now
    expect(F.wounds).toEqual([{part: 'head', damage: amount}]);
  });

  it('an UNTAGGED zombie takes the old path exactly: full damage, the wound, the flesh confirm, no sparks / ring', () => {
    const s = sentryWorld({ammo: 0});
    const {z, eye, chest, dist} = range(s, false);
    const F = fireShell(s, eye, [z]);
    for (const def of [WEAPONS.pistol, WEAPONS.shotgun]) {
      const hp = z.brain.hp, per = def.damage * WeaponController.falloff(def, dist);
      F.wounds.length = 0;
      F.shoot(def, chest);
      expect(hp - z.brain.hp).toBeCloseTo(per * def.pellets, 6);
      expect(F.wounds).toHaveLength(def.pellets);
    }
    expect(z.armor).toBeNull();
    expect(metalSparks(F.fx)).toHaveLength(0);
    expect(sounds(F.sfx, 'metal')).toBe(0);
    expect(F.sfx.count('hitConfirm')).toBe(2);
    expect(F.hud.of('hitmarker').map(c => c.args)).toEqual([[false, false], [false, false]]);
  });
});

describe('armored zombie: the roof sentry', () => {
  it("the sentry's 5.56 rounds go through the same step: 35 % with sparks, no wound; the plate breaks on schedule; then full", () => {
    resetArmorFits();
    const s = sentryWorld({ammo: 40, rand: () => 0});
    const chunks: string[] = [];
    (s.host.physics as Record<string, unknown>).chunks = {spawnFlesh: (geo: THREE.BufferGeometry, _m: unknown, _p: unknown, _q: unknown, _h: unknown, o: {mat: string}) => { chunks.push(o.mat); return new THREE.Mesh(geo); }};
    const z = zombieAt(s.stand(MNT.x, -8)!, true, 1e6, 0.4); // (facing the car as the sentry fixture's zombies do: the chest toward the turret)
    s.host.zombies.push(z as never);
    const def = WEAPONS.rifle, pen = CALIBER_ARMOR_PEN['556x45mm'];
    s.deploy();
    s.until(() => s.sys.counts.shots >= 1);
    expect(s.sys.lastShot).toMatchObject({result: 'enemy', part: 'torso'});
    expect(s.sys.lastShot!.dist).toBeLessThan(def.falloffStart); // (no falloff: every round is the rifle's damage)
    const full = def.damage;
    expect(s.sys.lastShot!.damage).toBeCloseTo(full * pen, 9);
    expect(1e6 - z.brain.hp).toBeCloseTo(full * pen, 9);
    expect(s.dmg.count('hitZombie')).toBe(0);
    expect(s.fx.of('impact').filter(c => c.args[2] === 'metal')).toHaveLength(1);
    expect(s.sfx.of('impact').filter(c => c.args[3] === 'metal')).toHaveLength(1);
    // to the break: the rule on a copy says how many rounds it takes
    const st = newArmorState();
    let toBreak = 0;
    while (st.plate) { resolveArmorHit(st, 'torso', full, def); toBreak++; }
    s.until(() => !z.armor!.state.plate, 30);
    expect(s.sys.counts.shots).toBe(toBreak);
    expect(s.sfx.count('armorClang')).toBe(1);
    expect(chunks).toEqual(['metal']);
    expect(z.armor!.plate!.visible).toBe(false);
    expect(s.dmg.count('hitZombie')).toBe(0);
    const n = s.sys.counts.shots;
    s.until(() => s.sys.counts.shots > n);
    expect(s.sys.lastShot!.damage).toBeCloseTo(full, 6);
    expect(s.dmg.count('hitZombie')).toBe(1);
  });
});

describe('armored zombie: a carried body and the save', () => {
  const rec = (extra: Partial<BodyRecordJSON> = {}): BodyRecordJSON =>
    ({id: 'base:surface#12', arch: 'zombie', seed: 4242, type: 'shambler', pose: 'lying', x: -2, y: SPEC.floorY, z: 0.1, q: [0, 0, 0, 1], scale: 1.01, ...extra});
  const ok = (v: unknown) => bodyProblem(v, {world: false, feedable: a => a === 'zombie'});
  it('records the pieces it still wore; validated exactly; copied; an ordinary body has no field', () => {
    expect(ok(rec())).toBeNull();
    expect(ok(rec({armored: {plate: true, helmet: false}}))).toBeNull();
    for (const bad of [{plate: 1, helmet: true}, {plate: true}, {plate: true, helmet: true, extra: true}, [true, true], null, 'yes'])
      expect(ok({...rec(), armored: bad})).toMatch(/malformed armour/);
    const r = rec({armored: {plate: false, helmet: true}}), c = copyBody(r);
    expect(c.armored).toEqual({plate: false, helmet: true});
    expect(c.armored).not.toBe(r.armored);
    expect('armored' in copyBody(rec())).toBe(false);
  });

  it('armorWorn / applyArmorWorn: a rebuilt body keeps a piece that was shot off OFF (hidden, no throw); a worn one stays', () => {
    resetArmorFits();
    const a = builder().buildEnemyActor({...SPAWN, armored: true}, 4, 4242, mulberry32(2)).actor as ZombieActor;
    expect(armorWorn(a.armor!)).toEqual({plate: true, helmet: true});
    breakArmorPiece(a.armor!, 'helmet', new THREE.Vector3(1, 0, 0), null);
    a.armor!.state.helmet = false;
    expect(armorWorn(a.armor!)).toEqual({plate: true, helmet: false});
    const b = builder().buildEnemyActor({...SPAWN, armored: true}, 4, 4242, mulberry32(2)).actor as ZombieActor;
    applyArmorWorn(b.armor!, {plate: true, helmet: false});
    expect(b.armor!.state).toMatchObject({plate: true, helmet: false, helmetHp: 0, plateHp: ARMORED.plateHp});
    expect(b.armor!.helmet!.visible).toBe(false);
    expect(b.armor!.plate!.visible).toBe(true);
    expect(b.armor!.counts.thrown).toBe(0);
    a.dispose(); b.dispose();
  });
});

describe('armored zombie: game.ts wiring (source)', () => {
  const src = fs.readFileSync(path.join(GAME, 'src/game.ts'), 'utf8');
  const body = (sig: string) => { const i = src.indexOf(sig); expect(i, sig).toBeGreaterThan(0); return src.slice(i, src.indexOf('\n  }\n', i)); };
  it('an armored spawn draws from its OWN stream (this.rand never moves for it); the build installs the armour', () => {
    expect(src).toMatch(/isArmored\(s\) \? mulberry32\(hashString\(`\$\{ARMORED\.key\}-actor:\$\{i\}`, this\.currentSeed >>> 0\)\)/);
    expect(body('buildEnemyActor(s: ZombieSpawn')).toMatch(/if \(armored\) installArmor\(actor\);/);
  });
  it('fire / meleeContact: the armour step before the wound; the wound and the flesh confirm only when no standing piece took the hit', () => {
    const fire = body('private fire(def: WeaponDef)'), melee = body('private meleeContact(');
    for (const f of [fire, melee]) {
      expect(f).toMatch(/enemyArmorHit\(this\.armorHost, /);
      expect(f.indexOf('enemyArmorHit(this.armorHost')).toBeLessThan(f.indexOf('this.damage.hitZombie('));
    }
    expect(fire).toMatch(/if \(!ar\?\.deflected\) this\.damage\.hitZombie\(bestZ/);
    expect(melee).toMatch(/if \(ar\?\.deflected\) anyArmor = true; else \{ anyFlesh = true; this\.damage\.hitZombie\(z/);
    expect(melee).toMatch(/if \(!ar\?\.deflected\) this\.sfx\.hitConfirm\(/);
  });
});

/** sRGB 8-bit -> OKLab (the soldier tops' measurement). */
const SRGB_LIN = Float64Array.from({length: 256}, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
function toOklab(r: number, g: number, b: number, out: Float64Array): void {
  const R = SRGB_LIN[r], G = SRGB_LIN[g], B = SRGB_LIN[b];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), q = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  out[0] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * q;
  out[1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * q;
  out[2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * q;
}

describe('armored zombie: the soldier tops and the stand-in', () => {
  it('the soldier tops: every upper garment the pool allows is drab on its SHIPPED map, and every drab one is allowed (no bright top)', async () => {
    const sharp = (await import('sharp')).default;
    const {NodeIO} = await import('@gltf-transform/core');
    const {KHRMeshQuantization, KHRTextureTransform} = await import('@gltf-transform/extensions');
    const io = new NodeIO().registerExtensions([KHRMeshQuantization, KHRTextureTransform]);
    const lab = new Float64Array(3);
    const verdict: Record<string, {chroma: number; vivid: number; drab: boolean; allowed: boolean}> = {};
    const fitted = new Set<string>(); // bodies an ALLOWED top has a shipped variant for (ai/wardrobe.ts outfitNodeName)
    for (const w of ZOMBIE_WEARABLES.filter(x => x.slot === 'upper')) {
      const file = (MODEL_FILES as Record<string, {url: string} | undefined>)[w.model];
      if (!file || !fs.existsSync(path.join(GAME, 'public', file.url))) continue; // (the puffer never shipped)
      const doc = await io.read(path.join(GAME, 'public', file.url));
      if ((ARMORED_LOOK_POOL.wearables?.[w.id] ?? 0) > 0) {
        for (const nd of doc.getRoot().listNodes()) { const m = /^Outfit_[^_]+__(.+)$/.exec(nd.getName()); if (m && nd.getMesh()) fitted.add(m[1]); }
      }
      let n = 0, sa = 0, sb = 0, vivid = 0;
      for (const m of doc.getRoot().listMaterials()) {
        const img = m.getBaseColorTexture()?.getImage();
        if (!img) continue;
        const {data} = await sharp(Buffer.from(img)).resize(128, 128, {fit: 'fill'}).ensureAlpha().raw().toBuffer({resolveWithObject: true});
        for (let i = 0; i < data.length; i += 4) {
          toOklab(data[i], data[i + 1], data[i + 2], lab);
          sa += lab[1]; sb += lab[2]; n++;
          if (Math.hypot(lab[1], lab[2]) > 0.08) vivid++;
        }
      }
      const chroma = Math.hypot(sa / n, sb / n), share = vivid / n;
      // drab: a low mean chroma AND (almost) no vivid texels (a hi-vis stripe / a red plaid is not drab, whatever its mean)
      verdict[w.id] = {chroma: +chroma.toFixed(3), vivid: +share.toFixed(3), drab: chroma <= 0.05 && share <= 0.02, allowed: (ARMORED_LOOK_POOL.wearables?.[w.id] ?? 0) > 0};
    }
    for (const [id, v] of Object.entries(verdict)) expect(v.allowed, `${id} ${JSON.stringify(v)}`).toBe(v.drab);
    expect(Object.entries(verdict).filter(([, v]) => v.allowed).map(([id]) => id).sort()).toEqual(['blazer', 'trench']);
    // every body the soldier pool can pick has a drab top variant (none shows its own clothing bare); every body without one is excluded
    for (const b of ZOMBIE_BODIES) {
      const weight = ARMORED_LOOK_POOL.bodies?.[b.id] ?? b.weight;
      expect(weight > 0, `${b.id}: drab top variant ${fitted.has(b.id)}`).toBe(fitted.has(b.id));
    }
  });

  it('the Node stand-in (no piece model loaded) is the labelled olive primitive set', () => {
    for (const piece of ['helmet', 'plate'] as const) {
      const meshes: THREE.Mesh[] = [];
      wornStandin(piece).traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      expect(meshes.map(m => m.name)).toEqual([`armor-standin-${piece}`]);
      expect((meshes[0].material as THREE.MeshStandardMaterial).map).toBeNull(); // (vertex colours only: no drawn texture)
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// The cooked Meshy pieces (tools/asset-pipeline/enemy/build-armored-gear.mjs): worn as generated, fitted per look, no clipping

/** The plane y = h through a mesh's triangles (root-frame positions): 2D segments. */
function sliceAt(P: Float32Array, I: ArrayLike<number>, h: number): number[][] {
  const segs: number[][] = [];
  for (let t = 0; t < I.length; t += 3) {
    const pts: number[][] = [];
    for (let e = 0; e < 3; e++) {
      const a = I[t + e], b = I[t + (e + 1) % 3], ya = P[a * 3 + 1] - h, yb = P[b * 3 + 1] - h;
      if ((ya < 0) === (yb < 0)) continue;
      const u = ya / (ya - yb);
      pts.push([P[a * 3] + (P[b * 3] - P[a * 3]) * u, P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * u]);
    }
    if (pts.length === 2) segs.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]]);
  }
  return segs;
}
/** Distance from (ox, oz) along (dx, dz) to the first segment (Infinity: an opening). */
function rayHit(segs: number[][], ox: number, oz: number, dx: number, dz: number): number {
  let best = Infinity;
  for (const [x0, z0, x1, z1] of segs) {
    const ex = x1 - x0, ez = z1 - z0, den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) continue;
    const wx = x0 - ox, wz = z0 - oz, t = (wx * ez - wz * ex) / den, u = (wx * dz - wz * dx) / den;
    if (t > 1e-6 && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}
/** A worn piece's triangles in the actor's root frame (rest pose). */
function pieceInRoot(a: ZombieActor, wrap: THREE.Object3D): {P: Float32Array; I: ArrayLike<number>; box: THREE.Box3} {
  a.root.updateMatrixWorld(true);
  const inv = a.root.matrixWorld.clone().invert();
  let mesh: THREE.Mesh | null = null;
  wrap.traverse(o => { if ((o as THREE.Mesh).isMesh && !mesh) mesh = o as THREE.Mesh; });
  const m = mesh as unknown as THREE.Mesh, pos = m.geometry.attributes.position, M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
  const P = new Float32Array(pos.count * 3), v = new THREE.Vector3(), box = new THREE.Box3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(M); P.set([v.x, v.y, v.z], i * 3); box.expandByPoint(v); }
  return {P, I: m.geometry.index!.array, box};
}
/** Root-frame positions of the vertices whose dominant skin bone is in `bones` (the meshes of `slots`). */
function weightedPoints(a: ZombieActor, bones: ReadonlySet<string>, slots: readonly string[]): THREE.Vector3[] {
  a.root.updateMatrixWorld(true);
  const inv = a.root.matrixWorld.clone().invert(), out: THREE.Vector3[] = [];
  for (const m of a.meshes.filter(x => slots.includes(x.userData.slot as string))) {
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight, names = m.skeleton.bones.map(b => b.name);
    const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    for (let i = 0; i < m.geometry.attributes.position.count; i++) {
      let best = 0;
      for (let c = 1; c < 4; c++) if (sw.getComponent(i, c) > sw.getComponent(i, best)) best = c;
      if (!bones.has(names[si.getComponent(i, best)])) continue;
      out.push(m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(M));
    }
  }
  return out;
}
/** Of `pts` within `band` (y), how many lie OUTSIDE the piece's wall seen from (cx, cz) (sliced every 1 cm). */
function poking(piece: {P: Float32Array; I: ArrayLike<number>}, pts: THREE.Vector3[], band: readonly [number, number], cx: number, cz: number) {
  let n = 0, out = 0, worst = 0;
  const slices = new Map<number, number[][]>();
  for (const p of pts) {
    if (p.y < band[0] || p.y > band[1]) continue;
    const h = Math.round(p.y * 100) / 100;
    let segs = slices.get(h);
    if (!segs) slices.set(h, segs = sliceAt(piece.P, piece.I, h));
    const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d < 1e-6) continue;
    n++;
    const wall = rayHit(segs, cx, cz, dx / d, dz / d);
    if (d >= wall) { out++; worst = Math.max(worst, d - wall); if (process.env.ARMOR_POKE_LOG) fs.appendFileSync(process.env.ARMOR_POKE_LOG, `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)} d ${d.toFixed(3)} wall ${wall.toFixed(3)} band ${band.map(v => v.toFixed(3))} c ${cx.toFixed(3)},${cz.toFixed(3)}\n`); }
  }
  return {n, out, worst};
}

describe('armored zombie: the Meshy helmet + plate carrier (enemy-armored-*.glb, as generated)', () => {
  const PUBLIC = path.join(GAME, 'public');
  beforeAll(async () => {
    registerArmorPieceModel('helmet', await loadStripped(ARMORED_GEAR_MODELS.helmet.url));
    registerArmorPieceModel('plate', await loadStripped(ARMORED_GEAR_MODELS.carrier.url));
    resetArmorFits();
  });
  afterAll(() => { registerArmorPieceModel('helmet', null); registerArmorPieceModel('plate', null); resetArmorFits(); });

  it('the cooked files: registry = file bytes, allowlisted, in no level family (boot-loaded everywhere), provenance + credits, frame', async () => {
    const allow = JSON.parse(fs.readFileSync(path.join(GAME, '..', 'tools/release/public-inputs.json'), 'utf8')) as {files: {path: string; bytes: number; sha256: string}[]};
    const credits = fs.readFileSync(path.join(PUBLIC, 'assets/CREDITS.md'), 'utf8');
    const prov = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'assets/derivatives/enemy-armored-gear-20261129.json'), 'utf8'));
    const {createHash} = await import('node:crypto');
    for (const [id, task] of [['helmet', '01a2249d-4a68-70bd-a855-b7ea1a6e68db'], ['carrier', '01a2249d-6dcd-7210-94c5-fbaa90940c62']] as const) {
      const m = ARMORED_GEAR_MODELS[id], buf = fs.readFileSync(path.join(PUBLIC, m.url));
      expect(buf.length, id).toBe(m.bytes);
      const hash = createHash('sha256').update(buf).digest('hex');
      expect(allow.files.find(f => f.path === m.url), id).toEqual({path: m.url, bytes: m.bytes, sha256: hash});
      expect(LEVEL_ONLY_RULES.some(r => r.path.test(m.url)), `${id}: no level family`).toBe(false);
      expect(credits).toContain(`\`${m.url}\``);
      expect(credits).toContain(task);
      const p = prov.models.find((x: {id: string}) => x.id === id);
      expect(p).toMatchObject({file: m.url, sha256: hash, meshyTaskId: task, reservation: id === 'helmet' ? 'R013' : 'R014'});
      expect(p.texturePolicy ?? prov.texturePolicy).toMatch(/no retexture/);
      expect(m.dims[1], `${id}: grounded frame`).toBeGreaterThan(0);
    }
    expect(prov.grant).toBe('c7a87fae-7aca-461b-bf0b-21e29b956df7');
    expect(JSON.stringify(prov)).not.toMatch(/https?:|token=|Signature=/i);
    // the helmet's shell: the top of the piece; the strap below it. The carrier's cavity: inside its bounds, a real hollow
    expect(ARMORED_HELMET_SHELL.max[1]).toBeCloseTo(ARMORED_GEAR_MODELS.helmet.dims[1], 3);
    expect(ARMORED_HELMET_SHELL.min[1]).toBeGreaterThan(0.05);
    expect(ARMORED_HELMET_SHELL.brim).toBeGreaterThan(ARMORED_HELMET_SHELL.min[1]); // (the rails / nape reach below the front rim)
    const C = ARMORED_GEAR_MODELS.carrier.dims;
    expect(ARMORED_CARRIER_CAVITY.w).toBeGreaterThan(0.5 * C[0]);
    expect(ARMORED_CARRIER_CAVITY.d).toBeGreaterThan(0.4 * C[2]);
    expect(ARMORED_CARRIER_CAVITY.x[0]).toBeGreaterThan(-C[0] / 2);
    expect(ARMORED_CARRIER_CAVITY.x[1]).toBeLessThan(C[0] / 2);
    // Game.load boot-loads them with the item models (so a carried armored body in the train / a host station wears them too)
    const src = fs.readFileSync(path.join(GAME, 'src/game.ts'), 'utf8');
    const load = src.slice(src.indexOf('  async load(onProgress'), src.indexOf('registerItemModels(m as unknown'));
    expect(load).toMatch(/const armorPieces = preloadArmorPieces\(\);/);
    expect(load).toMatch(/await armorPieces;/);
  });

  it('worn: the cooked pieces with their OWN material (no clone, no grade), helmet on Head, carrier on Chest; the chunk is the same piece', () => {
    resetArmorFits();
    const mats = new Set<THREE.Material>();
    const a = builder().buildEnemyActor({...SPAWN, armored: true}, 3, 4242, mulberry32(4)).actor as ZombieActor;
    const w = a.armor!;
    expect(w.source.helmet).toContain(ARMOR_PIECE_MODEL.helmet.url);
    expect(w.source.plate).toContain(ARMOR_PIECE_MODEL.plate.url);
    expect(w.helmet!.parent!.name).toBe(ARMOR_FIT.helmet.bone);
    expect(w.plate!.parent!.name).toBe(ARMOR_FIT.plate.bone);
    const meshOf = (o: THREE.Object3D) => { let m: THREE.Mesh | null = null; o.traverse(c => { if ((c as THREE.Mesh).isMesh && !m) m = c as THREE.Mesh; }); return m as unknown as THREE.Mesh; };
    const h = meshOf(w.helmet!), p = meshOf(w.plate!);
    expect(h.name).toBe('enemy-armored-helmet');
    expect(p.name).toBe('enemy-armored-carrier');
    for (const m of [h, p]) { mats.add(m.material as THREE.Material); expect((m.material as THREE.Material).name).toMatch(/^enemy-armored-/); }
    // a second armored zombie shares the SAME material + geometry instances (one program; nothing cloned or graded per actor)
    const b = builder().buildEnemyActor({...SPAWN, type: 'coated', armored: true}, 5, 4242, mulberry32(4)).actor as ZombieActor;
    expect(meshOf(b.armor!.helmet!).material).toBe(h.material);
    expect(meshOf(b.armor!.plate!).geometry).toBe(p.geometry);
    expect(mats.size).toBe(2);
    // the break-off chunk: the same piece's geometry (all of its vertices), its material
    const thrown: {geo: THREE.BufferGeometry; mat: THREE.Material}[] = [];
    const sink = {spawnFlesh: (geo: THREE.BufferGeometry, mat: THREE.Material) => { thrown.push({geo, mat}); return new THREE.Mesh(geo, mat); }};
    breakArmorPiece(w, 'plate', new THREE.Vector3(0, 0, -1), sink);
    breakArmorPiece(w, 'helmet', new THREE.Vector3(1, 0, 0), sink);
    expect(thrown.map(t => t.geo.attributes.position.count)).toEqual([p.geometry.attributes.position.count, h.geometry.attributes.position.count]);
    expect(thrown.map(t => t.mat)).toEqual([p.material, h.material]);
    a.dispose(); b.dispose();
  });

  it('fit per look (every soldier body, both types): the shell over the cranium, rim at / above the brow; the hollow carrier wraps the torso', () => {
    resetArmorFits();
    const rows: string[] = [];
    const checks: {tag: string; cp: ReturnType<typeof poking>; hp: ReturnType<typeof poking>}[] = [];
    for (const body of ['lastshift', 'courier', 'scavenger', 'heavyset', 'tall']) {
      for (const [type, upper] of [['shambler', 'blazer'], ['coated', 'trench'], ['coated', 'blazer']] as const) {
        const look = {body, wear: {lower: 'cargo', upper}};
        if (!looks.isValid(look)) continue;
        const a = new ZombieActor(looks.build(look), {...SPAWN, type, armored: true}, mulberry32(9));
        const w = installArmor(a), fit = measureArmorFit(a)!;
        const tag = `${type} ${body} ${upper}`;
        // the helmet: its shell wider than the cranium, its crown over the head, its rim not under the brow; the head inside the shell
        const H = pieceInRoot(a, w.helmet!), k = new THREE.Vector3().setFromMatrixScale(fit.helmet).x;
        const shellMax = ARMORED_HELMET_SHELL.max[1] * k + fit.helmet.elements[13], brim = ARMORED_HELMET_SHELL.brim * k + fit.helmet.elements[13];
        const hs = fit.head.getSize(new THREE.Vector3()), hc = fit.cranium.getCenter(new THREE.Vector3()), crs = fit.cranium.getSize(new THREE.Vector3());
        expect((ARMORED_HELMET_SHELL.max[0] - ARMORED_HELMET_SHELL.min[0]) * k, tag).toBeGreaterThanOrEqual(crs.x * ARMOR_FIT.helmet.widthGain - 1e-9);
        expect((ARMORED_HELMET_SHELL.max[2] - ARMORED_HELMET_SHELL.min[2]) * k, tag).toBeGreaterThanOrEqual(crs.z * ARMOR_FIT.helmet.depthGain - 1e-9);
        expect(shellMax, tag).toBeGreaterThan(fit.head.max.y);
        expect(brim, tag).toBeGreaterThanOrEqual(fit.head.max.y - ARMOR_FIT.helmet.brimBelowTop * hs.y - 1e-9); // (never over the eyes)
        const headPts = weightedPoints(a, new Set(['Head']), ['body']);
        const hp = poking(H, headPts, [brim + 0.01, shellMax], hc.x, hc.z);
        // the carrier: its top at the shoulders, its cavity wrapping the chest band (x / z), no torso vertex through its walls
        const C = pieceInRoot(a, w.plate!);
        expect(C.box.max.y, tag).toBeCloseTo(fit.torso.max.y - ARMOR_FIT.plate.topBelowChest, 3);
        const S = new THREE.Vector3().setFromMatrixScale(fit.plate), T = new THREE.Vector3().setFromMatrixPosition(fit.plate);
        const cav = {x0: T.x + S.x * ARMORED_CARRIER_CAVITY.x[0], x1: T.x + S.x * ARMORED_CARRIER_CAVITY.x[1], z0: T.z + S.z * ARMORED_CARRIER_CAVITY.z[0], z1: T.z + S.z * ARMORED_CARRIER_CAVITY.z[1]};
        expect(cav.x0, tag).toBeLessThan(fit.chest.min.x);
        expect(cav.x1, tag).toBeGreaterThan(fit.chest.max.x);
        expect(cav.z0, tag).toBeLessThan(fit.chest.min.z);
        expect(cav.z1, tag).toBeGreaterThan(fit.chest.max.z);
        const torsoPts = weightedPoints(a, new Set(['Chest', 'Spine']), ['body', 'upper']);
        // (every height the carrier has walls at: open arm holes / neck count as openings)
        const cp = poking(C, torsoPts, [C.box.min.y, C.box.max.y], (cav.x0 + cav.x1) / 2, (cav.z0 + cav.z1) / 2);
        rows.push(`${tag}: helmet k ${k.toFixed(3)} head-in-shell ${hp.out}/${hp.n} (worst ${hp.worst.toFixed(3)}) · carrier scale ${S.toArray().map(v => v.toFixed(3))} torso-in-cavity ${cp.out}/${cp.n} (worst ${cp.worst.toFixed(3)})`);
        checks.push({tag, cp, hp});
        a.dispose();
      }
    }
    if (process.env.ARMOR_FIT_LOG) fs.writeFileSync(process.env.ARMOR_FIT_LOG, rows.join('\n') + '\n');
    expect(rows.length).toBeGreaterThanOrEqual(10);
    for (const {tag, cp, hp} of checks) {
      expect(cp.n, tag).toBeGreaterThan(100);
      expect(cp.out / cp.n, `${tag} carrier ${JSON.stringify(cp)}`).toBeLessThanOrEqual(0.01);
      expect(cp.worst, `${tag} carrier`).toBeLessThan(0.012);
      expect(hp.n, tag).toBeGreaterThan(50);
      expect(hp.out / hp.n, `${tag} helmet ${JSON.stringify(hp)}`).toBeLessThanOrEqual(0.01);
    }
  });
});
