// Task studio-surface-military-base-20261128-204709-01 (lane GEN): a DISTRICT VERSION 3's SITE — where the Military Base lies off the city
// frame, the access road out to it and the irregular walkable ground / fog-pressure boundary (gen/surface/surfaceRun.ts
// surfaceFeatures(3).militaryBase). User: "Make a visibly larger, irregular playable district with a meaningful route to one Military Base
// … Shape the actual streets, walkable footprint and gas boundary, not just the map outline. Keep useful truck access and a route back to
// the command tent, without empty filler."
//
//  - SIDE: the frame side farthest from the portal block (the checkpoint / tent), never the depot spur's side; a tie draws on its own fork.
//  - The city is planned EXACTLY as version 2 (the same frame, blocks, forks), then the grid grows on that side only (the frame moved by
//    the growth when it is the N / W side: padFrame / shiftPlans — the street grid, blocks and names are the v2 district's).
//  - The ACCESS ROAD continues that side's avenue straight past the perimeter road (a kerb cut through the outer sidewalk, then a
//    carriageway with raised verges, the avenue's widths) out to the compound's gate; a SurfaceStreet of its own, joined to the perimeter
//    road at the avenue's junction.
//  - The COMPOUND's fence line: 200-230 m along the side x 140-160 m deep (seeded), centred on the avenue's axis, clamped into the grid.
//  - BOUNDARY: clear = v2's; lobes = [the road corridor (verge to verge, from the city's clear rect to the gate), the compound + a 12 m
//    walking band]; walk = [the v2 edge, each lobe grown by the v2 reach (ramp + margin)], clamped into the grid minus the last-resort band;
//    edge = their bounding box. Cells outside every walk rect stay SOLID (never a drawn wall: LOOK hides them like the v2 edge).
//  - TRUCK ROUTE: the road-graph path from the truck's gate to the avenue's junction is kept free of blocked spans, the roadblock and
//    rubble (outdoorDress.ts DressCtx.keep: v3 only).
// Pure data (no three.js); every draw on its own fork.

import type {Rng} from '../../core/rng';
import {CELL, FLOOR} from '../grid';
import type {Kit} from '../stationKit';
import type {Side} from '../stationTypes';
import type {SPose, SRect, SurfaceLot, SurfaceStreet} from './surfaceTypes';
import {FOG_BOUNDARY_MAX_RECTS} from './surfaceTypes';
import {BLOCKS, FRAME_CELLS, crArea, type CR, type CityFrame, type FrameLine} from './cityFrame';
import {KERB, type BlockPlans} from './cityBlocks';
import {G, SKY_CEIL, type GroundMap} from './cityCarve';
import {FOG_BOUNDARY, padFrame, type FogApron, type FogPlan} from './fogFiller';

/** The site's sizes (cells = 0.5 m). */
export const BASE_SITE = {
  /** Access road length beyond the perimeter road's outer sidewalk, to the fence's front line (50-65 m). */
  road: [100, 130] as const,
  /** Fence line along the side (200-230 m) and deep (140-160 m). */
  fenceW: [400, 460] as const,
  fenceD: [280, 320] as const,
  /** The clear walking band round the fence (12 m). */
  band: 24,
  /** The vehicle gate's clear width (12 m). */
  gate: 24,
} as const;

const OPP: Record<Side, Side> = {N: 'S', S: 'N', W: 'E', E: 'W'};
const reach = (): number => Math.round((FOG_BOUNDARY.ramp + FOG_BOUNDARY.margin) / CELL);
const toM = (r: CR): SRect => ({x0: r.x0 * CELL, z0: r.y0 * CELL, x1: r.x1 * CELL, z1: r.y1 * CELL});
const grow = (r: CR, d: number): CR => ({x0: r.x0 - d, y0: r.y0 - d, x1: r.x1 + d, y1: r.y1 + d});
const clampR = (r: CR, c: CR): CR => ({x0: Math.max(r.x0, c.x0), y0: Math.max(r.y0, c.y0), x1: Math.min(r.x1, c.x1), y1: Math.min(r.y1, c.y1)});

