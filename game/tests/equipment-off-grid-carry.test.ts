// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): a GRABBED device carried where the world's grid has no floor — the
// Office / Mall walked connector tube (world/surface/connectorRuntime.ts is world/trainEquipment.ts's EquipmentCarrier). Each world's
// walkable grid ends at the tube's walk-in mouth line (the host doorway's inner plane, the tent mouth), so a wheeled crate pushed ahead of
// the player used to stop there and be let go as stuck. Pure Node:
//  - the equipment side on the flat room (helpers/trainEquipmentHost.ts) with a fake tube beyond its +z wall: without a carrier the
//    crate is stopped at the wall and let go (the rule as it was); with one it goes with the hands at a bounded speed inside the tube's
//    walls / shut flap, never stuck; a carry that ends off any floor is put on free floor round the player; a crossing's arrival while the
//    player is held waits in transit for the first played frame, then stands at the hands (or keeps waiting while that is into the player);
//  - the connector side: when the tube carries the device (the mouth / the tube, the opening's width, the floor's height, a held player),
//    its clamp (side walls, the doorway's width, shut flaps), the held player stopped behind a device pinned at a shut flap, and the
//    carrier attached once (never over another).
import {describe, expect, it} from 'vitest';
import {flatRoom, syncCamera} from './helpers/fuelCartsHost';
import {equipRoom, stand, stationRec} from './helpers/trainEquipmentHost';
import {STATION_EQUIPMENT_LANE, stationEquipmentOf} from '../src/craft/equipment';
import {AMMO_CRATE_KIND} from '../src/items/militaryBaseIds';
import {EQUIP, type EquipmentCarrier, type LiveUnit, type TrainEquipmentSystem} from '../src/world/trainEquipment';
import {connectorToWorld, worldToConnector} from '../src/gen/surface/connectorShape';
import {footprintFloor} from '../src/world/fuelCartPhysics';
import {CONNECTOR_WALK, SurfaceConnectorRuntime, flapPlane} from '../src/world/surface/connectorRuntime';
import type {SurfaceConnector} from '../src/gen/surface/surfaceTypes';

const DT = 1 / 60;
// the fake tube: along +z from the room's +z wall (the room's floor ends at z = 6.5), its axis x = 3, 2 m wide, a shut flap at z = 10
const MOUTH = 6.5, AX = 3, HALF = 1, FLAP = 10;
const FLOOR = {y: 0, level: 0};

class FakeTube implements EquipmentCarrier {
  holding = false;
  flapOpen = false;
  off = false;
  constructor(private readonly eq: TrainEquipmentSystem) {}
  carrying(): {y: number; level: number} | null {
    if (this.off) return null;
    if (this.holding) return FLOOR;
    const d = this.eq.grabbedDevice();
    return d && d.z > MOUTH - d.r - 0.2 && Math.abs(d.x - AX) < HALF ? FLOOR : null;
  }
  carryClamp(_px: number, pz: number, x: number, z: number, r: number): [number, number] {
    if (z > MOUTH - r) x = Math.max(AX - (HALF - r), Math.min(AX + (HALF - r), x));
    if (!this.flapOpen && pz < FLAP && z > FLAP - r) z = FLAP - r;
    return [x, z];
  }
}

/** The flat room with one ammo crate 1 m in front of the player (facing +z, toward the tube), grabbed. */
function room(carrier: boolean) {
  const {h, eq} = equipRoom(flatRoom(99), null, {here: [stationRec(AMMO_CRATE_KIND, 1, AX, 0, 5.0, Math.PI)]});
  const tube = new FakeTube(eq);
  if (carrier) eq.carrier = tube;
  const u = eq.unit('eq-1')!;
  stand(h, AX, 4.0, Math.PI);
  (eq as unknown as {startGrab(u: LiveUnit): void}).startGrab(u);
  const P = h.player;
  /** One frame of the frame hooks with the player moved by the test (the tube holds the player in the game: no Player.update here). */
  const step = (dz = 0, dt = DT) => {
    P.z += dz; P.vx = 0; P.vz = dz / dt;
    syncCamera(h);
    for (const f of h.frameHooks) f(dt);
  };
  return {h, eq, tube, u, P, step};
}

