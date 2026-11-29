// Task studio-surface-run-opus-rebuild-20261116-020827-01 (lane LOOK): THE DISTRICT'S SURROUNDINGS — what stands beyond the cordon (the
// playable boundary GEN places: a SOLID ring round `surface.extent`), so the edge reads CLOSED and the city goes on into the murk:
//  - BERMS: rubble mounds heaped against the outside of the cordon wall (the Office kit's rubble pile, scaled up; their crests show
//    over the wall's coping); where a street runs into the cordon the wall itself is a steel-plate barricade (arch.ts);
//  - COLLAPSED BLOCKS just beyond: low ruins sunk into their own rubble (the Reactor's ruined-city kit + the Office ruins);
//  - THE FAR CITY: tall ruined towers / apartments fading into the fog (fewer, bigger silhouettes: no LODs exist).
// Reuses only delivered, approved models (world/reactor/surfaceKit.ts SURFACE_KIT entries: Meshy maps kept; no new art). PURE (no
// three.js): placements + a triangle budget; the runtime (look.ts) instances them per sector. Deterministic from the district seed.
//
// Task studio-surface-run-field-followup-20261116-211729-01 (lane FOG): a VERSION-2 district has no cordon wall — its fog-pressure
// boundary (surface.boundary) ends the walkable ground at `edge` inside a thin undrawn last-resort ring. These surroundings are the
// FILLER that hides that finite edge: the same bands and budgets, measured from the ring's outside instead of the extent (pulled in
// over the old cordon band and the padding), the berms' near foot at the ring (never poking into the walkable apron), the collapsed
// blocks and the far city behind — all deep inside the thick outer fog (pressure > 1: nothing survives that long out there).
//
// Task studio-surface-military-base-20261128-204709-01 (lane LOOK): a VERSION-3 district's walkable ground is IRREGULAR — the union of
// rects (surface.boundary.walk: the v2 edge, the access road's corridor and the base compound, each grown by the v2 reach); the cells
// outside it, the SOLID pockets beside the base lobe and the road included, are the undrawn last-resort fill. The surroundings stand round
// that UNION: the berms line its exposed outline (every walk rect's sides minus where another rect continues the ground), the collapsed
// blocks / far city fill the cells by their distance to the union (the pockets too), nothing reaching onto walkable ground; the ground
// ring is the big square minus the union (farGroundRects). Without `walk` (v1 / v2) every draw and placement is exactly as before.

import type {SRect, SurfaceInfo} from '../../gen/surface/surfaceTypes';
import {mulberry32} from '../../core/rng';
import {SURFACE_KIT, type SurfaceKitEntry} from '../reactor/surfaceKit';
import {CELL} from '../../gen/grid';
import {FOG_BOUNDARY} from '../../gen/surface/fogFiller';

/** (lane FOG) A v2 district's last-resort SOLID ring beyond the walkable edge (m). */
const FOG_RING_M = FOG_BOUNDARY.band * CELL;

export type FarBand = 'berm' | 'collapsed' | 'far';

export interface FarPlacement {
  /** SURFACE_KIT entry id and its lazy-library key. */
  entry: string; key: string;
  x: number; y: number; z: number; yaw: number; s: number;
  band: FarBand;
  /** Sector round the district centre (instancing / frustum culling). */
  sector: number;
}

export interface FarCityPlan {
  extent: SRect;
  centre: {x: number; z: number};
  placements: FarPlacement[];
  /** The ground ring's outer radius (m from the centre). */
  groundR: number;
  tris: number;
  stats: Record<string, number>;
}

/** Bands (m outside the extent), spacing, triangle budgets. */
export const FAR_CITY = {
  sectors: 8,
  // berms: the step is the closest spacing; each cordon side gets a quarter of the budget and spreads it evenly (a
  // long side gets wider gaps, never a bare side); piles scaled to show above the 3.4 m cordon wall
  berm: {from: 1.5, to: 9, step: 12, scale: [2.6, 3.6] as const, sink: 0.22, tris: 480_000},
  collapsed: {from: 18, to: 62, cell: 30, fill: 0.55, sinkMin: 0.12, sinkMax: 0.4, tris: 380_000},
  far: {from: 64, to: 230, cell: 52, fill: 0.34, tris: 420_000},
  /** The ground ring reaches past the fog's cull distance. */
  groundR: 360,
  /**
   * (v3) The least reach of the ground square past the walkable ground's bounding box (m): a v3 district is larger on its base side —
   * its square grows to keep v2's reach past the edge (360 - a v2 edge's ~274 m half size).
   */
  groundPast: 86,
} as const;

