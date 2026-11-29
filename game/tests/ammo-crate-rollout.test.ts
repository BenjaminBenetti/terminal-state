// Task studio-surface-military-base-meshy-auth-recovery-20261128-235333-01 (lane CRATE, step 2): A BASE CRATE ROLLED OUT AND LOADED — on
// lane GEN's REAL version-3 district (the game's inputs) with the real systems in Game's order (helpers/surfaceTruckCargo.ts: the train
// equipment, the vehicle controller + the truck, the district cargo; no fake truck). User: "The player must be able to roll a crate out,
// load it into the truck …". One district per host (subway 11, office 12, mall 13):
//  - the district's first entry seeds the base's three crates exactly at GEN's poses (the depot's one unit first);
//  - the truck is DRIVEN (keys only) from its parking pose to the base's loading point (base.loading);
//  - an armory crate is GRABBED in the vault from behind its handle ([E] held) and walked out (W held, the player turning toward the
//    path at a walker's rate — the dolly ahead of the player, the controller's own collision and floor rule) through the double door and
//    the issue room to the truck's tail, where [E] secures it on a bed point; then the motor-pool crate out of the bay the same way onto
//    a second point;
//  - the truck is driven back to the checkpoint with both: each crate exactly at its point every frame; the district's record validates
//    with both secured, their uids and rounds; one unit each, one place, nothing seeded again.
// The truck's routes are planned on the clear streets (cells past the fog-pressure warning line left out: out there the truck strains and
// breaks down — world/surface/truckPressure.ts; a first draft's shortest path crossed pressured ground and the truck broke down).
// The path the player follows is planned on the runtime's move rule (helpers/dollyRoute.ts: full moveCart steps of the loaded dolly);
// following it is the real controller. Test placement (said plainly): the player is stood behind the crate's handle in the vault.
import {describe, expect, it} from 'vitest';
import {installCanvasShim} from './helpers/canvas2d';
import {CELL} from '../src/gen/grid';
import {levelsOf} from '../src/gen/levels';
import {FOG_PRESSURE, fogPressureAt} from '../src/world/surface/fogPressure';
import {generateSurfaceDistrict, setSurfaceGenDebug, surfaceGenDebug} from '../src/gen/surface/index';
import type {PropPlacement} from '../src/gen/props';
import type {SurfaceBaseCrate} from '../src/gen/surface/surfaceTypes';
import {PropIndex} from '../src/core/physics';
import {EQUIPMENT, STATION_EQUIPMENT_LANE, stationEquipmentProblem, type EquipmentJSON} from '../src/craft/equipment';
import {AMMO_CRATE_KIND, AMMO_CRATE_TABLES} from '../src/items/militaryBaseIds';
import {EQUIPMENT_TEXT, type LiveUnit} from '../src/world/trainEquipment';
import {CARGO_TEXT} from '../src/world/surface/cargo';
import {SURFACE_CARGO_LANE, securedOf, surfaceCargoProblem} from '../src/world/surface/cargoStore';
import {carToWorld} from '../src/world/skywaysCarSpec';
import {TRUCK_SPEC} from '../src/world/surface/truckSpec';
import {truckStateOf} from '../src/world/surface/truckCondition';
import {CART_LOOK} from '../src/world/fuelCartModel';
import {frame, press} from './helpers/skywaysCarHost';
import {holdE, lookAtUnit, stand} from './helpers/trainEquipmentHost';
import {DISTRICT, STATION} from './helpers/surfaceCargoHost';
import {getInTruck} from './helpers/surfaceTruckHost';
import {driveRoute, planRoute, type District} from './helpers/surfaceTruckDistrict';
import {truckCargoWorld, type TruckCargoWorld} from './helpers/surfaceTruckCargo';
import {dollyBody, dollyRoute} from './helpers/dollyRoute';

installCanvasShim(false);

const DEF = EQUIPMENT[AMMO_CRATE_KIND];
const LABEL = CARGO_TEXT.label;
const stacksOf = (u: {slots?: EquipmentJSON['slots'] | LiveUnit['slots']}) => JSON.stringify((u.slots ?? []).map(s => s && [s.uid, s.itemId, s.count]));
const prompt = (w: TruckCargoWorld) => w.h.promptProviders.map(f => f()).find(Boolean) ?? null;
const fwd = (yaw: number) => ({x: -Math.sin(yaw), z: -Math.cos(yaw)});
/** One district per host (the base test's first seeds). */
const CASES: ['subway' | 'office' | 'mall', number][] = [['subway', 11], ['office', 12], ['mall', 13]];
/** The walker's turn rate (rad/s) steering the grabbed dolly. */
const TURN = 1.8;