describe('a grabbed device carried off the grid (EquipmentCarrier)', () => {
  it('without a carrier the crate is stopped at the end of the grid and the player behind it (the rule as it was: never into the tube)', () => {
    const {eq, u, P, step} = room(false);
    for (let i = 0; i < 180; i++) step(1.5 * DT);
    expect(u.body.z, 'stopped short of the mouth').toBeCloseTo(MOUTH - u.def.radius, 6);
    expect(P.z, 'the player stopped behind it (it never reaches the tube\'s take zone)').toBeLessThan(u.body.z - u.def.radius - P.radius + 0.05);
    expect(eq.grab?.unit, 'still grabbed, going nowhere').toBe(u);
    expect(eq.counts.carriedOff).toBe(0);
  });

  it('without a carrier, hands pulled far past the stopped crate: let go as stuck (the rule as it was)', () => {
    const {h, eq, u, P, step} = room(false);
    for (let i = 0; i < 90; i++) step(1.5 * DT);
    P.z = u.body.z + 1.0; // (the player put beyond it, the hands 2 m beyond it: lag over CART.grab.breakDist)
    for (let i = 0; i < 40 && eq.grab; i++) step(0);
    expect(eq.grab, 'let go').toBeNull();
    expect(h.toasts.some(t => /stuck/.test(t))).toBe(true);
  });

  it('with a carrier it goes with the hands into the tube: on its floor, inside its walls, never stuck; a shut flap stops it', () => {
    const {h, eq, tube, u, P, step} = room(true);
    let worst = 0;
    for (let i = 0; i < 160; i++) { // (to z 8.0 at 1.5 m/s)
      step(1.5 * DT);
      expect(eq.grab?.unit, `still grabbed at frame ${i}`).toBe(u);
      if (P.z > MOUTH) worst = Math.max(worst, Math.abs(u.body.z - (P.z + EQUIP.hold)));
    }
    expect(eq.counts.carriedOff, 'carried by the tube').toBeGreaterThan(60);
    expect(u.body.z, 'in the tube, 1 m in front of the player').toBeCloseTo(P.z + EQUIP.hold, 1);
    expect(worst, 'it kept up with the hands').toBeLessThan(0.2);
    expect(u.body.y).toBe(0);
    expect(Math.abs(u.body.x - AX)).toBeLessThanOrEqual(HALF - u.def.radius + 1e-9);
    expect(h.toasts.some(t => /stuck/.test(t))).toBe(false);
    // the player turns toward a side wall: the crate stays inside the tube's walls
    P.yaw = Math.PI / 2; // (forward -x)
    for (let i = 0; i < 30; i++) step(0);
    expect(u.body.x, 'against the wall, inside it').toBeCloseTo(AX - (HALF - u.def.radius), 6);
    P.yaw = Math.PI;
    for (let i = 0; i < 40; i++) step(1.5 * DT); // (to z 9.0: the hands at 10.0, past the shut flap)
    expect(u.body.z, 'held at the shut flap, on its side').toBeCloseTo(FLAP - u.def.radius, 6);
    tube.flapOpen = true;
    for (let i = 0; i < 20; i++) step(0);
    expect(u.body.z, 'through once it is open').toBeCloseTo(P.z + EQUIP.hold, 2);
    expect(eq.grab?.unit).toBe(u);
  });

  it('follows at most EQUIP.carrySpeed (a jump of the hands is not a teleport)', () => {
    const {u, P, step} = room(true);
    for (let i = 0; i < 120; i++) step(1.5 * DT);
    const z0 = u.body.z;
    P.z += 1.5;
    step(0);
    expect(u.body.z - z0).toBeCloseTo(EQUIP.carrySpeed * DT, 6);
  });

  it('a carry that ends with the device off any floor (still grabbed) puts it on free floor round the player', () => {
    const {h, eq, tube, u, P, step} = room(true);
    for (let i = 0; i < 120; i++) step(1.5 * DT); // (the crate in the tube)
    expect(u.body.z).toBeGreaterThan(MOUTH);
    P.z = 5.2; // (the player back on the room's floor, the crate left in the tube's frame — then the tube stops carrying it)
    tube.off = true;
    step(0);
    expect(eq.counts.carrySettled).toBe(1);
    expect(eq.grab?.unit, 'still grabbed').toBe(u);
    expect(u.body.z, 'on the room floor').toBeLessThan(MOUTH);
    expect(footprintFloor(h.levels!, u.body.x, u.body.z, u.body.y, u.def.radius), 'its footprint on floor').not.toBeNull();
    expect(Math.hypot(u.body.x - P.x, u.body.z - P.z)).toBeGreaterThan(u.def.radius + P.radius);
  });

  it('arriving across a crossing while the player is held: in transit until the first played frame, then at the hands (room first)', () => {
    const {h, eq, tube, u, P, step} = room(true);
    for (let i = 0; i < 120; i++) step(1.5 * DT);
    tube.holding = true;
    const here = h.run.current, rounds = JSON.stringify(u.store?.toJSON());
    eq.crossDepart(here, here);
    expect(eq.inTransit?.uid).toBe('eq-1');
    expect(eq.unit('eq-1')).toBeNull();
    eq.crossArrive(here); // (the participants' arrival, the player still held in the sealed tube)
    expect(eq.inTransit?.uid, 'waits in transit').toBe('eq-1');
    // the player right at the shut flap: the hands are into the player — it keeps waiting
    P.z = FLAP - 0.3;
    step(0);
    expect(eq.inTransit?.uid, 'no room at the hands yet').toBe('eq-1');
    tube.flapOpen = true;
    step(0);
    expect(eq.inTransit).toBeNull();
    const a = eq.unit('eq-1')!;
    expect(a.mode).toBe('world');
    expect(eq.grab?.unit, 'grabbed again').toBe(a);
    expect(a.body.z).toBeCloseTo(P.z + EQUIP.hold, 1);
    expect(a.body.y).toBe(0);
    expect(a.unseated).toBe(0);
    expect(JSON.stringify(a.store?.toJSON()), 'the same rounds').toBe(rounds);
    expect(stationEquipmentOf(h.run.laneStore(STATION_EQUIPMENT_LANE)).map(r => r.uid), 'one unit in the lane').toEqual(['eq-1']);
    expect(eq.counts.arrived).toBe(1);
  });

  it('a crossing between two sections never lands back in the section it left while that world is still live (the tube keeps playing)', () => {
    const {h, eq, tube, step} = room(true);
    for (let i = 0; i < 120; i++) step(1.5 * DT);
    tube.holding = true; // (the player held in the tube: the walk is played while the destination is prepared)
    const here = h.run.current, there = {...here, section: 'surface'};
    eq.crossDepart(here, there);
    expect(eq.inTransit?.uid).toBe('eq-1');
    tube.flapOpen = true;
    for (let i = 0; i < 30; i++) step(0);
    expect(eq.inTransit?.uid, 'still in transit: the old world is not its destination').toBe('eq-1');
    expect(eq.unit('eq-1'), 'not spawned back where it departed').toBeNull();
    expect(stationEquipmentOf(h.run.laneStore(STATION_EQUIPMENT_LANE)).map(r => r.uid), 'the departed lane stays without it').toEqual([]);
    expect(eq.counts.arrived).toBe(0);
    // an aborted crossing puts it back exactly where it stood (the old world still live), grabbed again
    eq.crossAbort(here);
    expect(eq.inTransit).toBeNull();
    expect(eq.unit('eq-1')?.mode).toBe('world');
    expect(eq.grab?.unit.uid).toBe('eq-1');
    expect(stationEquipmentOf(h.run.laneStore(STATION_EQUIPMENT_LANE)).map(r => r.uid)).toEqual(['eq-1']);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// The connector side

const HOST: SurfaceConnector = {host: 'office', end: 'host', x: 20, z: 30, y: 5.79, level: 1, yaw: 0.4, len: 4.5, door: {depth: 0.5, width: 1, height: 2.1, collar: 1}, area: 0};
const TENT: SurfaceConnector = {...HOST, end: 'tent', y: 0.15, level: 0};
const R = 0.36;

function connector(rec: SurfaceConnector) {
  let dev: {s: number; t: number; y: number} | null = null;
  const eq = {
    carrier: null as EquipmentCarrier | null,
    grabbedDevice: () => {
      if (!dev) return null;
      const [x, z] = connectorToWorld(rec, dev.s, dev.t);
      return {x, y: dev.y, z, r: R};
    },
  };
  const rt = new SurfaceConnectorRuntime({trainEquipment: eq} as never);
  rt.site = {rec, view: {} as never, model: {} as never, inWorld: true} as never;
  (rt as unknown as {attachCarrier(): void}).attachCarrier();
  const at = (s: number, t: number, y = rec.y) => { dev = {s, t, y}; };
  const clamp = (s0: number, t0: number, s: number, t: number): [number, number] => {
    const [px, pz] = connectorToWorld(rec, s0, t0), [x, z] = connectorToWorld(rec, s, t), [cx, cz] = rt.carryClamp(px, pz, x, z, R);
    return worldToConnector(rec, cx, cz);
  };
  return {rt, eq, at, clamp, none: () => { dev = null; }};
}

describe('the connector tube as the carrier', () => {
  it('attaches itself once and never over another carrier', () => {
    const {rt, eq} = connector(HOST);
    expect(eq.carrier).toBe(rt);
    const other = new SurfaceConnectorRuntime({trainEquipment: eq} as never);
    (other as unknown as {attachCarrier(): void}).attachCarrier();
    expect(eq.carrier).toBe(rt);
  });

  it('carries the device in the host doorway / the tube (the opening\'s width, its floor height) or with the player held', () => {
    const {rt, at, none} = connector(HOST);
    const mouth = -HOST.door.depth - R - CONNECTOR_WALK.carryMouth;
    at(-2, 0); expect(rt.carrying(), 'on the lobby floor').toBeNull();
    at(mouth + 0.05, 0); expect(rt.carrying()).toEqual({y: HOST.y, level: HOST.level});
    at(mouth - 0.05, 0); expect(rt.carrying(), 'short of the mouth').toBeNull();
    at(mouth + 0.05, 0.6); expect(rt.carrying(), 'beside the doorway').toBeNull();
    at(2, 0.9); expect(rt.carrying(), 'in the tube').toEqual({y: HOST.y, level: HOST.level});
    at(2, 0, 0.2); expect(rt.carrying(), 'another storey').toBeNull();
    none(); expect(rt.carrying()).toBeNull();
    rt.holding = true; expect(rt.carrying(), 'the player held').toEqual({y: HOST.y, level: HOST.level});
  });

  it('carries the device at the tent mouth (the district\'s walk-in side)', () => {
    const {rt, at} = connector(TENT);
    const mouth = TENT.len + R + CONNECTOR_WALK.carryMouth;
    at(mouth - 0.05, 0); expect(rt.carrying()).toEqual({y: TENT.y, level: TENT.level});
    at(mouth + 0.05, 0); expect(rt.carrying(), 'on the tent floor').toBeNull();
    at(mouth - 0.05, 1.2); expect(rt.carrying(), 'beside the mouth').toBeNull();
  });

  it('clamps a carried centre inside the doorway / the tube and on its side of a shut flap', () => {
    const {rt, clamp} = connector(HOST);
    const [s1, t1] = clamp(-1, 0, -0.3, 0.4);
    expect(s1).toBeCloseTo(-0.3, 9);
    expect(t1, 'the doorway\'s width').toBeCloseTo(HOST.door.width / 2 - R, 9);
    expect(clamp(-0.5, 0, 0.2, 0)[0], 'the shut host flap').toBeCloseTo(flapPlane(HOST, 0) - R, 9);
    expect(clamp(3.5, 0, 4.3, 0)[0], 'the shut far flap').toBeCloseTo(flapPlane(HOST, 1) - R, 9);
    expect(clamp(2, 0, 2.1, 1.5)[1], 'the tube\'s side wall').toBeCloseTo(1 - R, 9);
    rt.flap = [1, 0];
    expect(clamp(-0.5, 0, 0.2, 0)[0], 'the rolled-up flap lets it through').toBeCloseTo(0.2, 9);
    const [s2, t2] = clamp(-2, 0.9, -2.5, 0.9);
    expect([s2, t2], 'beyond the mouth: as asked').toEqual([expect.closeTo(-2.5, 9), expect.closeTo(0.9, 9)]);
  });

  it('stops the held player behind a device pinned at a shut flap (never into it), not for one behind them', () => {
    const {rt, at} = connector(HOST);
    rt.holding = true;
    const p = flapPlane(HOST, 1), L = (rt as unknown as {local: {s: number; t: number; vs: number}}).local;
    const clampFlaps = (s0: number, s: number) => { L.s = s; L.vs = 1; (rt as unknown as {clampFlaps(r: SurfaceConnector, s0: number): void}).clampFlaps(HOST, s0); return L.s; };
    at(p - R, 0); // (pinned at the far flap)
    expect(clampFlaps(3.0, 3.4), 'held where they stand').toBeCloseTo(3.0, 9);
    expect(L.vs).toBe(0);
    at(2.0, 0); // (behind the player)
    expect(clampFlaps(3.0, 3.4)).toBeCloseTo(3.4, 9);
    at(p + 0.2, 0); // (beyond the flap: not theirs to stop at)
    expect(clampFlaps(3.0, 3.4)).toBeCloseTo(3.4, 9);
    at(p - R, 0, 0.2); // (another storey)
    expect(clampFlaps(3.0, 3.4)).toBeCloseTo(3.4, 9);
  });
});
