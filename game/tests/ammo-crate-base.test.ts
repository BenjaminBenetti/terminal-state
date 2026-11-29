// Task studio-surface-military-base-meshy-auth-recovery-20261128-235333-01 (lane CRATE, step 2): THE WHEELED AMMO CRATES ON lane GEN's
// REAL BASE — a version-3 district's SurfaceInfo.base.crates (gen/surface/rooms/base.ts: two 'base-armory-crate' on the vault floor
// either side of the lane through the double door, one 'base-motorpool-crate' on the bay floor beside the roller door's lane) seeded by
// lane CRATE's seeding (world/surface/cargoSeed.ts seedBaseCrates; world/surface/cargo.ts SurfaceCargo.seed reads the same list). User:
// "Add wheeled ammo crates stocked with a finite inventory of ammunition … The player must be able to roll a crate out, load it into the
// truck …". On REAL generated v3 districts (the game's own inputs: surface version 2, district version 3; three seeds per host, none of
// them the GEN test's), with the RUNTIME's own collision — core/physics.ts against the district's Levels + PropIndex(levels, props), as
// game.ts builds it — and the fuel dolly's own move rule (world/fuelCartPhysics.ts moveCart: the cart's clear height, the floor rule):
//  - three crates per base, two armory and one motor pool, each at its kept square's centre on storey 0;
//  - each stands on FREE FLOOR: its whole footprint (the kind's radius, centre + rim) on walkable floor at the pose's height and storey,
//    nothing (wall, ledge, prop) pushing its circle, no other crate or pickup inside it;
//  - each has a DOLLY-PASSABLE route out to the truck's loading point (base.loading): a search over full, unslid moveCart steps of the
//    loaded dolly (radius / clear height / mass of the kind) on a 0.25 m lattice from the crate's own pose to within 1 m of the point
//    (helpers/dollyRoute.ts); controls show a prop ring shuts a route and a prop in the footprint is seen;
//  - the seeding puts the records exactly at those poses (4 dp), on their storeys, each with its own table's ammunition only;
//  - ammo_50ae (lane ARMS's base-only .50 AE) is ammunition to the crate's slot rule: the record validator and the LIVE store view take
//    it (and still refuse anything else); some seeded armory crate in these districts holds it.
// Not covered here (said plainly): the district's runtime-only colliders (the truck, the air volumes, lane KIT's props when they land) are
// not in this PropIndex; doorways are open openings (layout doors have no leaves). The real-Game journeys (ammo-crate-journey-*.test.ts)
// read the same GEN crates in the Game and carry one home.
import {describe, expect, it} from 'vitest';
import {installCanvasShim} from './helpers/canvas2d';
import {installFakeDom} from './helpers/fakeDom';
import {PropIndex, resolveCircle} from '../src/core/physics';
import {levelsOf} from '../src/gen/levels';
import {generateSurfaceDistrict} from '../src/gen/surface/index';
import type {SurfaceHost} from '../src/gen/surface/surfaceRun';
import type {SurfaceBaseCrate} from '../src/gen/surface/surfaceTypes';
import type {StationLayout} from '../src/gen/stationTypes';
import type {PropPlacement} from '../src/gen/props';
import {EQUIPMENT, STATION_EQUIPMENT_LANE, equipmentProblem, slotTakes, stationEquipmentOf, stationEquipmentProblem} from '../src/craft/equipment';
import {Inventory, type SlotRef, type StoreRef} from '../src/items/inventory';
import {ITEMS} from '../src/items/items';
import {SCRAP_METAL} from '../src/items/craftMaterials';
import {AMMO_CRATE_LOOT} from '../src/items/lootTables';
import {AMMO_CRATE_KIND, AMMO_CRATE_TABLES, BASE_AMMO_50_ID} from '../src/items/militaryBaseIds';
import {PlayerTrainRecord} from '../src/run/playerTrain';
import {footprintFloor, type CartWorld} from '../src/world/fuelCartPhysics';
import {seedBaseCrates} from '../src/world/surface/cargoSeed';
import {installEquipmentChestStore} from '../src/world/equipmentChestStore';
import {DISTRICT, districtRoom} from './helpers/surfaceCargoHost';
import {stand} from './helpers/trainEquipmentHost';
import {dollyBody, dollyRoute} from './helpers/dollyRoute';