export interface BaseSite {
  side: Side;
  /** The avenue the road continues and the perimeter road it crosses (frame lines of the final frame). */
  avenue: FrameLine;
  perimeter: FrameLine;
  /** The avenue x perimeter junction (frame junction id) the road leaves from. */
  junction: number;
  /** The grid growth on the base side and the frame shift it took (cells). */
  extra: number;
  dx: number;
  dy: number;
  /** Cell rects (final frame): the kerb cut through the outer sidewalk, the carriageway and its verges beyond it, the fence line. */
  cut: CR;
  road: CR;
  verges: CR[];
  fence: CR;
  /** The clear lobes (the road corridor, the compound + band) and the walk rects (cells). */
  corridor: CR;
  lobe: CR;
  walk: CR[];
  /** The gate's centre on the fence's front line (cells: the lateral centre and the outermost road cell row / column). */
  gate: {x: number; y: number};
}

/** Outward unit step of a side (cells). */
export const OUT: Record<Side, [number, number]> = {N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0]};

/** The base side: farthest from the portal block, never the depot spur's; a tie draws on `rng`. */
export function baseSide(rng: Rng, f: CityFrame, plans: BlockPlans): Side {
  const P = f.blocks[plans.portal];
  const d: Record<Side, number> = {N: P.row, S: BLOCKS - 1 - P.row, W: P.col, E: BLOCKS - 1 - P.col};
  const cand = (['N', 'S', 'W', 'E'] as const).filter(s => s !== plans.spur.dir);
  const best = Math.max(...cand.map(s => d[s]));
  const ties = cand.filter(s => d[s] === best);
  return ties.length > 1 ? rng.pick(ties) : ties[0];
}

/**
 * Block plans moved by (dx, dy) cells (in place: footprints, lots, the plaza, the spur's across-axis centre). A rect object shared by two
 * records (the plaza IS the checkpoint compound lot's rect: cityBlocks.ts addLot keeps the reference) moves once.
 */
export function shiftPlans(plans: BlockPlans, dx: number, dy: number): void {
  if (!dx && !dy) return;
  const seen = new Set<CR>();
  const mv = (r: CR) => { if (seen.has(r)) return; seen.add(r); r.x0 += dx; r.x1 += dx; r.y0 += dy; r.y1 += dy; };
  for (const b of plans.buildings) mv(b.r);
  for (const l of plans.lots) mv(l.r);
  mv(plans.plaza);
  plans.spur.v += plans.spur.dir === 'N' || plans.spur.dir === 'S' ? dx : dy;
}

/**
 * The site of a (v2-shaped, padded) frame, and the frame / fog plan grown for it (the plans are shifted in place). `rng` = the district's
 * 'base-site' fork. The v2 fog plan's clear / edge move with the frame (they are the city's: v2's exactly, shifted).
 */
