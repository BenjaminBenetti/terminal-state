// Task studio-surface-military-base-20261128-204709-01 (lane LOOK): THE IRREGULAR EDGE. A version-3 district's walkable ground is a UNION
// of rects (surface.boundary.walk: the v2 edge, the access road's corridor and the base compound, each grown by the v2 reach); cells
// outside it are the undrawn last-resort SOLID fill. The surroundings (world/surface/lookCity.ts) stand round that union — the berms along
// its exposed outline, the collapsed blocks / far city by their distance to it, the SOLID pockets beside the base lobe and road included —
// nothing reaching onto walkable ground; the ground ring (farGroundRects) is the square minus the union, so no void shows. A SOLID cell of
// no building inside a walk rect is drawn debris (archPlan), never an invisible wall. Without `walk` (v1 / v2) everything is exactly as
// before: the plans' digests below were taken from the code before this change.
// GEN's v3 district is built in parallel (its own pins are GEN's): the v3 boundary here is GEN's shape (gen/surface/baseSite.ts
// planBaseSite: walk = [the v2 edge, the corridor + reach, the compound + band + reach], edge = their bounding box) laid on a real v2
// district.
import {describe, expect, it} from 'vitest';
import {createHash} from 'node:crypto';
import {LEVELS} from '../src/levels/registry';
import {SOLID} from '../src/gen/grid';
import type {StationLayout} from '../src/gen/stationTypes';
import type {SRect, SurfaceBoundary, SurfaceInfo} from '../src/gen/surface/surfaceTypes';
import {FOG_BOUNDARY} from '../src/gen/surface/fogFiller';
import {CELL} from '../src/gen/grid';
import {FAR_CITY, farCityPlan, farGroundRects, farWalkRects, outsideUnion, unionOutline} from '../src/world/surface/lookCity';
import {OWNER, surfaceLookPlan} from '../src/world/surface/archPlan';
import {SURFACE_KIT} from '../src/world/reactor/surfaceKit';