installCanvasShim(false);

const DEF = EQUIPMENT[AMMO_CRATE_KIND];
const CASES: [SurfaceHost, number][] = [['subway', 11], ['subway', 14], ['subway', 17], ['office', 12], ['office', 15], ['office', 18], ['mall', 13], ['mall', 16], ['mall', 19]];
const v3 = (host: SurfaceHost, seed: number) => generateSurfaceDistrict(host, {levelSeed: seed, surfaceVersion: 2, districtVersion: 3});
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
/** How near the loading point the dolly must come (m). */
const NEAR = 1.0;
const route = (w: CartWorld, from: {x: number; y: number; z: number; level: number}, to: {x: number; z: number}) =>
  dollyRoute(w, dollyBody(DEF.radius, DEF.height, DEF.kg), from, to, NEAR);

/** Seeding deps on a fresh train counter / inventory (the district's own seed). */
function deps(seed: number) {
  const inv = new Inventory(), train = new PlayerTrainRecord();
  return {seed, nextUid: () => train.equipment.nextUid(), makeStack: (id: string, n: number) => inv.makeStack(id, n)};
}

const held50: string[] = [];

/** Every check on one district's crates; a line for the report. */
function checkCrates(L: StationLayout, tag: string): string {
  const S = L.surface!, base = S.base!;
  expect(S.v, tag).toBe(3);
  const crates: readonly SurfaceBaseCrate[] = base.crates;
  expect(crates.map(c => c.table).sort(), tag).toEqual([AMMO_CRATE_TABLES[0], AMMO_CRATE_TABLES[0], AMMO_CRATE_TABLES[1]].sort());
  expect(AMMO_CRATE_TABLES, 'the contract names').toEqual(['base-armory-crate', 'base-motorpool-crate']);
  const levels = levelsOf(L), w: CartWorld = {levels, props: new PropIndex(levels, L.props)};
  const lines: string[] = [];
  crates.forEach((c, i) => {
    const p = c.pose, what = `${tag} crate ${i} (${c.table}) at ${p.x},${p.z} storey ${p.level}`;
    expect(p.level, what).toBe(0);
    // free floor: the footprint (centre + rim) on walkable floor at the pose's height / storey; nothing pushes the circle
    const f = footprintFloor(levels, p.x, p.z, p.y, DEF.radius);
    expect(f, `${what}: footprint on floor`).not.toBeNull();
    expect(Math.abs(f!.floor - p.y), `${what}: the floor at the pose's height`).toBeLessThan(0.02);
    expect(f!.level, what).toBe(p.level);
    const [rx, rz] = resolveCircle(levels, w.props, p.x, p.z, DEF.radius, p.y, DEF.height);
    expect(Math.hypot(rx - p.x, rz - p.z), `${what}: no wall / ledge / prop inside its circle`).toBeLessThan(1e-6);
    for (const [j, o] of crates.entries()) if (j !== i) expect(Math.hypot(o.pose.x - p.x, o.pose.z - p.z), `${what}: apart from crate ${j}`).toBeGreaterThan(2 * DEF.radius + 0.1);
    for (const q of L.pickups) {
      if ((q.level ?? 0) !== p.level || q.y > p.y + DEF.height) continue;
      expect(Math.hypot(q.x - p.x, q.z - p.z), `${what}: pickup ${q.itemId} at ${q.x},${q.z} not under it`).toBeGreaterThan(DEF.radius + 0.1);
    }
    // the dolly's route out to the truck's loading point
    const r = route(w, {x: p.x, y: f!.floor, z: p.z, level: f!.level}, base.loading);
    expect(r, `${what}: a dolly route to the loading point ${base.loading.x},${base.loading.z}`).not.toBeNull();
    lines.push(`${c.table === AMMO_CRATE_TABLES[0] ? 'armory' : 'motor pool'} ${r!.len.toFixed(1)} m`);
  });
  // the seeding: one record per crate exactly at its pose, its own table's ammunition only
  const recs = seedBaseCrates(crates, deps(S.seed), 48);
  expect(recs.map(r => r.uid), tag).toEqual(['eq-1', 'eq-2', 'eq-3']);
  expect(stationEquipmentProblem({v: 1, here: recs}), tag).toBeNull();
  recs.forEach((r, i) => {
    // (the table names were checked above: exactly AMMO_CRATE_TABLES' own)
    const p = crates[i].pose, rows = new Set(AMMO_CRATE_LOOT[crates[i].table as (typeof AMMO_CRATE_TABLES)[number]].items.map(x => x[0]));
    expect([r.kind, r.x, r.y, r.z, r.yaw, r.level], `${tag} record ${i}`).toEqual([AMMO_CRATE_KIND, r4(p.x), r4(p.y), r4(p.z), r4(p.yaw), p.level]);
    const st = (r.slots ?? []).filter(Boolean);
    expect(st.length, `${tag} record ${i} holds rounds`).toBeGreaterThan(0);
    for (const s of st) expect(rows.has(s!.itemId) && slotTakes(DEF, s!.itemId), `${tag} record ${i} ${s!.itemId}`).toBe(true);
    if (st.some(s => s!.itemId === BASE_AMMO_50_ID)) held50.push(`${tag} ${crates[i].table}`);
  });
  return `${tag}: ${lines.join(', ')}`;
}