const BERM_IDS = ['rubblePile'];
const COLLAPSED_IDS = ['cityStorefronts', 'cityGarage', 'cityApartment', 'ruinedMidrise'];
const FAR_IDS = ['cityHighrise', 'ruinedTower', 'cityApartment', 'ruinedMidrise'];

/** Every lazy-library key the surroundings may use (game.ts sectionModelKeys). */
export const FAR_CITY_KEYS: readonly string[] = [...new Set([...BERM_IDS, ...COLLAPSED_IDS, ...FAR_IDS].map(id => SURFACE_KIT.find(e => e.id === id)?.key).filter((k): k is string => !!k))];

export const sectorOf = (cx: number, cz: number, x: number, z: number, n: number = FAR_CITY.sectors): number => {
  const a = Math.atan2(z - cz, x - cx);
  return Math.min(n - 1, Math.max(0, Math.floor(((a + Math.PI) / (Math.PI * 2)) * n)));
};

/**
 * (lane FOG) The rect the surroundings stand round: the extent inside the cordon wall (v1), or a v2 district's whole grid — the walkable
 * edge plus its last-resort ring (gen/surface/fogFiller.ts FOG_BOUNDARY.band) — so nothing of it stands on the walkable ground.
 */
export function farCityRect(S: SurfaceInfo): SRect {
  const b = S.boundary;
  if (!b) return S.extent;
  const r = FOG_RING_M;
  return {x0: b.edge.x0 - r, z0: b.edge.z0 - r, x1: b.edge.x1 + r, z1: b.edge.z1 + r};
}

/** Distance from (x, z) to the rect (0 inside). */
const outside = (r: SRect, x: number, z: number) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

/**
 * (v3, task studio-surface-military-base-20261128-204709-01, lane LOOK) The rects the surroundings stand round when the walkable ground
 * is a union (surface.boundary.walk): each walk rect grown by the last-resort ring. Null without `walk` (v1 / v2: farCityRect alone).
 */
export function farWalkRects(S: SurfaceInfo): SRect[] | null {
  const w = S.boundary?.walk;
  if (!w?.length) return null;
  const r = FOG_RING_M;
  return w.map(q => ({x0: q.x0 - r, z0: q.z0 - r, x1: q.x1 + r, z1: q.z1 + r}));
}

/** (v3) Distance from (x, z) to a union of rects (0 inside any: the nearest rect decides). */
export function outsideUnion(rs: readonly SRect[], x: number, z: number): number {
  let d = Infinity;
  for (const r of rs) { d = Math.min(d, outside(r, x, z)); if (d <= 0) return 0; }
  return d;
}

/** (v3) The point of a union of rects nearest (x, z) (itself inside). */
function nearestInUnion(rs: readonly SRect[], x: number, z: number): {x: number; z: number} {
  let best = {x, z}, d = Infinity;
  for (const r of rs) {
    const nx = Math.min(r.x1, Math.max(r.x0, x)), nz = Math.min(r.z1, Math.max(r.z0, z)), q = Math.hypot(nx - x, nz - z);
    if (q < d) { d = q; best = {x: nx, z: nz}; }
  }
  return best;
}

/** (v3) One exposed stretch of a union's outline: start (x, z), unit direction along it, outward unit normal, length. */
export interface OutlineRun { sx: number; sz: number; dx: number; dz: number; ox: number; oz: number; len: number }

/**
 * (v3) The exposed outline of a union of axis rects: every rect side (v2's order: N, E, S, W, each clockwise seen from above) minus the
 * stretches where another rect continues the ground just outside it (or buries the side). Runs shorter than `minLen` drop out.
 */