export function planBaseSite(rng: Rng, f0: CityFrame, plans: BlockPlans, fog0: FogPlan): {f: CityFrame; fog: FogPlan; site: BaseSite} {
  const side = baseSide(rng.fork('side'), f0, plans);
  const ns = side === 'N' || side === 'S';
  const sz = rng.fork('size');
  const L = sz.int(BASE_SITE.road[0], BASE_SITE.road[1]);
  let Fw = 2 * Math.round(sz.int(BASE_SITE.fenceW[0], BASE_SITE.fenceW[1]) / 2);
  const Fd = sz.int(BASE_SITE.fenceD[0], BASE_SITE.fenceD[1]);
  const R = reach(), b = FOG_BOUNDARY.band, B = BASE_SITE.band;
  // the outward room the grid has beyond the old playable rect on that side, and the growth the lobe's walk needs
  const room = side === 'N' ? f0.ext.y0 : side === 'S' ? f0.H - f0.ext.y1 : side === 'W' ? f0.ext.x0 : f0.W - f0.ext.x1;
  const extra = Math.max(0, L + Fd + B + R + b - room);
  const pad = {W: side === 'W' ? extra : 0, N: side === 'N' ? extra : 0, E: side === 'E' ? extra : 0, S: side === 'S' ? extra : 0};
  const f = padFrame(f0, {...fog0, pad});
  const dx = pad.W, dy = pad.N;
  shiftPlans(plans, dx, dy);
  const sh = (r: CR): CR => ({x0: r.x0 + dx, x1: r.x1 + dx, y0: r.y0 + dy, y1: r.y1 + dy});
  const fog: FogPlan = {clear: sh(fog0.clear), edge: sh(fog0.edge), pad: fog0.pad};
  const avenue = ns ? f.xl[0][f.avX] : f.zl[0][f.avZ];
  const perimeter = side === 'N' ? f.zl[0][0] : side === 'S' ? f.zl[0][BLOCKS] : side === 'W' ? f.xl[0][0] : f.xl[0][BLOCKS];
  const junction = f.junctions.find(j => {
    const zs = f.strips[j.zs].line, xs = f.strips[j.xs].line;
    return ns ? zs === avenue && xs === perimeter : xs === avenue && zs === perimeter;
  })!.id;
  // (lateral l0..l1, outward t0..t1 from the old playable rect's edge on that side) -> a cell rect of the final frame
  const E = side === 'N' ? f.ext.y0 : side === 'S' ? f.ext.y1 : side === 'W' ? f.ext.x0 : f.ext.x1;
  const rect = (l0: number, l1: number, t0: number, t1: number): CR => {
    const [a0, a1] = side === 'N' || side === 'W' ? [E - t1, E - t0] : [E + t0, E + t1];
    return ns ? {x0: l0, x1: l1, y0: a0, y1: a1} : {x0: a0, x1: a1, y0: l0, y1: l1};
  };
  const lat = ns ? f.W : f.H;
  const ac = avenue.pos + avenue.cw / 2;
  const lo = b + B + 20, hi = lat - b - B - 20;
  if (hi - lo < Fw) Fw = 2 * Math.floor((hi - lo) / 2);
  const c0 = Math.max(lo, Math.min(hi - Fw, Math.round(ac - Fw / 2)));
  const a0 = avenue.pos, a1 = avenue.pos + avenue.cw, sw = avenue.sw;
  const cut = rect(a0, a1, -FRAME_CELLS.outerSW, 0);
  const road = rect(a0, a1, 0, L);
  const verges = [rect(a0 - sw, a0, 0, L), rect(a1, a1 + sw, 0, L)];
  const fence = rect(c0, c0 + Fw, L, L + Fd);
  const clearT = side === 'N' ? fog.clear.y0 - f.ext.y0 : side === 'S' ? f.ext.y1 - fog.clear.y1 : side === 'W' ? fog.clear.x0 - f.ext.x0 : f.ext.x1 - fog.clear.x1;
  const corridor = rect(a0 - sw, a1 + sw, -clearT - 2, L);
  const lobe = grow(fence, B);
  const inner: CR = {x0: b, y0: b, x1: f.W - b, y1: f.H - b};
  const walk = [fog.edge, grow(corridor, R), grow(lobe, R)].map(r => clampR(r, inner));
  const gl = Math.round(ac);
  const gt = rect(gl, gl + 1, L - 1, L);
  return {f, fog, site: {side, avenue, perimeter, junction, extra, dx, dy, cut, road, verges, fence, corridor, lobe, walk, gate: {x: gt.x0, y: gt.y0}}};
}

/** The site's fog-pressure boundary record (world m): v2's clear, the two lobes, the walk rects, the walk's bounding box as the edge. */
export function baseBoundaryRecord(fog: FogPlan, site: BaseSite): {clear: SRect; ramp: number; edge: SRect; lobes: SRect[]; walk: SRect[]} {
  const w = site.walk;
  const edge: CR = {x0: Math.min(...w.map(r => r.x0)), y0: Math.min(...w.map(r => r.y0)), x1: Math.max(...w.map(r => r.x1)), y1: Math.max(...w.map(r => r.y1))};
  const lobes = [site.corridor, site.lobe].slice(0, FOG_BOUNDARY_MAX_RECTS - 1);
  return {clear: toM(fog.clear), ramp: FOG_BOUNDARY.ramp, edge: toM(edge), lobes: lobes.map(toM), walk: w.map(toM)};
}

// ---------------------------------------------------------------------------------------------------------------------------
// The access road

