// Task studio-surface-military-base-20261128-204709-01 (lane GEN, deliverable 5): a DISTRICT VERSION 3's MILITARY BASE on the generator
// side (gen/surface/baseSite.ts, baseLayout.ts, rooms/base.ts). User: "Make a visibly larger, irregular playable district with a
// meaningful route to one Military Base … Keep useful truck access and a route back to the command tent … Build a large explorable
// base/compound … a place worth discovering, fighting through and planning a haul out of." On GEN's REAL districts, three seeds per host
// (one `it` each: a district is ~55 MB of grids, never cached across tests), every base side covered:
//  - the record: v3, one base, its fence inside the walkable union, its areas inside the fence, the access road a street of its own;
//  - every base building enterable and reachable on foot from the gate (the annex roof too), kind 'military', its programme's facade;
//  - the finds: one of each base weapon once defined (else none: pending), every find a 'military-base' reward inside the fence;
//  - armored enemies: exactly SurfaceBase.armored, 10-18 of them, all inside the fence;
//  - three ammo crates (two armory, one motor pool) a dolly can wheel to the loading point; the truck drives there from its parking
//    (clearance flood) over a road-graph route of unblocked streets; on foot the loading point leads back to the command tent;
//  - the fence holds: no gap along any run but the gate and the breaches (each breach open, both sides walkable);
//  - the fog-pressure boundary: 0 along the road and in the compound, rising beyond, past 1 + 25 / ramp at the walk edge behind it;
//    every street-level FLOOR cell inside the walk union, the walk's bounding box = the edge, the last-resort ring SOLID;
//  - deterministic; districtVersion 2 given = absent (byte-identical); the v3 numbers against v2 (SURFACE_GEN_STATS).
import {describe, expect, it} from 'vitest';
import {createHash} from 'node:crypto';
import {CELL, FLOOR, SOLID} from '../src/gen/grid';
import {SURFACE_GEN_STATS, generateSurfaceDistrict} from '../src/gen/surface/index';
import {FOG_BOUNDARY} from '../src/gen/surface/fogFiller';
import {BASE_FACADES, BASE_FENCE} from '../src/gen/surface/baseLayout';
import {BASE_FIND_KEY, isBaseProgramme} from '../src/gen/surface/rooms/base';
import {footFlood, vehicleFlood, vehicleReachesRect} from '../src/gen/surface/cityCheck';
import {FOG_BOUNDARY_MAX_RECTS, type SRect, type SurfaceInfo} from '../src/gen/surface/surfaceTypes';
import type {SurfaceHost} from '../src/gen/surface/surfaceRun';
import type {StationLayout} from '../src/gen/stationTypes';
import {FOG_PRESSURE, fogPressureAt} from '../src/world/surface/fogPressure';
import {ITEMS} from '../src/items/items';
import {AMMO_CRATE_TABLES, BASE_AMMO_50_ID, BASE_WEAPON_IDS} from '../src/items/militaryBaseIds';
import {installCanvasShim} from './helpers/canvas2d';

installCanvasShim(false);