export function unionOutline(rs: readonly SRect[], minLen = 0.5): OutlineRun[] {
  const out: OutlineRun[] = [], eps = 1e-6;
  rs.forEach((r, k) => {
    // [start x, z, dir x, z, outward x, z]; the side's fixed coordinate and its span along the axis
    const sides: [number, number, number, number, number, number][] = [
      [r.x0, r.z0, 1, 0, 0, -1], [r.x1, r.z0, 0, 1, 1, 0], [r.x1, r.z1, -1, 0, 0, 1], [r.x0, r.z1, 0, -1, -1, 0],
    ];
    for (const [sx, sz, dx, dz, ox, oz] of sides) {
      const alongX = dx !== 0, lo = alongX ? r.x0 : r.z0, hi = alongX ? r.x1 : r.z1;
      // the side line's fixed coordinate just outside / just inside it: covered where another rect holds the ground just outside, or
      // (a side two rects share, the same way round) where an EARLIER rect holds it just inside — the earlier one draws it, once
      const side = alongX ? sz : sx, o = alongX ? oz : ox, pOut = side + o * eps, pIn = side - o * eps;
      const cover: [number, number][] = [];
      rs.forEach((q, j) => {
        if (j === k) return;
        const [f0, f1, a0, a1] = alongX ? [q.z0, q.z1, q.x0, q.x1] : [q.x0, q.x1, q.z0, q.z1];
        const held = (pOut > f0 && pOut < f1) || (j < k && pIn > f0 && pIn < f1);
        if (held && a1 > lo && a0 < hi) cover.push([Math.max(lo, a0), Math.min(hi, a1)]);
      });
      cover.sort((a, b) => a[0] - b[0]);
      // the uncovered stretches of [lo, hi], walked in the side's own direction (s from its start corner)
      const free: [number, number][] = [];
      let at = lo;
      for (const [a, b] of cover) { if (a > at) free.push([at, a]); at = Math.max(at, b); }
      if (at < hi) free.push([at, hi]);
      const dir = alongX ? dx : dz;
      const runs = free.filter(([a, b]) => b - a >= minLen).map(([a, b]) => (dir > 0 ? [a, b] : [b, a]) as [number, number]);
      if (dir < 0) runs.reverse();
      for (const [a, b] of runs) {
        const len = Math.abs(b - a);
        out.push(alongX ? {sx: a, sz, dx, dz, ox, oz, len} : {sx, sz: a, dx, dz, ox, oz, len});
      }
    }
  });
  return out;
}

/**
 * The ground ring's rects (world m, at the ring's height under the walkable ground): the plan's square (radius `far.groundR` round its
 * centre) minus the walkable ground — v1: the extent; v2: the boundary's edge (the same four rects, in the same order, as ever); v3: the
 * UNION of the walk rects (the SOLID pockets beside the base lobe / road are ground too: no void shows past the last-resort fill).
 */
export function farGroundRects(S: SurfaceInfo, far: Pick<FarCityPlan, 'groundR' | 'centre'>): SRect[] {
  const R = far.groundR, cx = far.centre.x, cz = far.centre.z;
  const O = {x0: cx - R, z0: cz - R, x1: cx + R, z1: cz + R};
  const walk = S.boundary?.walk;
  if (!walk?.length) {
    const E = S.boundary?.edge ?? S.extent;
    return [{x0: O.x0, z0: O.z0, x1: O.x1, z1: E.z0}, {x0: O.x0, z0: E.z1, x1: O.x1, z1: O.z1}, {x0: O.x0, z0: E.z0, x1: E.x0, z1: E.z1}, {x0: E.x1, z0: E.z0, x1: O.x1, z1: E.z1}];
  }
  // coordinate compression over the square: a cell is walkable when its centre lies in a walk rect; the rest merged in row runs, runs
  // of equal span merged down the rows
  const clampX = (v: number) => Math.min(O.x1, Math.max(O.x0, v)), clampZ = (v: number) => Math.min(O.z1, Math.max(O.z0, v));
  const xs = [...new Set([O.x0, O.x1, ...walk.flatMap(r => [clampX(r.x0), clampX(r.x1)])])].sort((a, b) => a - b);
  const zs = [...new Set([O.z0, O.z1, ...walk.flatMap(r => [clampZ(r.z0), clampZ(r.z1)])])].sort((a, b) => a - b);
  const inWalk = (x: number, z: number) => walk.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  const out: SRect[] = [];
  let open: SRect[] = [];
  for (let j = 0; j + 1 < zs.length; j++) {
    const z0 = zs[j], z1 = zs[j + 1], zm = (z0 + z1) / 2, row: [number, number][] = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      if (inWalk((xs[i] + xs[i + 1]) / 2, zm)) continue;
      const l = row[row.length - 1];
      if (l && l[1] === xs[i]) l[1] = xs[i + 1]; else row.push([xs[i], xs[i + 1]]);
    }
    const next: SRect[] = [];
    for (const [a, b] of row) {
      const k = open.findIndex(r => r.x0 === a && r.x1 === b && r.z1 === z0);
      if (k >= 0) { open[k].z1 = z1; next.push(open[k]); open.splice(k, 1); } else next.push({x0: a, z0, x1: b, z1});
    }
    out.push(...open);
    open = next;
  }
  out.push(...open);
  return out.filter(r => r.x1 > r.x0 && r.z1 > r.z0);
}

/**
 * The surroundings of a district. `available(key)`: the model is delivered and loaded (undelivered entries drop out; an empty band
 * keeps its ground).
 */
