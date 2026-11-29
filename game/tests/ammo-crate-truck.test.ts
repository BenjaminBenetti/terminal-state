// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): A WHEELED AMMO CRATE ON THE REAL TRUCK — the real vehicle controller,
// truck, district cargo and train equipment in Game's order on a GENERATED district (helpers/surfaceTruckCargo.ts; no fake truck):
//  - the crate is seeded once into the district with its rounds (world/surface/cargoSeed.ts seedBaseCrates) beside the depot's one unit;
//  - grabbed from behind its handle and rolled up to the parked truck's tail (W held: the dolly ahead of the player), [E] secures it on a
//    bed point (the prompt names the truck); the crate is an ordinary dolly unit, so the truck's points take it like a device;
//  - the truck is driven (keys only) from its checkpoint pose to the depot's loading lot and back along real streets: the crate exactly at
//    its point's pose EVERY frame, one view, no physics;
//  - to the station and back (teardown / rebuild): the truck where it was left, the crate on the same point — the same uid, the same rounds,
//    one unit, one place, never re-seeded; the district's record validates;
//  - [E] at it takes it off at the checkpoint (grabbed again, on free floor), [E] lets go: the district's again, its rounds intact.
// Test shortcut (said plainly): this leg runs on a version-2 district (helpers/surfaceTruckDistrict.ts district(): no base), so the crate
// is given to the district as `SurfaceInfo.base.crates` (one armory crate standing behind the truck's generated parking pose) before the
// first entry — the seeding, the grab, the truck and the crossings are the systems' own. lane GEN's REAL base crates (version 3) are
// rolled out of the vault / the bay and loaded at the base's loading point in tests/ammo-crate-rollout.test.ts.
import {describe, expect, it} from 'vitest';
import {installCanvasShim} from './helpers/canvas2d';
import {EQUIPMENT_TEXT, type LiveUnit} from '../src/world/trainEquipment';
import {CARGO_TEXT} from '../src/world/surface/cargo';
import {SURFACE_CARGO_LANE, securedOf, surfaceCargoProblem} from '../src/world/surface/cargoStore';
import {STATION_EQUIPMENT_LANE, stationEquipmentProblem, type EquipmentJSON} from '../src/craft/equipment';
import {AMMO_CRATE_KIND} from '../src/items/militaryBaseIds';
import {Inventory} from '../src/items/inventory';
import {PlayerTrainRecord} from '../src/run/playerTrain';
import {carToWorld} from '../src/world/skywaysCarSpec';
import {TRUCK_SPEC} from '../src/world/surface/truckSpec';
import {CART_LOOK} from '../src/world/fuelCartModel';
import {seedBaseCrates} from '../src/world/surface/cargoSeed';
import type {SurfaceBase, SurfaceBaseCrate} from '../src/gen/surface/surfaceTypes';
import {frame, press, run} from './helpers/skywaysCarHost';
import {holdE, lookAtUnit, stand} from './helpers/trainEquipmentHost';
import {DISTRICT, STATION} from './helpers/surfaceCargoHost';
import {getInTruck} from './helpers/surfaceTruckHost';
import {district, driveRoute, loadingLot, planRoute, type District} from './helpers/surfaceTruckDistrict';
import {enterDistrict, enterStation, leave, truckCargoWorld, type TruckCargoWorld} from './helpers/surfaceTruckCargo';

installCanvasShim(false);

const LABEL = CARGO_TEXT.label;
const stacksOf = (u: {slots?: EquipmentJSON['slots'] | LiveUnit['slots']}) => (u.slots ?? []).map(s => s && [s.uid, s.itemId, s.count]);
const prompt = (w: TruckCargoWorld) => w.h.promptProviders.map(f => f()).find(Boolean) ?? null;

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

/** The unit exactly at the truck's point `id` now (its body and its one view). */
function atPoint(w: TruckCargoWorld, u: LiveUnit, id: string): number {
  const p = w.car.truckAttachPoints().find(q => q.id === id)!;
  const g = u.view.group;
  return Math.max(Math.abs(u.body.x - p.x), Math.abs(u.body.y - p.y), Math.abs(u.body.z - p.z), Math.abs(u.body.yaw - p.yaw),
    Math.abs(g.position.x - p.x), Math.abs(g.position.y - p.y), Math.abs(g.position.z - p.z));
}

/**
 * One armory crate behind the truck's generated parking pose (2.1 m behind its tail, its handle away from the truck), and where the
 * player stands to grab it (1.2 m behind the handle, facing the truck) — both on clear floor of the district's grid.
 */