const CASES: [SurfaceHost, number][] = [['subway', 3], ['subway', 6], ['subway', 9], ['office', 1], ['office', 4], ['office', 7], ['mall', 2], ['mall', 5], ['mall', 8]];
const v3 = (host: SurfaceHost, seed: number) => generateSurfaceDistrict(host, {levelSeed: seed, surfaceVersion: 2, districtVersion: 3});
const bytes = (L: StationLayout) => JSON.stringify(L, (_k, v) => (ArrayBuffer.isView(v) ? Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') : v));
const digest = (L: StationLayout) => createHash('sha256').update(bytes(L)).digest('hex').slice(0, 16);
const inR = (r: SRect, x: number, z: number, pad = 0) => x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;
const within = (outer: SRect, r: SRect) => r.x0 >= outer.x0 - 1e-6 && r.z0 >= outer.z0 - 1e-6 && r.x1 <= outer.x1 + 1e-6 && r.z1 <= outer.z1 + 1e-6;
const box = (r: SRect) => `[${r.x0}, ${r.z0} .. ${r.x1}, ${r.z1}]`;

/** Every check on one v3 district. */
function checkBase(L: StationLayout, tag: string): void {
  const S: SurfaceInfo = L.surface!, B = S.boundary!, base = S.base!, g = L.levels[0].grid, W = g.w, H = g.h;
  const F = base.fence;
  // --- the record ---
  expect(S.v, tag).toBe(3);
  expect(base, tag).toBeTruthy();
  expect(base.name, tag).toMatch(/^(Fort|Camp) [A-Z]/);
  expect(B.lobes!.length, tag).toBeLessThanOrEqual(FOG_BOUNDARY_MAX_RECTS - 1);
  expect(B.walk!.length, tag).toBeGreaterThan(1);
  expect(B.walk!.some(r => within(r, F)), `${tag}: fence ${box(F)} inside a walk rect`).toBe(true);
  const baseAreas = new Set(base.areas);
  expect(baseAreas.size, tag).toBeGreaterThan(0);
  for (let i = 0; i < W * H; i++) if (g.cells[i] === FLOOR && baseAreas.has(g.area[i])) {
    const x = (i % W + 0.5) * CELL, z = (Math.floor(i / W) + 0.5) * CELL;
    if (!inR(F, x, z)) throw new Error(`${tag}: compound cell ${x},${z} outside the fence ${box(F)}`);
  }
  const road = base.road.map(id => S.streets.find(s => s.id === id)!);
  expect(road.length, tag).toBe(1);
  expect(road[0].rank).toBe('avenue');
  expect(road[0].blocked ?? []).toEqual([]);
  // --- buildings ---
  const mil = S.buildings.filter(b => b.kind === 'military');
  expect(mil.length, tag).toBe(7);
  for (const b of mil) {
    expect(isBaseProgramme(b.programme), `${tag} ${b.name}`).toBe(true);
    expect(b.facade, `${tag} ${b.name}`).toBe(BASE_FACADES[b.programme as keyof typeof BASE_FACADES]);
    expect(b.enterable && b.destination, `${tag} ${b.name}`).toBe(true);
    expect(b.entrances.length, `${tag} ${b.name}`).toBeGreaterThan(0);
    expect(within(F, b.footprint), `${tag} ${b.name} ${box(b.footprint)} in ${box(F)}`).toBe(true);
  }
  expect(mil.filter(b => b.programme === 'base-barracks').length, tag).toBe(2);
  expect(mil.filter(b => b.roofAccess).length, `${tag}: the command post's reachable roof`).toBeGreaterThanOrEqual(1);
  expect(mil.find(b => b.programme === 'base-command' && b.storeys >= 2), tag).toBeTruthy();
  const roles = base.zones.map(z => z.role);
  for (const r of ['gate', 'motor-pool', 'barracks', 'command', 'armory', 'parade', 'helipad', 'tower', 'fuel'] as const) expect(roles, `${tag} zone ${r}`).toContain(r);
  for (const z of base.zones) if (z.building !== undefined) expect(S.buildings[z.building].kind, `${tag} zone ${z.id}`).toBe('military');
  // --- finds ---
  const findSet = new Set(base.finds);
  L.pickups.forEach((p, i) => { if (p.reward === BASE_FIND_KEY) expect(findSet.has(i), `${tag}: reward pickup ${i} ${p.itemId} listed`).toBe(true); });
  for (const i of base.finds) {
    const p = L.pickups[i];
    expect(p.reward, `${tag} find ${i}`).toBe(BASE_FIND_KEY);
    expect(inR(F, p.x, p.z), `${tag} find ${p.itemId} at ${p.x},${p.z}`).toBe(true);
    expect(ITEMS[p.itemId], `${tag}: find ${p.itemId} is a defined item`).toBeTruthy();
  }
  for (const id of BASE_WEAPON_IDS) {
    const n = L.pickups.filter(p => p.itemId === id).length;
    expect(n, `${tag}: ${id} (${ITEMS[id] ? 'defined' : 'pending'})`).toBe(ITEMS[id] ? 1 : 0);
  }
  if (ITEMS[BASE_AMMO_50_ID]) expect(base.finds.some(i => L.pickups[i].itemId === BASE_AMMO_50_ID), tag).toBe(true);
  else expect(L.pickups.some(p => p.itemId === BASE_AMMO_50_ID), tag).toBe(false);
  // --- armored enemies ---
  const armored = L.zombies.flatMap((z, i) => (z.armored ? [i] : []));
  expect([...base.armored].sort((a, b) => a - b), tag).toEqual(armored);
  expect(armored.length, tag).toBeGreaterThanOrEqual(BASE_FENCE.armored[0]);
  expect(armored.length, tag).toBeLessThanOrEqual(BASE_FENCE.armored[1]);
  for (const i of armored) expect(inR(F, L.zombies[i].x, L.zombies[i].z), `${tag} armored ${i}`).toBe(true);
  // --- crates, loading, the truck ---
  expect(base.crates.map(c => c.table).sort(), tag).toEqual([AMMO_CRATE_TABLES[0], AMMO_CRATE_TABLES[0], AMMO_CRATE_TABLES[1]]);
  const all = new Set<number>();
  for (let i = 0; i < W * H; i++) if (g.cells[i] === FLOOR) all.add(g.area[i]);
  const dolly = vehicleFlood(L, base.loading.x, base.loading.z, all, {radius: 0.5});
  expect(dolly.reached, tag).toBeGreaterThan(100);
  for (const c of base.crates) {
    expect(inR(F, c.pose.x, c.pose.z), `${tag} crate ${c.table}`).toBe(true);
    expect(vehicleReachesRect(dolly, W, {x0: c.pose.x - 1, z0: c.pose.z - 1, x1: c.pose.x + 1, z1: c.pose.z + 1}), `${tag}: crate ${c.table} at ${c.pose.x},${c.pose.z} wheels to the loading point`).toBe(true);
  }
  const outdoor = new Set(S.outdoorAreas);
  const truck = vehicleFlood(L, S.truck.x, S.truck.z, outdoor);
  expect(vehicleReachesRect(truck, W, {x0: base.loading.x - 2, z0: base.loading.z - 2, x1: base.loading.x + 2, z1: base.loading.z + 2}), `${tag}: the truck drives to the loading point`).toBe(true);
  expect(vehicleReachesRect(truck, W, {x0: base.gate.x - 3, z0: base.gate.z - 3, x1: base.gate.x + 3, z1: base.gate.z + 3}), `${tag}: the truck drives through the gate`).toBe(true);
  // the road graph: junctions joined by streets with no blocked span, from the street the truck's gate opens onto to the base road
  const jOf = new Map<number, number[]>();
  for (const j of S.junctions ?? []) for (const s of j.streets) jOf.set(s, [...(jOf.get(s) ?? []), j.id]);
  // open = no blocked span AND clear of the fog pressure along its centreline (past FOG_PRESSURE.warn the truck strains and breaks down:
  // world/surface/truckPressure.ts), so the guaranteed route is one a driver can actually take
  const clearOfPressure = (id: number) => {
    const s = S.streets.find(k => k.id === id)!;
    for (let t = 0; t <= 1; t += 0.02) if (fogPressureAt(B, s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t) > FOG_PRESSURE.warn) return false;
    return true;
  };
  const open = (id: number) => !(S.streets.find(s => s.id === id)?.blocked?.length) && clearOfPressure(id);
  const fx = -Math.sin(S.truck.yaw), fz = -Math.cos(S.truck.yaw);
  const onStreet = (x: number, z: number) => S.streets.find(s => {
    const r = s.az === s.bz ? {x0: Math.min(s.ax, s.bx), x1: Math.max(s.ax, s.bx), z0: s.az - s.width / 2, z1: s.az + s.width / 2}
      : {x0: s.ax - s.width / 2, x1: s.ax + s.width / 2, z0: Math.min(s.az, s.bz), z1: Math.max(s.az, s.bz)};
    return s.id !== road[0].id && inR(r, x, z);
  });
  let start: number | undefined;
  for (let t = 0; t <= 60 && start === undefined; t += 0.5) start = onStreet(S.truck.x + fx * t, S.truck.z + fz * t)?.id;
  const goal = new Set(jOf.get(road[0].id) ?? []);
  expect(goal.size, `${tag}: the base road joins a junction`).toBeGreaterThan(0);
  if (start !== undefined) {
    expect(open(start), `${tag}: the truck's street ${start} open`).toBe(true);
    const seen = new Set<number>(jOf.get(start) ?? []), q = [...seen];
    while (q.length) {
      const j = q.shift()!;
      for (const s of (S.junctions ?? []).find(k => k.id === j)!.streets) if (open(s)) for (const k of jOf.get(s) ?? []) if (!seen.has(k)) { seen.add(k); q.push(k); }
    }
    expect([...goal].some(j => seen.has(j)), `${tag}: a road-graph route of open, pressure-free streets from street ${start} to the base road`).toBe(true);
  }
  // --- on foot ---
  const [gx, gy] = g.cellOf(base.gate.x, base.gate.z);
  const fromGate = footFlood(L, base.gate.x, base.gate.z);
  expect(fromGate[0][gy * W + gx], `${tag}: the gate stands on walkable ground`).toBeGreaterThanOrEqual(0);
  for (const b of mil) {
    const reached = b.entrances.some(e => e.cells.some(c => fromGate[e.level]?.[c] >= 0));
    expect(reached, `${tag}: ${b.name} entered on foot from the gate`).toBe(true);
    if (b.roofAccess) {
      const ra = b.roofAccess, lg = L.levels[ra.level].grid;
      let ok = false;
      for (let y = Math.floor(ra.walk.z0 / CELL); y < Math.ceil(ra.walk.z1 / CELL) && !ok; y++) for (let x = Math.floor(ra.walk.x0 / CELL); x < Math.ceil(ra.walk.x1 / CELL) && !ok; x++) ok = lg.cells[y * W + x] === FLOOR && fromGate[ra.level][y * W + x] >= 0;
      expect(ok, `${tag}: ${b.name}'s roof reached on foot`).toBe(true);
    }
  }
  const fromLoading = footFlood(L, base.loading.x, base.loading.z);
  const tent = S.checkpoint.tent.rect;
  let tentOk = false;
  for (let y = Math.floor(tent.z0 / CELL); y < Math.ceil(tent.z1 / CELL) && !tentOk; y++) for (let x = Math.floor(tent.x0 / CELL); x < Math.ceil(tent.x1 / CELL) && !tentOk; x++) tentOk = fromLoading[0][y * W + x] >= 0;
  expect(tentOk, `${tag}: the loading point leads back to the command tent on foot`).toBe(true);
  // --- the fence holds: no gap but the gate and the breaches ---
  expect(base.breaches.length, tag).toBeGreaterThanOrEqual(BASE_FENCE.breaches[0]);
  expect(base.breaches.length, tag).toBeLessThanOrEqual(BASE_FENCE.breaches[1]);
  // (topological: a 4-neighbour flood over open street-level cells from inside the compound, the gate and the breaches plugged, never
  // leaves the fence rect — a single open cell through the line counts as a gap)
  const cx = (F.x0 + F.x1) / 2, cz = (F.z0 + F.z1) / 2;
  const plug = new Uint8Array(W * H);
  for (const o of [base.gate, ...base.breaches]) {
    const along = o.side === 'N' || o.side === 'S' ? 'x' : 'z', h = o.width / 2 + 1;
    const r = along === 'x' ? {x0: o.x - h, x1: o.x + h, z0: o.z - 3, z1: o.z + 3} : {x0: o.x - 3, x1: o.x + 3, z0: o.z - h, z1: o.z + h};
    for (let y = Math.floor(r.z0 / CELL); y < Math.ceil(r.z1 / CELL); y++) for (let x = Math.floor(r.x0 / CELL); x < Math.ceil(r.x1 / CELL); x++) plug[y * W + x] = 1;
  }
  const seen = new Uint8Array(W * H), q = new Int32Array(W * H);
  let qh = 0, qt = 0;
  const holes: string[] = [];
  const push = (i: number) => {
    if (seen[i] || plug[i] || g.cells[i] !== FLOOR || g.blocked[i]) return;
    seen[i] = 1; q[qt++] = i;
    const x = (i % W + 0.5) * CELL, z = (Math.floor(i / W) + 0.5) * CELL;
    if (!inR(F, x, z) && holes.length < 6) holes.push(`${x},${z}`);
  };
  const [lx, ly] = g.cellOf(base.loading.x, base.loading.z);
  push(ly * W + lx);
  expect(qt, `${tag}: the loading point on open ground`).toBe(1);
  while (qh < qt && holes.length < 6) {
    const i = q[qh++], x = i % W;
    if (x > 0) push(i - 1);
    if (x < W - 1) push(i + 1);
    push(i - W);
    push(i + W);
  }
  expect(holes, `${tag}: the fence line leaks (outside cells reached from inside)`).toEqual([]);
  expect(qt, `${tag}: the compound flood`).toBeGreaterThan(10_000);
  for (const o of base.breaches) {
    expect(fromGate[0][g.cellOf(o.x, o.z)[1] * W + g.cellOf(o.x, o.z)[0]], `${tag}: breach ${o.x},${o.z} open`).toBeGreaterThanOrEqual(0);
  }
  // --- the fog-pressure boundary ---
  const zero: [string, number, number][] = [['gate', base.gate.x, base.gate.z], ['loading', base.loading.x, base.loading.z]];
  for (let k = 0; k <= 32; k++) zero.push([`road ${k}`, road[0].ax + (road[0].bx - road[0].ax) * k / 32, road[0].az + (road[0].bz - road[0].az) * k / 32]);
  for (const z of base.zones) for (const [x, y] of [[z.rect.x0, z.rect.z0], [z.rect.x1, z.rect.z1], [(z.rect.x0 + z.rect.x1) / 2, (z.rect.z0 + z.rect.z1) / 2]]) zero.push([`zone ${z.id}`, x, y]);
  for (const c of base.crates) zero.push([`crate ${c.table}`, c.pose.x, c.pose.z]);
  for (const [what, x, z] of zero) expect(fogPressureAt(B, x, z), `${tag}: ${what} at ${x.toFixed(1)},${z.toFixed(1)}`).toBe(0);
  const side = base.side, out = {N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0]}[side];
  const back = {x: side === 'W' ? F.x0 : side === 'E' ? F.x1 : cx, z: side === 'N' ? F.z0 : side === 'S' ? F.z1 : cz};
  let prev = 0;
  for (let t = 0; t <= 200; t += 1) {
    const x = back.x + out[0] * t, z = back.z + out[1] * t;
    if (!B.walk!.some(r => inR(r, x, z))) break;
    const p = fogPressureAt(B, x, z);
    expect(p, `${tag}: rising behind the base (${t} m)`).toBeGreaterThanOrEqual(prev);
    prev = p;
  }
  expect(prev, `${tag}: past pressure 1 by 25 m at the walk edge behind the base`).toBeGreaterThanOrEqual(1 + 25 / B.ramp - 0.05);
  // --- the walkable ground ---
  const b = FOG_BOUNDARY.band;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (x < b || y < b || x >= W - b || y >= H - b) { if (g.cells[i] !== SOLID) throw new Error(`${tag}: ring cell ${x},${y} not SOLID`); continue; }
    if (g.cells[i] !== FLOOR) continue;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    const px = (x + 0.5) * CELL, pz = (y + 0.5) * CELL;
    if (!B.walk!.some(r => inR(r, px, pz))) throw new Error(`${tag}: FLOOR cell ${x},${y} outside the walk union`);
  }
  expect([x0 * CELL, y0 * CELL, (x1 + 1) * CELL, (y1 + 1) * CELL], tag).toEqual([B.edge.x0, B.edge.z0, B.edge.x1, B.edge.z1]);
  const verge = (S.lots ?? []).filter(l => l.label === 'Rubble verge');
  expect(verge.length, tag).toBeGreaterThan(0);
  for (const l of verge) expect(l.use, tag).toBe('rubble');
}