const cache = new Map<string, StationLayout>();
const gen = (seed: number, v: 1 | 2): StationLayout => {
  const k = `${seed}:${v}`;
  let L = cache.get(k);
  if (!L) cache.set(k, (L = LEVELS.subway.generate('surface', {levelSeed: seed, surfaceVersion: v})));
  return L;
};
const digest = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const grow = (r: SRect, d: number): SRect => ({x0: r.x0 - d, z0: r.z0 - d, x1: r.x1 + d, z1: r.z1 + d});
const inRect = (r: SRect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
const halfDiag = (id: string, s: number) => { const e = SURFACE_KIT.find(q => q.id === id)!; return 0.5 * Math.hypot(e.dims[0], e.dims[2]) * s; };

/** GEN's v3 shape (side E) on a real v2 district: the road corridor out of the clear rect to the compound, the compound + its 12 m band. */
function v3Of(S: SurfaceInfo): SurfaceInfo {
  const b = S.boundary!, R = FOG_BOUNDARY.ramp + FOG_BOUNDARY.margin, ext = S.extent, mz = (ext.z0 + ext.z1) / 2;
  const corridor = {x0: b.clear.x1 - 1, x1: ext.x1 + 60, z0: mz - 14, z1: mz + 14};
  const lobe = grow({x0: ext.x1 + 60, x1: ext.x1 + 210, z0: mz - 110, z1: mz + 110}, 12);
  const inner = {x0: b.edge.x0, z0: b.edge.z0, x1: lobe.x1 + R, z1: b.edge.z1};
  const clampR = (r: SRect): SRect => ({x0: Math.max(r.x0, inner.x0), z0: Math.max(r.z0, inner.z0), x1: Math.min(r.x1, inner.x1), z1: Math.min(r.z1, inner.z1)});
  const walk = [b.edge, grow(corridor, R), grow(lobe, R)].map(clampR);
  const edge = {x0: Math.min(...walk.map(r => r.x0)), z0: Math.min(...walk.map(r => r.z0)), x1: Math.max(...walk.map(r => r.x1)), z1: Math.max(...walk.map(r => r.z1))};
  const boundary: SurfaceBoundary = {...b, edge, lobes: [corridor, lobe], walk};
  return {...S, boundary};
}

describe('irregular edge: v1 / v2 exactly as before', () => {
  it('the surroundings plans are the pre-change ones (digests), the ground ring the same four rects', () => {
    // (digests of farCityPlan before this change, all delivered)
    const PINS: [number, 1 | 2, string][] = [[93, 1, '36d6462fbf0d127d'], [93, 2, 'dab4a439f33c022b'], [11, 2, '2f8dfeabccd44d3b']];
    for (const [seed, v, pin] of PINS) {
      const S = gen(seed, v).surface!, far = farCityPlan(S);
      expect(digest(far), `seed ${seed} v${v}`).toBe(pin);
      expect(farWalkRects(S)).toBeNull();
      expect(far.groundR).toBe(FAR_CITY.groundR);
      const E = S.boundary?.edge ?? S.extent, R = far.groundR, O = {x0: far.centre.x - R, z0: far.centre.z - R, x1: far.centre.x + R, z1: far.centre.z + R};
      expect(farGroundRects(S, far)).toEqual([{x0: O.x0, z0: O.z0, x1: O.x1, z1: E.z0}, {x0: O.x0, z0: E.z1, x1: O.x1, z1: O.z1},
        {x0: O.x0, z0: E.z0, x1: E.x0, z1: E.z1}, {x0: E.x1, z0: E.z0, x1: O.x1, z1: E.z1}]);
    }
  });
});

describe('irregular edge: the union\'s outline', () => {
  it('a T of rects: the exposed sides only, a shared side once, the length the union\'s perimeter', () => {
    const A = {x0: 0, z0: 0, x1: 100, z1: 100}, B = {x0: 100, z0: 30, x1: 160, z1: 70}, C = {x0: 0, z0: 0, x1: 40, z1: 50};
    const runs = unionOutline([A, B, C]);
    const len = runs.reduce((t, q) => t + q.len, 0);
    expect(len).toBeCloseTo(400 - 40 + 40 + 2 * 60, 9); // A's perimeter minus the 40 m B covers, + B's three exposed sides; C inside A: nothing
    // every run lies on the union's boundary: just outside it is outside every rect, just inside it inside one
    for (const q of runs) for (const t of [0.1, 0.5, 0.9]) {
      const x = q.sx + q.dx * q.len * t, z = q.sz + q.dz * q.len * t;
      expect([A, B, C].some(r => inRect(r, x + q.ox * 1e-3, z + q.oz * 1e-3))).toBe(false);
      expect([A, B, C].some(r => inRect(r, x - q.ox * 1e-3, z - q.oz * 1e-3))).toBe(true);
    }
    // one rect: its four sides in v2's order (N, E, S, W)
    expect(unionOutline([A]).map(q => [q.sx, q.sz, q.dx, q.dz, q.ox, q.oz, q.len])).toEqual([[0, 0, 1, 0, 0, -1, 100], [100, 0, 0, 1, 1, 0, 100], [100, 100, -1, 0, 0, 1, 100], [0, 100, 0, -1, -1, 0, 100]]);
  });
});

describe('irregular edge: a v3 district\'s surroundings stand round the walk union', () => {
  for (const seed of [93, 11]) {
    it(`seed ${seed}: nothing on walkable ground, the pockets filled, no void, the square past the larger ground`, () => {
      const S = v3Of(gen(seed, 2).surface!), b = S.boundary!, far = farCityPlan(S), U = farWalkRects(S)!;
      expect(U.length).toBe(3);
      // every piece's footprint (its half diagonal, any yaw) stays off the walkable ground and its last-resort ring
      for (const p of far.placements) expect(outsideUnion(U, p.x, p.z), `${p.band} ${p.entry} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBeGreaterThanOrEqual(halfDiag(p.entry, p.s) - 1e-6);
      expect(far.stats.berm).toBeGreaterThan(60);
      expect(far.stats.collapsed).toBeGreaterThan(30);
      expect(far.stats.far).toBeGreaterThan(20);
      // the berms line the WHOLE exposed outline: every run of 20 m+ has piles along it, none further apart than ~2 spacings
      const runs = unionOutline(U);
      const berms = far.placements.filter(p => p.band === 'berm');
      for (const q of runs.filter(r => r.len >= 20)) {
        const along = berms.map(p => ({s: (p.x - q.sx) * q.dx + (p.z - q.sz) * q.dz, o: (p.x - q.sx) * q.ox + (p.z - q.sz) * q.oz}))
          .filter(a => a.s > -2 && a.s < q.len + 2 && a.o > 0 && a.o < FAR_CITY.berm.to + 12).map(a => a.s).sort((x, y) => x - y);
        expect(along.length, `run at ${q.sx},${q.sz} len ${q.len.toFixed(0)}`).toBeGreaterThan(0);
        const gaps = [along[0], ...along.slice(1).map((s, i) => s - along[i]), q.len - along[along.length - 1]];
        expect(Math.max(...gaps), `run at ${q.sx},${q.sz}`).toBeLessThan(90);
      }
      // the SOLID pockets beside the base lobe (inside the walk's bounding box, outside every walk rect) are lined and ground
      const pocket = (x: number, z: number) => inRect(b.edge, x, z) && !b.walk!.some(r => inRect(r, x, z));
      let pocketArea = 0;
      for (let z = b.edge.z0 + 0.37; z < b.edge.z1; z += 4) for (let x = b.edge.x0 + 0.37; x < b.edge.x1; x += 4) if (pocket(x, z)) pocketArea += 16;
      expect(pocketArea).toBeGreaterThan(20_000);
      const inPocket = far.placements.filter(p => pocket(p.x, p.z));
      expect(inPocket.filter(p => p.band === 'berm').length).toBeGreaterThan(10);
      // the ground: exactly the square minus the union (every sampled point is walkable ground XOR ring ground: no void, no double)
      const G = farGroundRects(S, far), R = far.groundR, c = far.centre;
      for (let z = c.z - R + 0.37; z < c.z + R; z += 3) for (let x = c.x - R + 0.37; x < c.x + R; x += 3) {
        const walk = b.walk!.some(r => inRect(r, x, z)), ring = G.filter(r => inRect(r, x, z)).length;
        expect(ring, `ground at ${x.toFixed(1)},${z.toFixed(1)}`).toBe(walk ? 0 : 1);
      }
      expect(G.length).toBeLessThan(16);
      // the square keeps v2's reach past the larger ground; the pieces still within the budgets grown with the outline
      expect(R).toBeGreaterThanOrEqual(Math.max(b.edge.x1 - b.edge.x0, b.edge.z1 - b.edge.z0) / 2 + FAR_CITY.groundPast - 1);
      expect(far.tris).toBeLessThan((FAR_CITY.berm.tris + FAR_CITY.collapsed.tris + FAR_CITY.far.tris) * 1.5);
      // a pocket's collapsed / far building faces the walkable ground beside it (its front toward the nearest union point, ± the jitter;
      // the rubble piles heaped beside them lie any way round)
      const facing = inPocket.filter(q => q.band !== 'berm' && q.entry !== 'rubblePile');
      expect(facing.length).toBeGreaterThan(0);
      for (const p of facing) {
        const e = SURFACE_KIT.find(q => q.id === p.entry)!, f = p.yaw - (e.front === 1 ? 0 : Math.PI);
        let best = Infinity, nx = 0, nz = 0;
        for (const r of U) { const qx = Math.min(r.x1, Math.max(r.x0, p.x)), qz = Math.min(r.z1, Math.max(r.z0, p.z)), d = Math.hypot(qx - p.x, qz - p.z); if (d < best) { best = d; nx = qx; nz = qz; } }
        const want = Math.atan2(nx - p.x, nz - p.z), dif = Math.atan2(Math.sin(f - want), Math.cos(f - want));
        expect(Math.abs(dif)).toBeLessThanOrEqual(0.25 + 1e-9);
      }
    });
  }

  it('a SOLID cell of no building inside a walk rect is drawn debris (no invisible wall); outside every walk rect the undrawn fill', () => {
    const L = gen(93, 2), S = L.surface!, g = L.grid, W = g.w;
    // walk rects over a stretch of the v2 last-resort ring on both W and E sides (z 100..200): those ring cells are walkable ground now
    const b = S.boundary!, extra = {x0: b.edge.x0 - 5, z0: 100, x1: b.edge.x1 + 5, z1: 200};
    const L3 = {...L, surface: {...S, boundary: {...b, walk: [b.edge, extra]}}} as StationLayout;
    const p2 = surfaceLookPlan(L)!, p3 = surfaceLookPlan(L3)!;
    let debris = 0, cordon = 0, same = 0;
    for (let i = 0; i < g.w * g.h; i++) {
      if (g.cells[i] !== SOLID || p2.owner[i] !== OWNER.cordon) { expect(p3.owner[i]).toBe(p2.owner[i]); continue; }
      const x = (i % W + 0.5) * CELL, z = (Math.floor(i / W) + 0.5) * CELL;
      if (inRect(extra, x, z)) { expect(p3.owner[i]).toBe(OWNER.debris); debris++; } else { expect(p3.owner[i]).toBe(OWNER.cordon); cordon++; }
      same++;
    }
    expect(debris).toBeGreaterThan(100);
    expect(cordon).toBeGreaterThan(debris);
    expect(same).toBe(debris + cordon);
  });
});