function crateBehindTruck(D: District): {crate: SurfaceBaseCrate; stand: {x: number; z: number; yaw: number}} {
  const T = D.S.truck, g = D.L.grid, yaw = T.yaw - Math.PI;
  for (const lx of [-0.5, 0.5, 0, -1, 1]) {
    const c = carToWorld(T.x, T.z, T.yaw, lx, TRUCK_SPEC.length / 2 + 2.1), p = {x: c.x - Math.sin(yaw) * 1.2, z: c.z - Math.cos(yaw) * 1.2};
    if (!g.circleClear(c.x, c.z, 0.5) || !g.circleClear(p.x, p.z, 0.4)) continue;
    if (Math.abs(g.floorAt(c.x, c.z) - g.floorAt(p.x, p.z)) > 0.05) continue;
    return {crate: {pose: {x: c.x, z: c.z, yaw, level: T.level ?? 0, y: g.floorAt(c.x, c.z)}, table: 'base-armory-crate'}, stand: {x: p.x, z: p.z, yaw: T.yaw}};
  }
  throw new Error('no clear floor behind the truck');
}

describe('a wheeled ammo crate on the real truck (generated district)', () => {
  it('grabbed, rolled to the tail, secured on a bed point; rides rigidly to the lot and back; survives re-entry; taken off at the checkpoint', () => {
    const D = district(3, 'subway');
    const spot = crateBehindTruck(D);
    D.S.base = {crates: [spot.crate]} as unknown as SurfaceBase; // (the test shortcut: GEN's base record, its crates only)
    const w = truckCargoWorld(D), {h, eq, car} = w;
    // seeded once with the depot's one unit: the crate's uid after it, its rounds the crate's own stream
    expect(w.cargo.counts).toMatchObject({seeded: 1, seededUnits: 2, seededCrates: 1});
    const crate = eq.all().map(u => eq.unit(u.uid)!).find(u => u.kind === AMMO_CRATE_KIND)!;
    expect(crate, 'the crate stands in the district').toBeTruthy();
    expect(eq.all().find(u => u.uid === crate.uid)).toMatchObject({uid: 'eq-2', mode: 'world', owner: 'station'});
    const uid = crate.uid, stacks = stacksOf(crate);
    const want = seedBaseCrates([spot.crate], {seed: D.S.seed, nextUid: () => new PlayerTrainRecord().equipment.nextUid(), makeStack: (id, n) => new Inventory().makeStack(id, n)}, 1)[0];
    expect(stacks.map(s => s && [s[1], s[2]])).toEqual(want.slots!.map(s => s && [s.itemId, s.count]));
    expect(stacks.filter(Boolean).length, 'it holds rounds').toBeGreaterThan(0);
    const seeded = eq.all().map(u => u.uid).sort();
    expect(car.vehicle).toBe('truck');

    // 1. grabbed from behind its handle; rolled ahead (W held) up to the truck's tail until [E] would secure it
    stand(h, spot.stand.x, spot.stand.z, spot.stand.yaw, crate.body.y);
    frame(h, car);
    lookAtUnit(h, crate, 0, CART_LOOK.handle.y, CART_LOOK.handle.z);
    frame(h, car);
    holdE(h);
    expect(eq.grab?.unit, 'the crate grabbed').toBe(crate);
    const b0 = {x: crate.body.x, z: crate.body.z};
    h.keys.held.add('KeyW');
    let walked = 0;
    for (; walked < 240 && prompt(w) !== EQUIPMENT_TEXT.secure(crate.def.the, LABEL); walked++) frame(h, car);
    h.keys.held.delete('KeyW');
    run(h, car, 0.3);
    const rolled = Math.hypot(crate.body.x - b0.x, crate.body.z - b0.z);
    expect(rolled, 'the crate rolled on its dolly').toBeGreaterThan(0.2);
    expect(eq.grab?.unit).toBe(crate);
    expect(prompt(w), `the truck's point in reach (rolled ${rolled.toFixed(2)} m in ${walked} frames)`).toBe(EQUIPMENT_TEXT.secure(crate.def.the, LABEL));
    press(h, car, 'KeyE');
    expect([crate.mode, eq.grab]).toEqual(['mount', null]);
    const point = crate.mount!;
    expect(point).toMatch(/^bed-/);
    expect(h.toasts).toContain(EQUIPMENT_TEXT.secured(crate.def.name, LABEL));
    expect(atPoint(w, crate, point)).toBe(0);
    expect(eq.mountRecords().map(m => [m.point, m.unit.uid])).toEqual([[point, uid]]);
    expect(recordUids(w)).toEqual(seeded);

    // 2. to the depot's loading lot and back to the checkpoint (keys only): the crate at its point's pose every frame
    let frames = 0, worst = 0;
    const each = () => { frames++; worst = Math.max(worst, atPoint(w, crate, point)); };
    getInTruck(h, car);
    const lot = loadingLot(D), s0 = car.body!;
    const out = driveRoute(h, car, planRoute(D, {x: s0.x, z: s0.z}, lot)!, lot, {speed: 6.5, each});
    expect([out.arrived, out.stuck], `to the lot: ${JSON.stringify(out)}`).toEqual([true, false]);
    const cp = D.S.checkpoint.rect, s1 = car.body!;
    const back = driveRoute(h, car, planRoute(D, {x: s1.x, z: s1.z}, cp)!, cp, {speed: 6.5, stuckS: 12, each});
    expect([back.arrived, back.stuck], `back to the checkpoint: ${JSON.stringify(back)}`).toEqual([true, false]);
    expect(frames).toBeGreaterThan(600);
    expect(worst, 'the crate never leaves its point while the truck drives and turns').toBe(0);
    expect([crate.mode, crate.mount, crate.body.vx, crate.body.vz, crate.awake]).toEqual(['mount', point, 0, 0, false]);
    expect(eq.group.children.filter(c => c.name === `train-equipment:${uid}`).length).toBe(1);
    press(h, car, 'KeyE');
    expect(car.driving).toBe(false);
    const parked = {x: car.body!.x, z: car.body!.z, yaw: car.body!.yaw};
    // the district's record as a save writes it: the crate secured with its rounds, valid
    eq.flush();
    const rec = h.run.laneStore(SURFACE_CARGO_LANE, DISTRICT);
    expect(surfaceCargoProblem(rec)).toBeNull();
    expect(securedOf(rec).map(m => [m.point, m.unit.uid, JSON.stringify(stacksOf(m.unit))])).toEqual([[point, uid, JSON.stringify(stacks)]]);

    // 3. to the station and back: the truck where it was left, the crate on the same point, the same uid and rounds; never re-seeded
    leave(w);
    enterStation(w);
    frame(h, car);
    expect(eq.all()).toEqual([]);
    expect(recordUids(w)).toEqual(seeded);
    leave(w);
    enterDistrict(w);
    frame(h, car);
    expect(w.cargo.counts, 'never re-seeded').toMatchObject({seeded: 1, seededCrates: 1});
    const B = car.body!;
    const dYaw = Math.abs(Math.atan2(Math.sin(B.yaw - parked.yaw), Math.cos(B.yaw - parked.yaw)));
    expect(Math.max(Math.abs(B.x - parked.x), Math.abs(B.z - parked.z), dYaw)).toBeLessThan(1e-3);
    const c2 = eq.unit(uid)!;
    expect([c2.mode, c2.mount]).toEqual(['mount', point]);
    expect(atPoint(w, c2, point)).toBe(0);
    expect(stacksOf(c2)).toEqual(stacks);
    expect(recordUids(w)).toEqual(seeded);
    expect(h.playerTrain.equipment.seq).toBe(2);

    // 4. taken off at the checkpoint: [E] at it — grabbed on free floor; [E] lets go: the district's again, its rounds intact
    const tail = carToWorld(B.x, B.z, B.yaw, -0.5, TRUCK_SPEC.length / 2 + 0.6);
    stand(h, tail.x, tail.z, B.yaw);
    frame(h, car);
    lookAtUnit(h, c2, 0, 0.5, 0);
    frame(h, car);
    expect(eq.prompt).toBe(EQUIPMENT_TEXT.takeOff(c2.def.the, LABEL));
    press(h, car, 'KeyE');
    expect([c2.mode, c2.mount, eq.grab?.unit === c2]).toEqual(['world', null, true]);
    expect(eq.mountRecords()).toEqual([]);
    run(h, car, 0.3);
    eq.letGo('test');
    run(h, car, 0.5);
    expect([c2.mode, eq.grab]).toEqual(['world', null]);
    expect(Math.abs(c2.body.y - D.L.grid.floorAt(c2.body.x, c2.body.z)), 'on the floor').toBeLessThan(0.05);
    expect(recordUids(w)).toEqual(seeded);
    const lane = h.run.laneStore<{v: 1; here: EquipmentJSON[]}>(STATION_EQUIPMENT_LANE, DISTRICT)!;
    expect(stationEquipmentProblem(lane)).toBeNull();
    expect(stacksOf(lane.here.find(r => r.uid === uid)!)).toEqual(stacks);
    expect(securedOf(h.run.laneStore(SURFACE_CARGO_LANE, DISTRICT))).toEqual([]);
    process.stdout.write(`ammo-crate-truck: ${uid} rolled ${rolled.toFixed(2)} m, secured on ${point}; drove ${(out.driven + back.driven).toFixed(0)} m in ${frames} frames `
      + `(worst offset ${worst}); ${stacks.filter(Boolean).length} stacks kept\n`);
  }, 300_000);
});