describe('surface military base: the compound of every v3 district (three seeds per host, every side)', () => {
  const sides = new Set<string>();
  for (const [host, seed] of CASES) {
    it(`${host} seed ${seed}`, () => {
      const L = v3(host, seed);
      sides.add(L.surface!.base!.side);
      checkBase(L, `${host} ${seed} (${L.surface!.base!.side})`);
    }, 120_000);
  }
  it('the cases cover every base side', () => expect([...sides].sort()).toEqual(['E', 'N', 'S', 'W']));
});

describe('surface military base: versions, determinism and the numbers', () => {
  it('deterministic: the same seed builds the same v3 district', () => {
    expect(digest(v3('subway', 6))).toBe(digest(v3('subway', 6)));
  }, 120_000);

  it('districtVersion 2 given = absent (byte-identical v2; no base)', () => {
    const a = generateSurfaceDistrict('mall', {levelSeed: 5, surfaceVersion: 2, districtVersion: 2});
    expect(a.surface!.v).toBe(2);
    expect(a.surface!.base).toBeUndefined();
    expect(a.surface!.boundary!.lobes).toBeUndefined();
    expect(digest(a)).toBe(digest(generateSurfaceDistrict('mall', {levelSeed: 5, surfaceVersion: 2})));
  }, 120_000);

  it('the v3 numbers against v2: more ground, content and enemies; the grid grown on one side only', () => {
    for (const [host, seed] of [['subway', 6], ['office', 4], ['mall', 2]] as const) {
      const a = generateSurfaceDistrict(host, {levelSeed: seed, surfaceVersion: 2});
      const s2 = structuredClone(SURFACE_GEN_STATS);
      const b = v3(host, seed);
      const s3 = structuredClone(SURFACE_GEN_STATS);
      const side = b.surface!.base!.side, ns = side === 'N' || side === 'S';
      console.log(`${host} ${seed} side ${side}: grid ${s2.w}x${s2.h} -> ${s3.w}x${s3.h}, ms ${s2.ms} -> ${s3.ms}, areas ${s2.areas} -> ${s3.areas}, ` +
        `props ${s2.props} -> ${s3.props}, gridBytes ${s2.gridBytes} -> ${s3.gridBytes}, zombies ${a.zombies.length} -> ${b.zombies.length}, pickups ${a.pickups.length} -> ${b.pickups.length}`);
      expect(ns ? s3.w : s3.h, `${host} ${seed}: the lateral size kept`).toBe(ns ? s2.w : s2.h);
      expect(ns ? s3.h : s3.w, `${host} ${seed}: grown on the base side`).toBeGreaterThan(ns ? s2.h : s2.w);
      expect((s3.w * s3.h) / (s2.w * s2.h), `${host} ${seed}: bounded growth`).toBeLessThan(1.6);
      expect(s3.areas).toBeGreaterThan(s2.areas);
      expect(s3.props).toBeGreaterThan(s2.props);
      expect(b.zombies.length).toBeGreaterThan(a.zombies.length);
      expect(b.pickups.length).toBeGreaterThan(a.pickups.length);
      // the city content is v2's: the same streets (plus the base road), blocks, enterables and name
      const A = a.surface!, Bs = b.surface!;
      expect(Bs.name).toBe(A.name);
      expect(Bs.blocks.length).toBe(A.blocks.length);
      expect(Bs.streets.slice(0, A.streets.length).map(s => s.name)).toEqual(A.streets.map(s => s.name));
      expect(Bs.streets.length).toBe(A.streets.length + 1);
      expect(Bs.buildings.filter(q => q.kind !== 'military').length).toBe(A.buildings.length);
    }
  }, 300_000);
});