describe('the ammo crates on GEN\'s real Military Base (three seeds per host)', () => {
  const report: string[] = [];
  for (const [host, seed] of CASES) {
    it(`${host} seed ${seed}: three crates on free floor, each with a dolly route to the loading point, seeded at their poses`, () => {
      report.push(checkCrates(v3(host, seed), `${host} ${seed}`));
    }, 180_000);
  }
  it('the routes (for the report)', () => {
    expect(report.length).toBe(CASES.length);
    console.info(`[ammo-crate-base] dolly routes: ${report.join(' | ')}; .50 AE seeded in: ${held50.join(', ') || 'none'}`);
  });
  it('some seeded armory crate in these districts holds .50 AE (the base-only rounds are in the crates\' tables and seeded)', () => {
    expect(held50.length).toBeGreaterThan(0);
    expect(held50.every(s => s.endsWith(AMMO_CRATE_TABLES[0]) || s.endsWith(AMMO_CRATE_TABLES[1]))).toBe(true);
  });
  it('the checks can fail (controls on subway 11): a prop ring round a crate shuts its route; a prop in its footprint is seen', () => {
    const L = v3('subway', 11), levels = levelsOf(L), c = L.surface!.base!.crates[0].pose;
    const box = (x: number, z: number, hx: number, hz: number): PropPlacement => ({kind: L.props[0].kind, x, z, y: c.y, rot: 0, area: 0, hx, hz, h: 1.2, blocksSight: false, variant: 0});
    const ring = [box(c.x, c.z - 1, 1.05, 0.05), box(c.x, c.z + 1, 1.05, 0.05), box(c.x - 1, c.z, 0.05, 1.05), box(c.x + 1, c.z, 0.05, 1.05)];
    const shut: CartWorld = {levels, props: new PropIndex(levels, [...L.props, ...ring])};
    expect(route(shut, {x: c.x, y: c.y, z: c.z, level: 0}, L.surface!.base!.loading)).toBeNull();
    expect(route({levels, props: new PropIndex(levels, L.props)}, {x: c.x, y: c.y, z: c.z, level: 0}, L.surface!.base!.loading)).not.toBeNull();
    const [rx, rz] = resolveCircle(levels, new PropIndex(levels, [...L.props, box(c.x + 0.3, c.z, 0.1, 0.1)]), c.x, c.z, DEF.radius, c.y, DEF.height);
    expect(Math.hypot(rx - c.x, rz - c.z)).toBeGreaterThan(0.05);
  });
});