/** A version-3 district as the truck helpers take it (the generator's debug record kept: its pending-prop cells). */
function v3District(host: 'subway' | 'office' | 'mall', seed: number): District {
  setSurfaceGenDebug(true);
  const L = generateSurfaceDistrict(host, {levelSeed: seed, surfaceVersion: 2, districtVersion: 3});
  return {seed, host, L, S: L.surface!, levels: levelsOf(L), taken: surfaceGenDebug(L)?.taken ?? new Uint8Array(L.grid.w * L.grid.h)};
}

/**
 * The district for route PLANNING only: every cell past the fog-pressure warning line marked taken (the truck strains and breaks down out
 * there: world/surface/truckPressure.ts — a driver keeps to the clear streets; the base road and the compound are 0 by GEN's rule).
 */
function clearOfFog(D: District): District {
  const g = D.L.grid, taken = D.taken.slice(), B = D.S.boundary;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (fogPressureAt(B, (x + 0.5) * CELL, (y + 0.5) * CELL) > FOG_PRESSURE.warn * 0.5) taken[y * g.w + x] = 1;
  return {...D, taken};
}

/** Every record of the run naming each uid (the train's, both sections' equipment lanes and secured lists), the live world flushed first. */
function recordUids(w: TruckCargoWorld): string[] {
  w.eq.flush();
  const out: string[] = [];
  for (const r of w.h.playerTrain.equipment.records()) out.push(r.uid);
  for (const k of [STATION, DISTRICT]) {
    for (const r of w.h.run.laneStore<{here: EquipmentJSON[]}>(STATION_EQUIPMENT_LANE, k)?.here ?? []) out.push(r.uid);
    for (const m of securedOf(w.h.run.laneStore(SURFACE_CARGO_LANE, k))) out.push(m.unit.uid);
  }
  return out.sort();
}

/** The unit's largest offset from the truck's point `id` (its body and its one view). */
function atPoint(w: TruckCargoWorld, u: LiveUnit, id: string): number {
  const p = w.car.truckAttachPoints().find(q => q.id === id)!;
  const g = u.view.group;
  return Math.max(Math.abs(u.body.x - p.x), Math.abs(u.body.y - p.y), Math.abs(u.body.z - p.z), Math.abs(u.body.yaw - p.yaw),
    Math.abs(g.position.x - p.x), Math.abs(g.position.y - p.y), Math.abs(g.position.z - p.z));
}