/** The road's areas and its street record (id = `id`), joined to the perimeter road at the site's junction. */
export function carveBaseRoad(kit: Kit, gm: GroundMap, site: BaseSite, id: number, name: string): {areas: number[]; street: SurfaceStreet} {
  const g = kit.g;
  // the kerb cut through the perimeter road's outer sidewalk (at grade; the cells stay the sidewalk's area, like every driveway)
  for (let y = site.cut.y0; y < site.cut.y1; y++) for (let x = site.cut.x0; x < site.cut.x1; x++) {
    const i = g.idx(x, y);
    if (g.cells[i] !== FLOOR) continue;
    g.floor[i] = 0;
    gm.cls[i] = G.driveway;
  }
  gm.driveways.push({...site.cut, side: OPP[site.side]});
  const areas: number[] = [];
  const add = (r: CR, label: string, cls: number, floorY: number) => {
    const a = kit.addArea({x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0}, 'concourse', 'street', SKY_CEIL, -1, {label, publicSpace: true});
    for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) { const i = g.idx(x, y); g.floor[i] = floorY; gm.cls[i] = cls; }
    if (floorY !== 0) a.floorY = floorY;
    gm.outdoor.push(a.id);
    gm.streetOfArea.set(a.id, name);
    areas.push(a.id);
    return a;
  };
  add(site.road, name, G.road, 0);
  for (const v of site.verges) add(v, `${name} verge`, G.sidewalk, KERB);
  const ns = site.side === 'N' || site.side === 'S';
  const m = toM(site.road);
  const c = ns ? (m.x0 + m.x1) / 2 : (m.z0 + m.z1) / 2;
  // from the perimeter road's junction outward to the gate (centre line)
  const j = toM(site.cut);
  const from = site.side === 'N' ? j.z1 : site.side === 'S' ? j.z0 : site.side === 'W' ? j.x1 : j.x0;
  const to = site.side === 'N' ? m.z0 : site.side === 'S' ? m.z1 : site.side === 'W' ? m.x0 : m.x1;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const street: SurfaceStreet = {id, name, ax: r2(ns ? c : from), az: r2(ns ? from : c), bx: r2(ns ? c : to), bz: r2(ns ? to : c),
    width: site.avenue.cw * CELL, sidewalk: site.avenue.sw * CELL, rank: 'avenue'};
  return {areas, street};
}

// ---------------------------------------------------------------------------------------------------------------------------
// The walkable apron of the irregular edge

/**
 * Splits a cell mask into DISJOINT rects (row runs merged downward while the same run continues): the union of a few axis rects gives
 * a few rects.
 */
export function maskRects(mask: Uint8Array, W: number, H: number): CR[] {
  const out: CR[] = [];
  const open = new Map<string, CR>();
  for (let y = 0; y <= H; y++) {
    const runs: [number, number][] = [];
    if (y < H) for (let x = 0; x < W;) {
      if (!mask[y * W + x]) { x++; continue; }
      const x0 = x;
      while (x < W && mask[y * W + x]) x++;
      runs.push([x0, x]);
    }
    const keys = new Set(runs.map(([a, b]) => `${a},${b}`));
    for (const [k, r] of open) if (!keys.has(k)) { out.push(r); open.delete(k); }
    for (const [a, b] of runs) {
      const k = `${a},${b}`, r = open.get(k);
      if (r) r.y1 = y + 1;
      else open.set(k, {x0: a, x1: b, y0: y, y1: y + 1});
    }
  }
  return out.sort((p, q) => p.y0 - q.y0 || p.x0 - q.x0);
}

/**
 * (v3) The rubble apron of the irregular walkable ground: every cell inside a walk rect, outside the old playable rect and the fence, not
 * yet carved — street areas at road grade with the open sky (outdoor air), listed as 'rubble' lots for LOOK. Carved after every placement.
 */