export function farCityPlan(S: SurfaceInfo, available: (key: string) => boolean = () => true, kit: readonly SurfaceKitEntry[] = SURFACE_KIT): FarCityPlan {
  const E = farCityRect(S), cx = (E.x0 + E.x1) / 2, cz = (E.z0 + E.z1) / 2;
  const v2 = !!S.boundary;
  // (v3) the walkable ground is a union: every distance is to it (null: v1 / v2, the one rect E exactly as before)
  const U = farWalkRects(S);
  const dist = U ? (x: number, z: number) => outsideUnion(U, x, z) : (x: number, z: number) => outside(E, x, z);
  // (v3) the union's exposed outline, and the budgets grown with it (as dense as round v2's edge — walk[0], GEN's v2 rect — never
  // thinner for being longer; instanced per model part: no extra draw)
  const outline = U ? unionOutline(U) : [];
  const k3 = U ? Math.max(1, outline.reduce((t, q) => t + q.len, 0) / (2 * (U[0].x1 - U[0].x0 + U[0].z1 - U[0].z0))) : 1;
  const rng = mulberry32(((S.seed >>> 0) ^ 0x5f3759df) >>> 0 || 1);
  const byId = new Map(kit.map(e => [e.id, e]));
  const ok = (ids: readonly string[]) => ids.map(id => byId.get(id)).filter((e): e is SurfaceKitEntry => !!e && available(e.key));
  const placements: FarPlacement[] = [];
  const stats: Record<string, number> = {berm: 0, collapsed: 0, far: 0, skipped: 0};
  let tris = 0;
  const add = (e: SurfaceKitEntry, band: FarBand, x: number, y: number, z: number, yaw: number, s: number, budget: {left: number}): boolean => {
    if (e.tris > budget.left) { stats.skipped++; return false; }
    budget.left -= e.tris;
    tris += e.tris;
    placements.push({entry: e.id, key: e.key, x, y, z, yaw, s, band, sector: sectorOf(cx, cz, x, z)});
    stats[band]++;
    return true;
  };
  // --- berms: mounds along the outside of each cordon side ---
  const berm = ok(BERM_IDS), B = FAR_CITY.berm;
  if (berm.length && U) {
    // (v3) along the union's exposed outline, one spacing for all of it from one budget (a short run between two rects gets its pile)
    const avg = berm.reduce((a, e) => a + e.tris, 0) / berm.length, runs = outline, bb = {left: B.tris * k3};
    const total = runs.reduce((a, q) => a + q.len, 0), step = Math.max(B.step, (total / Math.max(1, Math.floor(bb.left / avg))) * 1.1);
    for (const q of runs) {
      for (let s = Math.min(step * 0.5, q.len * 0.5); s < q.len; s += step * (0.8 + rng() * 0.4)) {
        const e = berm[Math.floor(rng() * berm.length)];
        const d0 = B.from + rng() * (B.to - B.from), sc = B.scale[0] + rng() * (B.scale[1] - B.scale[0]);
        // the near foot at the ring, whatever its yaw (as v2); at a concave corner of the union a pile reaching in over the other
        // rect's ground is left out
        const r = 0.5 * Math.hypot(e.dims[0], e.dims[2]) * sc, d = d0 - B.from + r;
        const x = q.sx + q.dx * s + q.ox * d, z = q.sz + q.dz * s + q.oz * d, yaw = rng() * Math.PI * 2;
        if (outsideUnion(U, x, z) < r - 1e-6) { stats.skipped++; continue; }
        add(e, 'berm', x, -B.sink * e.dims[1] * sc, z, yaw, sc, bb);
      }
    }
  } else if (berm.length) {
    const avg = berm.reduce((a, e) => a + e.tris, 0) / berm.length;
    const sides: [number, number, number, number, number, number][] = [
      // start x / z, direction x / z, outward x / z
      [E.x0, E.z0, 1, 0, 0, -1], [E.x1, E.z0, 0, 1, 1, 0], [E.x1, E.z1, -1, 0, 0, 1], [E.x0, E.z1, 0, -1, -1, 0],
    ];
    for (const [sx, sz, dx, dz, ox, oz] of sides) {
      const len = Math.abs(dx) ? E.x1 - E.x0 : E.z1 - E.z0, bb = {left: B.tris / 4};
      const step = Math.max(B.step, (len / Math.max(1, Math.floor(bb.left / avg))) * 1.1);
      for (let s = step * 0.5; s < len; s += step * (0.8 + rng() * 0.4)) {
        const e = berm[Math.floor(rng() * berm.length)];
        const d0 = B.from + rng() * (B.to - B.from), sc = B.scale[0] + rng() * (B.scale[1] - B.scale[0]);
        // (lane FOG) v2: the pile's near foot at the last-resort ring, whatever its yaw (its footprint's half diagonal: no wall hides a
        // pile poking into the walkable apron)
        const d = v2 ? d0 - B.from + 0.5 * Math.hypot(e.dims[0], e.dims[2]) * sc : d0;
        add(e, 'berm', sx + dx * s + ox * d, -B.sink * e.dims[1] * sc, sz + dz * s + oz * d, rng() * Math.PI * 2, sc, bb);
      }
    }
  }
  // --- the collapsed and far rings: jittered cells round the extent, filled by chance ---
  const ring = (band: 'collapsed' | 'far', ids: readonly string[]) => {
    const R = FAR_CITY[band], list = ok(ids), bud = {left: R.tris * k3};
    if (!list.length) return;
    const x0 = E.x0 - R.to, z0 = E.z0 - R.to, x1 = E.x1 + R.to, z1 = E.z1 + R.to;
    const cells: [number, number][] = [];
    for (let z = z0; z < z1; z += R.cell) for (let x = x0; x < x1; x += R.cell) {
      const px = x + R.cell * (0.25 + rng() * 0.5), pz = z + R.cell * (0.25 + rng() * 0.5), d = dist(px, pz);
      if (d >= R.from && d <= R.to) cells.push([px, pz]);
    }
    // nearest first (the budget favours what is seen clearest), a seeded shuffle within distance bands
    cells.sort((a, b) => Math.floor(dist(a[0], a[1]) / 20) - Math.floor(dist(b[0], b[1]) / 20) || rng() - 0.5);
    for (const [px, pz] of cells) {
      if (rng() > R.fill) continue;
      // tall pieces further out (the skyline), low ones near the cordon
      const d = dist(px, pz), far = (d - R.from) / Math.max(1, R.to - R.from);
      const w = list.map(e => (band === 'far' ? e.dims[1] * (0.4 + far) : 1 / (1 + e.dims[1] / 20)));
      let t = rng() * w.reduce((a, b) => a + b, 0), e = list[0];
      for (let k = 0; k < list.length; k++) { t -= w[k]; if (t <= 0) { e = list[k]; break; } }
      const sc = e.scale[0] + rng() * (e.scale[1] - e.scale[0]);
      // collapsed: sunk into its own rubble; far: grounded (fog hides the base)
      const sink = band === 'collapsed' ? FAR_CITY.collapsed.sinkMin + rng() * (FAR_CITY.collapsed.sinkMax - FAR_CITY.collapsed.sinkMin) : 0;
      // front toward the district (a facade, not a back, faces the player), jittered
      // (v3: toward the nearest walkable ground — a pocket's piece faces the road / compound beside it, not the bbox's centre)
      const to = U ? nearestInUnion(U, px, pz) : {x: cx, z: cz};
      const yaw = Math.atan2(to.x - px, to.z - pz) + (e.front === 1 ? 0 : Math.PI) + (rng() - 0.5) * 0.5;
      // (v3) nothing reaches onto the walkable ground (its footprint's half diagonal, whatever its yaw)
      if (U && d < 0.5 * Math.hypot(e.dims[0], e.dims[2]) * sc) { stats.skipped++; continue; }
      if (!add(e, band, px, -sink * e.dims[1] * sc, pz, yaw, sc, bud)) continue;
      if (band === 'collapsed' && berm.length && rng() < 0.6) {
        const r = berm[0], a = rng() * Math.PI * 2, rr = Math.max(e.dims[0], e.dims[2]) * sc * 0.45;
        const qx = px + Math.cos(a) * rr, qz = pz + Math.sin(a) * rr, qyaw = rng() * Math.PI * 2, qs = 1.6 + rng() * 1.4;
        // (lane FOG) v2: a side pile that would reach in over the walkable apron is left out (the same draws: v1 exactly as before)
        if (!v2 || dist(qx, qz) >= 0.5 * Math.hypot(r.dims[0], r.dims[2]) * qs) add(r, 'collapsed', qx, -0.25 * r.dims[1], qz, qyaw, qs, bud);
      }
    }
  };
  ring('collapsed', COLLAPSED_IDS);
  ring('far', FAR_IDS);
  // (v3) the ground square keeps v2's reach past the larger walkable ground (v1 / v2: groundR exactly)
  const groundR = U ? Math.max(FAR_CITY.groundR, Math.max(E.x1 - E.x0, E.z1 - E.z0) / 2 + FAR_CITY.groundPast) : FAR_CITY.groundR;
  return {extent: E, centre: {x: cx, z: cz}, placements, groundR, tris, stats};
}
