// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): A WHEELED AMMO CRATE BROUGHT HOME — the journey on the REAL Game in
// Node (helpers/headlessGame.ts on the validating no-op device; every lane installed), one host per test file:
//  1. a new campaign at a host station whose Surface Run rolls (version 2): up to the district (Subway: the cargo-lift ride; Office / Mall:
//     the walked connector tube, W held). Lane CRATE seeds the base's crates ONCE with the depot (world/surface/cargo.ts): the train's
//     counter + exactly the units seeded, each crate an 'ammo-crate' unit with its rolled rounds;
//  2. one stack of rounds taken out of a crate through the REAL store view (the QA hooks chestTap / chestQuick: the view's own click);
//  3. (Subway) the crossing refused with the crate grabbed (the station's equipment lane full: the crate's own crossing rule) — the crate
//     stays grabbed in the district, one unit, nothing departed;
//  4. the crate GRABBED and taken down (the ride / the tube): it arrives in front of the player, grabbed again, the same uid and rounds; in
//     the station it is wheeled through an open platform-side door into the parked car: the train's (aboard);
//  5. save in the train -> Main menu -> Continue: the crate aboard, the same uid and rounds; (Subway) up again: the depot / crates never
//     re-seeded, the other crates as they were, the brought-home crate not there; dying there -> Retry: back in the train at the station
//     as it was entered — no crate aboard, the district never visited (its first build will seed the same crates again).
// Test shortcuts (said plainly): lane GEN's Military Base is not on this branch, so the district's crates are given at the cargo's build
// seam (SurfaceInfo.base.crates: three crates on clear compound floor near the portal); standing the player / the grabbed crate at the
// portal's box and on the platform outside the car door is a QA placement, as tests/helpers/surfaceRunJourney.ts does; the walk, the
// ride, the tube, the crossings, the store view, the saves are the game's own.
import {expect, vi} from 'vitest';
import {installHeadless} from './headlessGame';
import {generateNetwork} from '../../src/campaign/network';
import {SURFACE_VERSION, surfacePresent, type SurfaceHost} from '../../src/gen/surface/surfaceRun';
import {connectorToWorld, worldToConnector} from '../../src/gen/surface/connectorShape';
import type {SurfaceBase, SurfaceBaseCrate} from '../../src/gen/surface/surfaceTypes';
import type {StationLayout} from '../../src/gen/stationTypes';
import type {Grid} from '../../src/gen/grid';
import type {SectionKey} from '../../src/levels/types';
import {EQUIPMENT_LIMITS, STATION_EQUIPMENT_LANE, stationEquipmentOf} from '../../src/craft/equipment';
import {AMMO_CRATE_KIND} from '../../src/items/militaryBaseIds';
import {trainToWorld} from '../../src/gen/playerTrain';
import {validateSaveFile} from '../../src/save/validate';

function pickNetwork(host: SurfaceHost): {seed: number; station: string} {
  for (let seed = 1; seed < 500; seed++) {
    const n = generateNetwork(seed).nodes.find(x => x.archetype === host);
    if (n && surfacePresent(host, n.levelSeed, SURFACE_VERSION)) return {seed, station: n.id};
  }
  throw new Error(`no network with a Surface Run ${host} station`);
}

interface Body { x: number; y: number; z: number; yaw: number; vx: number; vz: number; level: number }
type Stack = {uid: number; itemId: string; count: number} | null;
interface Unit { uid: string; kind: string; mode: string; def: {move: string; radius: number}; body: Body; slots: Stack[] | null }
interface Equip {
  units(): readonly Unit[]; unit(uid: string): Unit | null; grab: {unit: Unit} | null; inParkedCar(uid: string): boolean;
  startGrab(u: Unit, flip?: boolean): void; letGo(why: string): void; inTransit: unknown; counts: Record<string, number>;
}
interface Priv {
  interact(): void;
  trainRuntime: {train: {placement: Parameters<typeof trainToWorld>[0]; doors: {col: {door: {x: number; side: number}}}[]} | null; spec: {floorY: number; interior: {halfWidth: number}}; playerInside(): boolean};
  trainEquipment: Equip;
  transitGap: boolean;
}
interface CargoCounts { seeded: number; seededUnits: number; seededCrates: number }

export interface CrateJourneyReport { marks: string[] }

const stacksOf = (u: {slots?: Stack[] | null}) => JSON.stringify((u.slots ?? []).map(s => s && [s.uid, s.itemId, s.count]));