export function carveWalkApron(kit: Kit, f: CityFrame, site: BaseSite, gm: GroundMap, lotId0: number): FogApron {
  const g = kit.g, W = g.w, H = g.h;
  const mask = new Uint8Array(W * H);
  const inside = (r: CR, x: number, y: number) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
  for (const r of site.walk) for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) {
    const i = y * W + x;
    if (inside(f.ext, x, y) || inside(site.fence, x, y) || g.cells[i] === FLOOR) continue;
    mask[i] = 1;
  }
  const out: FogApron = {areas: [], lots: []};
  for (const r of maskRects(mask, W, H)) {
    if (crArea(r) <= 0) continue;
    const a = kit.addArea({x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0}, 'concourse', 'street', SKY_CEIL, -1, {label: 'Rubble verge', publicSpace: true});
    for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) { const i = g.idx(x, y); g.floor[i] = 0; gm.cls[i] = G.lot; }
    gm.outdoor.push(a.id);
    out.areas.push(a.id);
    const lot: SurfaceLot = {id: lotId0 + out.lots.length, block: -1, rect: toM(r), use: 'rubble', grade: 0, area: a.id, label: 'Rubble verge', driveways: []};
    out.lots.push(lot);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The truck's route

/** The street segments and junction groups (road graph) of the truck's route from its gate to the site's junction (kept clear). */
export interface RouteKeep { segments: Set<number>; groups: Set<number> }

/**
 * The road-graph route (fewest weighted metres: avenues 1, streets 1.3, the perimeter 1.6) from the street the truck's gate opens onto to
 * the avenue's junction with the perimeter road. Pure (no draws).
 */
export function truckRouteKeep(f: CityFrame, gm: GroundMap, g: {w: number; h: number; idx(x: number, y: number): number}, truck: SPose, junction: number): RouteKeep {
  const keep: RouteKeep = {segments: new Set(), groups: new Set()};
  const fx = -Math.sin(truck.yaw), fz = -Math.cos(truck.yaw);
  const inR = (r: CR, x: number, y: number) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
  let startSeg = -1, startGroup = -1;
  for (let t = 0; t <= 60 && startSeg < 0 && startGroup < 0; t += 0.5) {
    const x = Math.floor((truck.x + fx * t) / CELL), y = Math.floor((truck.z + fz * t) / CELL);
    if (x < 0 || y < 0 || x >= g.w || y >= g.h) break;
    const c = gm.cls[g.idx(x, y)];
    if (c === G.road) startSeg = f.segments.find(s => inR(s.r, x, y))?.id ?? -1;
    else if (c === G.junction) startGroup = gm.groupRect.findIndex(r => inR(r, x, y));
  }
  const N = gm.groupRect.length;
  const dist = new Float64Array(N).fill(Infinity), via = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  if (startSeg >= 0) { keep.segments.add(startSeg); const s = f.segments[startSeg]; for (const j of [s.a, s.b]) dist[gm.junctionGroup[j]] = 0; }
  else if (startGroup >= 0) dist[startGroup] = 0;
  else return keep;
  const adj: {to: number; seg: number; w: number}[][] = Array.from({length: N}, () => []);
  for (const s of f.segments) {
    const a = gm.junctionGroup[s.a], b = gm.junctionGroup[s.b];
    if (a === b) continue;
    const len = s.run === 'z' ? s.r.y1 - s.r.y0 : s.r.x1 - s.r.x0;
    const w = len * (s.line.perimeter ? 1.6 : s.line.rank === 'avenue' ? 1 : 1.3);
    adj[a].push({to: b, seg: s.id, w});
    adj[b].push({to: a, seg: s.id, w});
  }
  const target = gm.junctionGroup[junction];
  for (;;) {
    let u = -1;
    for (let k = 0; k < N; k++) if (!done[k] && dist[k] < Infinity && (u < 0 || dist[k] < dist[u])) u = k;
    if (u < 0 || u === target) break;
    done[u] = 1;
    for (const e of adj[u]) if (dist[u] + e.w < dist[e.to]) { dist[e.to] = dist[u] + e.w; via[e.to] = e.seg; }
  }
  if (!(dist[target] < Infinity)) return keep;
  for (let k = target, guard = 0; guard < N; guard++) {
    keep.groups.add(k);
    const s = via[k];
    if (s < 0) break;
    keep.segments.add(s);
    const seg = f.segments[s], a = gm.junctionGroup[seg.a], b = gm.junctionGroup[seg.b];
    k = a === k ? b : a;
  }
  return keep;
}