describe('base crates rolled out of the armory vault and the motor-pool bay and loaded into the truck (GEN\'s real v3 district, the real systems)', () => {
  for (const [host, seed] of CASES) it(`${host} seed ${seed}: seeded at GEN's poses; the truck driven to the loading point; both crates walked out on their dollies, secured, driven to the checkpoint`, () => {
    const D = v3District(host, seed), base = D.S.base!;
    expect(D.S.v).toBe(3);
    const w = truckCargoWorld(D), {h, eq, car} = w;
    // 1. seeded once with the depot's one unit: the three crates exactly at GEN's poses
    expect(w.cargo.counts).toMatchObject({seeded: 1, seededCrates: 3});
    const crates = eq.all().map(u => eq.unit(u.uid)!).filter(u => u.kind === AMMO_CRATE_KIND);
    expect(crates.length).toBe(3);
    for (const c of base.crates) expect(crates.filter(u => Math.hypot(u.body.x - c.pose.x, u.body.z - c.pose.z) < 1e-3).length, `at ${c.table} ${c.pose.x},${c.pose.z}`).toBe(1);
    const seeded = recordUids(w);
    const unitAt = (c: SurfaceBaseCrate) => crates.find(u => Math.hypot(u.body.x - c.pose.x, u.body.z - c.pose.z) < 1e-3)!;
    const armory = unitAt(base.crates.find(c => c.table === AMMO_CRATE_TABLES[0])!), motor = unitAt(base.crates.find(c => c.table === AMMO_CRATE_TABLES[1])!);
    const rounds = new Map([armory, motor].map(u => [u.uid, stacksOf(u)]));
    expect(car.vehicle).toBe('truck');

    // 2. the truck driven to the loading point (keys only)
    getInTruck(h, car);
    const L0 = base.loading, lot = {x0: L0.x - 3, z0: L0.z - 3, x1: L0.x + 3, z1: L0.z + 3}, s0 = car.body!;
    const roads = clearOfFog(D), r0 = planRoute(roads, {x: s0.x, z: s0.z}, lot);
    expect(r0, 'a street route from the truck\'s parking to the loading point').not.toBeNull();
    const out = driveRoute(h, car, r0!, lot, {speed: 6.5, stuckS: 12});
    const truckDiag = () => `${JSON.stringify(out)}; at ${car.body!.x.toFixed(1)},${car.body!.z.toFixed(1)}; condition ${truckStateOf(car).condition}; toasts ${JSON.stringify((h as unknown as {toasts: string[]}).toasts.slice(-3))}`;
    expect([out.arrived, out.stuck], `to the loading point: ${truckDiag()}`).toEqual([true, false]);
    expect(truckStateOf(car).condition, 'the truck sound (kept to the clear streets)').toBe(1);
    press(h, car, 'KeyE');
    expect(car.driving).toBe(false);
    const T = car.body!;

    // 3. each crate grabbed on its square from behind its handle and walked out to the truck's tail, [E] secures it on a bed point
    const tail = carToWorld(T.x, T.z, T.yaw, 0, TRUCK_SPEC.length / 2 + 1.6);
    // (for the plan only: the truck's footprint as a chain of squares along its axis — the real collision is the controller's)
    const a = TRUCK_SPEC.width / 2 + 0.15, truckBoxes: PropPlacement[] = [];
    for (let lz = -TRUCK_SPEC.length / 2 + a * 0.7; lz <= TRUCK_SPEC.length / 2 - a * 0.7 + 1e-6; lz += 0.5) {
      const q = carToWorld(T.x, T.z, T.yaw, 0, lz);
      truckBoxes.push({kind: D.L.props[0].kind, x: q.x, z: q.z, y: T.y, rot: 0, area: 0, hx: a, hz: a, h: 2.5, blocksSight: false, variant: 0});
    }
    const planWorld = {levels: D.levels, props: new PropIndex(D.levels, [...D.L.props, ...truckBoxes])};
    const P = h.player, rolls: string[] = [];
    const rollOnto = (crate: LiveUnit, where: string): string => {
      const plan = dollyRoute(planWorld, dollyBody(DEF.radius, DEF.height, DEF.kg), {x: crate.body.x, y: crate.body.y, z: crate.body.z, level: crate.body.level}, tail, 0.5);
      expect(plan, `a dolly path from the ${where} to the truck's tail`).not.toBeNull();
      const path = plan!.path, back = fwd(crate.body.yaw);
      stand(h, crate.body.x + back.x * 1.2, crate.body.z + back.z * 1.2, crate.body.yaw + Math.PI, crate.body.y);
      frame(h, car);
      lookAtUnit(h, crate, 0, CART_LOOK.handle.y, CART_LOOK.handle.z);
      frame(h, car);
      holdE(h);
      expect(eq.grab?.unit, `the ${where} crate grabbed by its handle`).toBe(crate);
      const from = {x: crate.body.x, z: crate.body.z}, want = EQUIPMENT_TEXT.secure(crate.def.the, LABEL);
      let i = 0, best = 0, since = 0, frames = 0;
      try {
        for (; frames < 60 * 90 && prompt(w) !== want; frames++) {
          // the path point nearest the dolly (searched ahead of the last), the player turned toward a point 1.5 m further on
          const b = crate.body;
          for (let j = i, d0 = Infinity; j < Math.min(path.length, i + 40); j++) { const d = Math.hypot(path[j].x - b.x, path[j].z - b.z); if (d < d0) { d0 = d; i = j; } }
          const t = i >= path.length - 3 ? {x: T.x, z: T.z} : path[Math.min(path.length - 1, i + 6)];
          // (a player's turn: at most TURN rad/s; walking on only once facing about the way — turning on the spot swings the dolly round)
          let err = Math.atan2(-(t.x - P.x), -(t.z - P.z)) - P.yaw;
          while (err > Math.PI) err -= 2 * Math.PI;
          while (err < -Math.PI) err += 2 * Math.PI;
          P.yaw += Math.max(-TURN / 60, Math.min(TURN / 60, err));
          if (Math.abs(err) < 0.6) h.keys.held.add('KeyW'); else h.keys.held.delete('KeyW');
          frame(h, car);
          if (i > best) { best = i; since = 0; } else if (++since > 60 * 6) break;
          if (eq.grab?.unit !== crate) break;
        }
      } finally { h.keys.held.delete('KeyW'); }
      const diag = `frames ${frames}, path ${best}/${path.length} (${plan!.len.toFixed(1)} m), crate at ${crate.body.x.toFixed(2)},${crate.body.z.toFixed(2)}, player ${P.x.toFixed(2)},${P.z.toFixed(2)}, grab ${eq.grab?.unit.uid ?? null}, prompt ${prompt(w)}`;
      expect(eq.grab?.unit, `${where}: still grabbed: ${diag}`).toBe(crate);
      expect(prompt(w), `${where}: the truck's point in reach: ${diag}`).toBe(want);
      expect(Math.hypot(crate.body.x - from.x, crate.body.z - from.z), `rolled out of the ${where}`).toBeGreaterThan(8);
      press(h, car, 'KeyE');
      expect([crate.mode, eq.grab]).toEqual(['mount', null]);
      const point = crate.mount!;
      expect(point).toMatch(/^bed-/);
      expect(atPoint(w, crate, point)).toBe(0);
      rolls.push(`${crate.uid} from the ${where} ${plan!.len.toFixed(1)} m planned, ${(frames / 60).toFixed(1)} s walked, onto ${point}`);
      return point;
    };
    const points = new Map([[armory.uid, rollOnto(armory, 'armory vault')], [motor.uid, rollOnto(motor, 'motor-pool bay')]]);
    expect(new Set(points.values()).size, 'two bed points').toBe(2);
    for (const u of [armory, motor]) expect(atPoint(w, u, points.get(u.uid)!), `${u.uid} still on its point`).toBe(0);
    expect(recordUids(w)).toEqual(seeded);

    // 4. driven back to the checkpoint with them: each crate exactly at its point every frame
    let worst = 0, n = 0;
    getInTruck(h, car);
    const cp = D.S.checkpoint.rect, s1 = car.body!;
    const r1 = planRoute(roads, {x: s1.x, z: s1.z}, cp);
    expect(r1, 'a street route back to the checkpoint').not.toBeNull();
    const home = driveRoute(h, car, r1!, cp, {speed: 6.5, stuckS: 12, each: () => { n++; for (const u of [armory, motor]) worst = Math.max(worst, atPoint(w, u, points.get(u.uid)!)); }});
    expect([home.arrived, home.stuck], `back to the checkpoint: ${JSON.stringify(home)}`).toEqual([true, false]);
    expect(n).toBeGreaterThan(300);
    expect(worst, 'the crates never leave their points while the truck drives').toBe(0);
    press(h, car, 'KeyE');
    eq.flush();
    const rec = h.run.laneStore(SURFACE_CARGO_LANE, DISTRICT);
    expect(surfaceCargoProblem(rec)).toBeNull();
    expect(stationEquipmentProblem(h.run.laneStore(STATION_EQUIPMENT_LANE, DISTRICT))).toBeNull();
    expect(securedOf(rec).map(m => [m.point, m.unit.uid, stacksOf(m.unit)]).sort()).toEqual([armory, motor].map(u => [points.get(u.uid), u.uid, rounds.get(u.uid)]).sort());
    expect(recordUids(w), 'one unit, one place; nothing seeded again').toEqual(seeded);
    expect(w.cargo.counts).toMatchObject({seeded: 1, seededCrates: 3});
    console.info(`[ammo-crate-rollout] ${host} ${seed}: truck to the loading point ${out.driven.toFixed(0)} m / ${out.seconds.toFixed(0)} s; ${rolls.join('; ')}; home ${home.driven.toFixed(0)} m, ${n} frames, worst offset ${worst}`);
  }, 300_000);
});