/** Three crates on clear compound floor 3-8 m from the portal (two armory, one motor pool), 1.6 m apart at least. */
function cratesNearPortal(L: StationLayout): SurfaceBaseCrate[] {
  const S = L.surface!, P = S.portal.pose, g = L.grid, out: SurfaceBaseCrate[] = [];
  for (let r = 3; r <= 8 && out.length < 3; r += 0.5) for (let k = 0; k < 24 && out.length < 3; k++) {
    const a = (k / 24) * Math.PI * 2, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
    const [cx, cy] = g.cellOf(x, z);
    if (!g.inBounds(cx, cy) || !g.walkable(cx, cy) || !g.circleClear(x, z, 0.6) || Math.abs(g.floorAt(x, z) - P.y) > 0.3) continue;
    if (out.some(c => Math.hypot(c.pose.x - x, c.pose.z - z) < 1.6)) continue;
    out.push({pose: {x, z, yaw: a, level: P.level ?? 0, y: g.floorAt(x, z)}, table: out.length < 2 ? 'base-armory-crate' : 'base-motorpool-crate'});
  }
  return out;
}

/** The journey for one host (the test body of its file). */
export async function crateJourney(host: SurfaceHost): Promise<CrateJourneyReport> {
  const T0 = performance.now(), marks: string[] = [];
  const mark = (s: string) => marks.push(`${s} ${((performance.now() - T0) / 1000).toFixed(1)} s`);
  for (const k of ['log', 'info', 'debug', 'warn'] as const) vi.spyOn(console, k).mockImplementation(() => {});
  const errors: string[] = [];
  vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { errors.push(a.map(String).join(' ').slice(0, 400)); });
  const lift = host === 'subway';
  const pick = pickNetwork(host);
  const hostKey: SectionKey = {level: host, section: 'main', station: pick.station};
  const surfKey: SectionKey = {level: host, section: 'surface', station: pick.station};
  const h = installHeadless();
  if (!process.env.SURFACE_LIFT_FULL) (globalThis as unknown as {location: {search: string}}).location.search = '?fog=off&warmup=view';
  try {
    const {Game} = await import('../../src/game');
    const {installQaHooks} = await import('../../src/qa');
    const {surfaceAccessOf} = await import('../../src/world/surface/accessRuntime');
    const {surfaceConnectorOf} = await import('../../src/world/surface/connectorRuntime');
    const {SurfaceCargo} = await import('../../src/world/surface/cargo');
    // (the test shortcut) the district's base crates at the cargo's build seam — before its seeding reads them
    let given: SurfaceBaseCrate[] = [];
    const proto = SurfaceCargo.prototype as unknown as {onBuild(l: StationLayout): void};
    const onBuild0 = proto.onBuild;
    vi.spyOn(proto, 'onBuild').mockImplementation(function (this: unknown, l: StationLayout) {
      if (l.surface && !l.surface.base) { given = cratesNearPortal(l); l.surface.base = {crates: given} as unknown as SurfaceBase; }
      return onBuild0.call(this, l);
    });
    let cargo: {counts: CargoCounts} | null = null;
    const install0 = SurfaceCargo.prototype.install;
    vi.spyOn(SurfaceCargo.prototype, 'install').mockImplementation(function (this: InstanceType<typeof SurfaceCargo>) { cargo = this as never; return install0.call(this); });
    const game = new Game(h.canvas, false);
    if (!process.env.SURFACE_LIFT_FULL) game.buildPacing = {sliceMs: 40};
    const G = game as unknown as Priv;
    installQaHooks(game);
    const qa = (globalThis as unknown as {__LL: {
      surface: {go(): boolean; connectorGo(back?: number): boolean; access(): {prompt: string | null}};
      teleport(x: number, z: number, yaw?: number, level?: number): boolean; trainDoor(i: number, open?: boolean): string | null; trainGo(w: string): boolean;
      chestTap(uid?: string): boolean; chestQuick(spec: string): number; chestClose(): void; chestStore(): {open: boolean; view: string; unit: string | null} | null;
    }}).__LL;
    const frameErrors: string[] = [];
    const loop = (t: number) => { try { game.frame(t); } catch (err) { frameErrors.push(String((err as Error)?.stack ?? err).slice(0, 400)); } requestAnimationFrame(loop); };
    game.applySettings();
    game.setState('title');
    requestAnimationFrame(loop);
    await game.initRenderer();
    await game.load(() => {});
    const dmg = vi.spyOn(game.player, 'takeDamage').mockImplementation(() => {}); // (the district's hunters: not this test's subject)
    const until = async (f: () => boolean, max = 8000) => { for (let i = 0; i < max && !f(); i++) await h.waitFrames(1); return f(); };
    const press = async () => { G.interact(); await h.waitFrames(1); };
    const E = () => G.trainEquipment;
    const C = () => cargo!.counts;
    const trainSave = () => JSON.parse(JSON.stringify(game.playerTrain.participant().save())) as {equipment: {seq: number; aboard: {uid: string; slots?: Stack[]}[]}};
    const laneOf = (key: SectionKey) => stationEquipmentOf(game.run.laneStore(STATION_EQUIPMENT_LANE, key));
    const gridOf = (level: number): Grid => (level > 0 ? game.levels.grid(level) : game.layout.grid);
    const diag = () => JSON.stringify({state: game.state, at: game.run.current, counts: game.surfaceCrossCounts, grab: E().grab?.unit.uid ?? null, transit: E().inTransit,
      eq: E().counts, walk: lift ? null : surfaceConnectorOf(game)?.qa(), errors: errors.slice(0, 2), frameErrors: frameErrors.slice(0, 2)}).slice(0, 2000);
    /** Stand a live unit at a world point (QA setup, as TrainEquipmentSystem.qaToPlug does: its drawn pose re-solved). */
    const placeUnit = (u: Unit, x: number, z: number, y: number, level: number) => {
      Object.assign(u.body, {x, z, y, level, vx: 0, vz: 0});
      const sys = E() as unknown as {solvePose(u: Unit, dt: number, snap: boolean): void; draw(u: Unit, now: boolean): void};
      sys.solvePose(u, 0, true);
      sys.draw(u, true);
    };
    /** (Office / Mall) walk the tube from this world's walk-in side out of the far mouth, W held, steering along its axis. */
    const walkTube = async (label: string) => {
      const W = surfaceConnectorOf(game)!, P = game.player, done0 = game.surfaceCrossCounts.done;
      const r0 = W.record()!, fromHost = r0.end === 'host', far = () => { const r = W.record()!; return fromHost ? r.len + 1.2 : -r.door.depth - 1.2; };
      game.input.keys.add('KeyW');
      try {
        for (let i = 0; i < 12000 && !(game.surfaceCrossCounts.done > done0 && !W.holding); i++) {
          const r = W.record()!, [s, t] = worldToConnector(r, P.x, P.z), goal = far(), ahead = Math.sign(goal - s) * Math.min(1.2, Math.abs(goal - s)) || 0.01;
          const [tx, tz] = connectorToWorld(r, s + ahead, t * 0.3);
          if (!G.transitGap) P.yaw = Math.atan2(-(tx - P.x), -(tz - P.z));
          await h.waitFrames(1);
        }
      } finally { game.input.keys.delete('KeyW'); }
      await h.waitFrames(3);
      expect(game.surfaceCrossCounts.done, `${label}: crossed ${diag()}`).toBe(done0 + 1);
    };
    const up = async (label: string) => {
      const done0 = game.surfaceCrossCounts.done;
      if (lift) {
        expect(qa.surface.go()).toBe(true);
        await h.waitFrames(2);
        await press();
        expect(await until(() => game.surfaceCrossCounts.done === done0 + 1 && game.state === 'playing'), `${label}: ${diag()}`).toBe(true);
      } else {
        expect(qa.surface.connectorGo(1.2)).toBe(true);
        await h.waitFrames(2);
        await walkTube(label);
        expect(await until(() => game.state === 'playing', 600)).toBe(true);
      }
      expect(game.run.current).toEqual(surfKey);
      mark(label);
    };

    // ---- 1. the host station; up to the district: the crates seeded once with the depot --------------------------------------------
    expect(await game.newCampaign(1, {overwrite: true, networkSeed: pick.seed, dev: {level: host}})).toMatchObject({ok: true, saved: true});
    expect(await until(() => game.state === 'playing')).toBe(true);
    expect(game.run.current).toEqual(hostKey);
    expect(G.trainRuntime.playerInside(), 'a new game starts in the parked train').toBe(true);
    await h.waitFrames(30);
    mark('new game');
    const train0 = trainSave(), seq0 = train0.equipment.seq, hostLane0 = game.run.laneStore(STATION_EQUIPMENT_LANE, hostKey);
    await up('up');
    expect(given.length, 'three crates given to the district').toBe(3);
    expect(C()).toMatchObject({seeded: 1, seededCrates: 3});
    const seeded = C().seededUnits;
    expect(trainSave().equipment.seq, 'the counter: + exactly the units seeded').toBe(seq0 + seeded);
    const crates = E().units().filter(u => u.kind === AMMO_CRATE_KIND);
    expect(crates.map(u => u.mode)).toEqual(['world', 'world', 'world']);
    const rolled = new Map(crates.map(u => [u.uid, stacksOf(u)]));
    for (const u of crates) expect((u.slots ?? []).filter(Boolean).length, `${u.uid} holds rounds`).toBeGreaterThan(0);
    marks.push(`crates ${crates.map(u => `${u.uid}: ${(u.slots ?? []).filter(Boolean).map(s => `${s!.itemId}×${s!.count}`).join(' ')}`).join(' / ')}`);

    // ---- 2. one stack taken out through the store view (the crate stood in front of the player: QA placement) ----------------------
    const A = crates[0], P = game.player;
    const lv = game.layout.surface!.portal.pose.level ?? 0;
    const spotAhead = (g: Grid, d: number) => {
      for (let k = 0; k < 16; k++) {
        const yaw = P.yaw + (k * Math.PI) / 8, ux = P.x - Math.sin(yaw) * d, uz = P.z - Math.cos(yaw) * d;
        if (g.circleClear(ux, uz, A.def.radius + 0.1) && Math.abs(g.floorAt(ux, uz) - g.floorAt(P.x, P.z)) < 0.05) return {ux, uz, yaw};
      }
      return null;
    };
    const s2 = spotAhead(gridOf(lv), 1.1);
    expect(s2, 'room for the crate in front of the player').not.toBeNull();
    P.yaw = s2!.yaw;
    placeUnit(A, s2!.ux, s2!.uz, P.y, lv);
    await h.waitFrames(3);
    expect(qa.chestTap(A.uid), 'the crate\'s store view opens').toBe(true);
    expect(qa.chestStore()).toMatchObject({open: true, view: 'ammo-crateview', unit: A.uid});
    const k = (A.slots ?? []).findIndex(Boolean), took = {...A.slots![k]!}, pocket0 = game.inv.count(took.itemId);
    expect(qa.chestQuick(`store:${k}`)).toBe(took.count);
    qa.chestClose();
    await h.waitFrames(2);
    if (game.state !== 'playing') { await game.enterPlay(); expect(await until(() => game.state === 'playing', 300), 'Resume after the store view').toBe(true); }
    expect(A.slots![k], 'the stack is out of the crate').toBeNull();
    // (the rounds are in the pockets: the same stack, or merged into a stack of that ammunition the player already carried)
    expect(game.inv.count(took.itemId), 'the rounds in the pockets, no more, no fewer').toBe(pocket0 + took.count);
    const aRounds = stacksOf(A);
    marks.push(`took ${took.itemId}×${took.count} (stack ${took.uid}) out of ${A.uid}`);

    // ---- 3./4. the crate grabbed and taken down ------------------------------------------------------------------------------------
    const grabAt = async () => {
      if (lift) {
        // in the portal's [E] box, the crate in front of the player
        const way = surfaceAccessOf(game)!.way!, tr = way.trigger, g0 = gridOf(lv), pose = game.layout.surface!.portal.pose;
        let at: {x: number; z: number; ux: number; uz: number; yaw: number} | null = null;
        find: for (const r of [0, 0.3, 0.6]) for (let a = 0; a < 8; a++) for (let j = 0; j < 16; j++) {
          const x = way.focus.x + Math.cos(a * Math.PI / 4) * r, z = way.focus.z + Math.sin(a * Math.PI / 4) * r, yaw = pose.yaw + (j * Math.PI) / 8;
          const ux = x - Math.sin(yaw), uz = z - Math.cos(yaw);
          if (x < tr.x0 || x > tr.x1 || z < tr.z0 || z > tr.z1 || !g0.circleClear(x, z, 0.4) || !g0.circleClear(ux, uz, A.def.radius + 0.1)) continue;
          if (Math.abs(g0.floorAt(ux, uz) - g0.floorAt(x, z)) > 0.05) continue;
          at = {x, z, ux, uz, yaw};
          break find;
        }
        expect(at, 'room in the portal box for the player and the crate').not.toBeNull();
        expect(qa.teleport(at!.x, at!.z, at!.yaw, lv)).toBe(true);
        placeUnit(A, at!.ux, at!.uz, game.player.y, lv);
      } else {
        // on the tent's walk-in side of the tube, facing into it, the crate in front (between the player and the mouth)
        expect(qa.surface.connectorGo(2.4)).toBe(true);
        await h.waitFrames(2);
        const ux = P.x - Math.sin(P.yaw) * 1.0, uz = P.z - Math.cos(P.yaw) * 1.0;
        placeUnit(A, ux, uz, P.y, lv);
      }
      E().startGrab(A);
      await h.waitFrames(3);
      expect(E().grab?.unit.uid, 'the crate grabbed').toBe(A.uid);
    };
    await grabAt();
    if (lift) {
      // refused: the station's lane full (the crate's own rule) — nothing departs, the crate stays grabbed in the district
      const full = Array.from({length: EQUIPMENT_LIMITS.station}, (_, i) => ({uid: `eq-${9000 + i}`, kind: 'radar', x: 1, y: 0, z: 1, yaw: 0, level: 0}));
      game.run.setLaneStore(STATION_EQUIPMENT_LANE, {v: 1, here: full}, hostKey);
      const refused0 = game.surfaceCrossCounts.refused, done0 = game.surfaceCrossCounts.done;
      await press();
      await h.waitFrames(30);
      const refusal = {refused: game.surfaceCrossCounts.refused - refused0, done: game.surfaceCrossCounts.done - done0, prompt: qa.surface.access().prompt};
      game.run.setLaneStore(STATION_EQUIPMENT_LANE, hostLane0, hostKey);
      marks.push(`refusal ${JSON.stringify(refusal)}`);
      expect(refusal.done, `refused: ${diag()}`).toBe(0);
      expect(game.run.current).toEqual(surfKey);
      expect(E().grab?.unit.uid, 'still grabbed after the refusal').toBe(A.uid);
      expect(E().inTransit, 'nothing departed').toBeNull();
      expect(E().units().filter(u => u.uid === A.uid).length).toBe(1);
      expect(stacksOf(E().unit(A.uid)!)).toBe(aRounds);
    }
    const done1 = game.surfaceCrossCounts.done;
    if (lift) {
      await press();
      expect(await until(() => game.surfaceCrossCounts.done === done1 + 1 && game.state === 'playing', 3000), `down: ${diag()}`).toBe(true);
    } else await walkTube('down');
    await h.waitFrames(20);
    mark('down');
    expect(game.run.current).toEqual(hostKey);
    const du = E().unit(A.uid);
    const arrival = {mode: du?.mode ?? null, grab: E().grab?.unit.uid ?? null, transit: E().inTransit, station: laneOf(hostKey).map(r => r.uid), district: laneOf(surfKey).map(r => r.uid), eq: E().counts};
    marks.push(`arrival ${JSON.stringify(arrival)}`);
    expect(arrival.mode, `the crate came down with the player: ${JSON.stringify(arrival)}`).toBe('world');
    expect(arrival.grab, `grabbed again on arrival: ${JSON.stringify(arrival)}`).toBe(A.uid);
    expect(stacksOf(du!), 'the same rounds').toBe(aRounds);
    expect(arrival.station).toContain(A.uid);
    expect(arrival.district).not.toContain(A.uid);
    expect(trainSave().equipment.seq, 'no uid spent by the crossing').toBe(seq0 + seeded);
    expect(E().counts.departed, 'one departure').toBe(1);
    expect(E().counts.arrived, 'one arrival').toBe(1);
    // (Office / Mall) through the tube on the tube's floor (world/trainEquipment.ts EquipmentCarrier), never let go as stuck on the way
    if (!lift) expect(E().counts.carriedOff, `carried by the tube: ${diag()}`).toBeGreaterThan(0);
    marks.push(`carry ${JSON.stringify({carriedOff: E().counts.carriedOff, settled: E().counts.carrySettled, letGo: E().counts.letGo, grabs: E().counts.grabs})}`);

    // wheeled into the car through the middle platform-side door (QA setup: the player and the grabbed crate 2.4 m outside the open door;
    // then the player steps in and the crate rolls in ahead of them through the doorway)
    const dl = E().unit(A.uid)!, T = G.trainRuntime.train!, spec = G.trainRuntime.spec;
    let door = -1;
    T.doors.forEach((d, j) => { if (d.col.door.side < 0 && (door < 0 || Math.abs(d.col.door.x) < Math.abs(T.doors[door].col.door.x))) door = j; });
    expect(door).toBeGreaterThanOrEqual(0);
    expect(['opening', 'unchanged']).toContain(qa.trainDoor(door, true));
    await h.waitFrames(90);
    const dd = T.doors[door].col.door, hw = spec.interior.halfWidth, tl = (T.placement as {level?: number}).level ?? 0;
    const outP = trainToWorld(T.placement, dd.x, spec.floorY, dd.side * (hw + 2.4)), inP = trainToWorld(T.placement, dd.x, spec.floorY, dd.side * (hw - 0.4));
    const n = Math.hypot(inP.x - outP.x, inP.z - outP.z), dirX = (inP.x - outP.x) / n, dirZ = (inP.z - outP.z) / n;
    E().letGo('qa');
    expect(qa.teleport(outP.x, outP.z, Math.atan2(-dirX, -dirZ), tl)).toBe(true);
    placeUnit(dl, outP.x + dirX * 1.0, outP.z + dirZ * 1.0, game.player.y, tl);
    E().startGrab(dl);
    await h.waitFrames(2);
    for (let i = 0; i < 240 && !E().inParkedCar(A.uid); i++) {
      if (Math.hypot(P.x - inP.x, P.z - inP.z) > 0.15) { P.x += dirX * 0.02; P.z += dirZ * 0.02; }
      await h.waitFrames(1);
    }
    expect(E().inParkedCar(A.uid), `wheeled into the car: ${diag()}`).toBe(true);
    E().letGo('qa');
    await h.waitFrames(5);
    expect(trainSave().equipment.aboard.map(r => r.uid), 'the train\'s now (aboard)').toContain(A.uid);
    mark('wheeled aboard');

    // ---- 5. save in the train -> Main menu -> Continue: aboard, the same uid and rounds ---------------------------------------------
    expect(qa.trainGo('spawn')).toBe(true);
    await h.waitFrames(3);
    expect(game.saveNow()).toMatchObject({ok: true});
    const raw = game.saves.read(1) as {ok: boolean; file?: unknown};
    expect(raw.ok).toBe(true);
    expect(validateSaveFile(raw.file).ok, 'the save validates').toBe(true);
    const aboardRounds = () => { const r = trainSave().equipment.aboard.find(x => x.uid === A.uid); return r ? stacksOf(r) : null; };
    expect(aboardRounds()).toBe(aRounds);
    expect(laneOf(hostKey).map(r => r.uid)).not.toContain(A.uid);
    game.setState('paused');
    game.returnToMenu();
    await h.waitFrames(5);
    expect(await game.continueCampaign(1)).toEqual({ok: true});
    expect(await until(() => game.state === 'playing')).toBe(true);
    mark('continue');
    expect(G.trainRuntime.playerInside(), 'Continue resumes in the train').toBe(true);
    expect(aboardRounds(), 'the crate aboard after Continue: the same uid and rounds').toBe(aRounds);
    const units = [...trainSave().equipment.aboard.map(r => r.uid), ...laneOf(hostKey).map(r => r.uid), ...laneOf(surfKey).map(r => r.uid)];
    expect(units.filter(u => u === A.uid).length, 'one unit, one place').toBe(1);
    expect(trainSave().equipment.seq).toBe(seq0 + seeded);

    if (lift) {
      // up again: never re-seeded; the other crates as they were; the brought-home crate not there
      await up('up again');
      expect(C()).toMatchObject({seeded: 1, seededCrates: 3});
      expect(trainSave().equipment.seq, 'the counter does not advance on re-entry').toBe(seq0 + seeded);
      const left = E().units().filter(u => u.kind === AMMO_CRATE_KIND);
      expect(left.map(u => u.uid).sort()).toEqual(crates.slice(1).map(u => u.uid).sort());
      for (const u of left) expect(stacksOf(u), `${u.uid} never refilled or changed`).toBe(rolled.get(u.uid));
      // dying there -> Retry: back in the train at the station as it was entered (no crate aboard; the district never visited)
      dmg.mockRestore();
      game.player.takeDamage(1e6);
      expect(await until(() => game.state === 'dead', 300)).toBe(true);
      await h.waitFrames(10);
      await game.retryLevel();
      expect(await until(() => game.state === 'playing')).toBe(true);
      mark('retry');
      expect(game.run.current).toEqual(hostKey);
      expect(trainSave(), 'the train as it was when the station was entered').toEqual(train0);
      expect(game.run.peekMemory(surfKey), 'the district as it was when the station was entered (never visited)').toBeUndefined();
    }
    expect(frameErrors).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    h.stop();
    process.stdout.write(`ammo-crate journey ${host}: ${marks.join(' | ')}\n`);
  }
  return {marks};
}