describe('.50 AE in the ammo-only slots (lane ARMS\'s item through the crate\'s slot rule)', () => {
  it('ammunition by category: the rule, the record validator, the LIVE store view take a .50 AE stack; anything else is still refused', () => {
    expect(ITEMS[BASE_AMMO_50_ID]?.kind).toBe('ammo');
    expect(slotTakes(DEF, BASE_AMMO_50_ID)).toBe(true);
    expect(slotTakes(DEF, SCRAP_METAL)).toBe(false);
    const rec = {kind: AMMO_CRATE_KIND, uid: 'eq-9', x: 0, y: 0, z: 0, yaw: 0, level: 0, slots: [{uid: 1, itemId: BASE_AMMO_50_ID, count: 7}, ...new Array(DEF.slots - 1).fill(null)]};
    expect(equipmentProblem(rec, true)).toBeNull();
    expect(equipmentProblem({...rec, slots: [{uid: 1, itemId: SCRAP_METAL, count: 3}, ...rec.slots.slice(1)]}, true)).toMatch(/slots take only ammo/);
    // the live store: a crate standing in the district, a .50 AE stack from the pockets into one of its empty slots
    const w = districtRoom({crates: [{pose: {x: 2.2, z: 1.4, yaw: 0.3, level: 0, y: 0}, table: 'base-armory-crate'}], seed: 77});
    const h = w.h, crate = w.eq.unit('eq-1')!;
    const store = installEquipmentChestStore({get inv() { return h.inv; }, player: h.player, state: 'playing', qa: true, hud: h.hud, sfx: null, trainEquipment: w.eq,
      trainRide: {riding: false}, frameHooks: h.frameHooks, sectionHooks: h.sectionHooks} as never);
    stand(h, crate.body.x + 0.9, crate.body.z, Math.PI / 2, 0);
    const dom = installFakeDom();
    try {
      expect(store.open(crate)).toBe(true);
      const k = crate.slots!.findIndex(s => !s);
      expect(k, 'an empty crate slot').toBeGreaterThanOrEqual(0);
      const P5: SlotRef = {bar: 'pack', index: 5}, P6: SlotRef = {bar: 'pack', index: 6}, Sk: StoreRef = {bar: 'store', index: k};
      const rounds = h.inv.makeStack(BASE_AMMO_50_ID, 7);
      h.inv.set(P5, rounds);
      expect(store.view.move(P5, Sk)).not.toBe('refused');
      expect(crate.slots![k] && [crate.slots![k]!.uid, crate.slots![k]!.itemId, crate.slots![k]!.count]).toEqual([rounds.uid, BASE_AMMO_50_ID, 7]);
      // (the next empty slot refuses scrap: the rule is unchanged)
      const k2 = crate.slots!.findIndex(s => !s);
      h.inv.set(P6, h.inv.makeStack(SCRAP_METAL, 3));
      expect(store.view.move(P6, {bar: 'store', index: k2})).toBe('refused');
      expect(crate.slots![k2]).toBeNull();
      store.close('user');
    } finally { dom.uninstall(); }
    // flushed to the district's lane: the record holds the .50 AE stack and passes the save's validation
    w.eq.flush();
    const lane = h.run.laneStore(STATION_EQUIPMENT_LANE, DISTRICT);
    expect(stationEquipmentProblem(lane)).toBeNull();
    expect(stationEquipmentOf(lane).find(u => u.uid === 'eq-1')!.slots!.some(s => s?.itemId === BASE_AMMO_50_ID && s.count === 7)).toBe(true);
  });
});
