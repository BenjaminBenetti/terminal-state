// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL's carve — the frame cut into a fresh Kit of six storey grids
// (cells; canvas = grid, fixed crop origin; canonical orientation west -> east, `mirror` flips every rect and run direction).
//
// Storeys (gen/terminal/frame.ts): 0 platforms + ground concourses, 1 the Gate Bridge storey, 2 the Clock Plaza storey, 3 the Sky Walk
// storey, 4 the north building's open-sky roof (Rill Terrace, Stone Garden, roof deck, greenhouse), 5 the roof farm on the greenhouse.
//
// The union-of-bands contract (gen/levels.ts): the train hall is ONE tall band on storey 0 (platforms and beds, its ceiling following
// the canopy vault); the bridges are storey-1/2/3 bands inside it (stackColumns caps the hall band one SLAB under each deck). The
// buildings' galleries are open-fronted over the platforms (their face row is floor, railed by the derived drop edges), so the hall
// sees three tiers of balconies. The Hill Court is one storey-0 band up to its skylight with storey-1..3 balconies round its void.

import type {Rng} from '../../core/rng';
import {CELL, VOID} from '../grid';
import type {Kit, TrenchCells} from '../stationKit';
import {carveStorefronts} from '../storefronts';
import {STORE_PURPOSES} from '../purposes';
import {layStairRun, transitSpecs, type StairFlight, type StairSpec} from '../traversal';
import {stackColumns} from '../reactor/carve';
import {SLAB} from '../levelGen';
import type {LevelLink} from '../levels';
import {TRENCH_DEPTH, type Area, type Rect, type ShopUse, type Side, type Storefront} from '../stationTypes';
import {CANOPY, CLEAR, CONC, GAL, HALL, HALL_DEPTH, MARGIN, PLAN, SKY_TOP, STOREY, STRIP0, STRIPW, TERMINAL_BASES, TERMINAL_LEVELS, TIP, terminalCanvas, type TerminalFrame} from './frame';
import {terminalShopName} from './names';

/** A public run (escalator / stair bank) between two storeys, canvas cells. */
export interface TerminalRun {
  id: string;
  lower: number;
  upper: number;
  rect: Rect;
  axis: 'x' | 'z';
  /** End of the rect where the run's TOP is. */
  from: 'lo' | 'hi';
  kind: 'escalator' | 'stair';
  area: number;
  flights: number[];
}

export interface TerminalCarve {
  f: TerminalFrame;
  bases: readonly number[];
  /** Hall extent (cells, exclusive ends): gables at x = hx0 / hx1, building faces at y = hy0 (north) / hy1 (south). */
  hx0: number; hx1: number; hy0: number; hy1: number;
  platforms: {p1: Area; island: Area; p4: Area};
  beds: TrenchCells[];
  concourse: {north: Area; south: Area};
  galleries: {north: Area[]; south: Area[]};
  bridges: {gate: Area; plaza: Area; sky: Area};
  /** Every area of the Clock Plaza deck (round its well) and the well itself (canonical cells). */
  plaza: {areas: Area[]; well: Rect};
  runs: TerminalRun[];
  /** The Hill Court: its storey-0 floor, the void (open to the skylight), the planted hill stair, the balconies by storey. */
  court: {floor: Area; void: Rect; stair: TerminalRun; balconies: Area[][]; mouth: Rect; waterClock: {x: number; y: number; w: number}};
  /** The Food Alley, its delivery corridor (the kitchens' bypass), the kitchen passage. */
  alley: {hall: Area; mouth: Area; corridor: Area | null; kitchen: Area | null};
  /** The gardeners' stair: the core rect, its landings by storey, the crest door (storey 0, into the Hill Court) and the garden gate (storey 4). */
  core: {rect: Rect; landings: number[]; crestDoor: number; gardenGate: number; pump: Area | null};
  lockers: Area | null;
  lostFound: Area | null;
  bellCourt: Area | null;
  restaurantStreet: Area | null;
  roof: {rill: Area[]; garden: Area[]; deck: Area[]; greenhouse: Area | null; farm: Area | null; skylight: Rect; block: Rect; stair: TerminalRun | null};
  storefronts: Storefront[];
  links: LevelLink[];
  /** Per canvas cell: the storey-4 closed structure tops (the gardeners' head house, the farm block's walls), 0 = the parapet. */
  roofTops: Float32Array;
}

/** Why the last attempts failed (QA / tests). */
export const TERMINAL_CARVE_FAILS: Record<string, number> = {};
const fail = (why: string): null => { TERMINAL_CARVE_FAILS[why] = (TERMINAL_CARVE_FAILS[why] ?? 0) + 1; return null; };

const r2 = (v: number) => Math.round(v * 100) / 100;
/** One storey (6 m) and two storeys (12 m) of public run: the transit pitch (gen/traversal.ts). */
const RUN6 = transitSpecs(STOREY);
const RUN12 = transitSpecs(2 * STOREY);
/** Parapet coping over the roof storey (m above its deck). */
export const PARAPET = 1.1;
/** Gardeners' core: two 4-cell lanes + a 1-cell divider, 3-cell landings at both ends of one storey's flight. */
const CORE = {lane: 4, divider: 1, landing: 3};
const CORE_W = 2 * CORE.lane + CORE.divider;
const CORE_L = 2 * CORE.landing + RUN6.cells;

/** Rects of `r` minus the `holes` (axis-aligned pieces, no wall between them: one open floor). */
export function minus(r: Rect, holes: readonly Rect[]): Rect[] {
  let out: Rect[] = [r];
  for (const h of holes) {
    const next: Rect[] = [];
    for (const p of out) {
      const x0 = Math.max(p.x, h.x), x1 = Math.min(p.x + p.w, h.x + h.w), y0 = Math.max(p.y, h.y), y1 = Math.min(p.y + p.h, h.y + h.h);
      if (x1 <= x0 || y1 <= y0) { next.push(p); continue; }
      if (y0 > p.y) next.push({x: p.x, y: p.y, w: p.w, h: y0 - p.y});
      if (y1 < p.y + p.h) next.push({x: p.x, y: y1, w: p.w, h: p.y + p.h - y1});
      if (x0 > p.x) next.push({x: p.x, y: y0, w: x0 - p.x, h: y1 - y0});
      if (x1 < p.x + p.w) next.push({x: x1, y: y0, w: p.x + p.w - x1, h: y1 - y0});
    }
    out = next;
  }
  return out.filter(p => p.w >= 2 && p.h >= 2);
}

/** Carves the terminal into `k` (six level grids sized by terminalCanvas(f)); null when the programme does not fit (the caller re-rolls). */
export function carveTerminal(k: Kit, f: TerminalFrame, rng: Rng): TerminalCarve | null {
  const {W, H} = terminalCanvas(f);
  if (k.g.w !== W || k.g.h !== H || k.levelGrids.length < TERMINAL_LEVELS) return fail('canvas size');
  const bases = TERMINAL_BASES;
  const mirror = f.mirror;
  const M = (r: Rect): Rect => (mirror ? {x: W - r.x - r.w, y: r.y, w: r.w, h: r.h} : r);
  const MF = (from: 'lo' | 'hi', axis: 'x' | 'z'): 'lo' | 'hi' => (mirror && axis === 'x' ? (from === 'lo' ? 'hi' : 'lo') : from);
  const MS = (s: Side): Side => (mirror && (s === 'E' || s === 'W') ? (s === 'E' ? 'W' : 'E') : s);
  const hx0 = MARGIN, hx1 = MARGIN + f.L;
  const hy0 = MARGIN + f.ND, hy1 = hy0 + HALL_DEPTH;
  const T = (t: number) => hx0 + Math.round(t * f.L);
  const opt = (lv: number) => (lv ? {level: lv, floorY: bases[lv]} : {});
  const ceilOf = (lv: number, clear: number) => r2(bases[lv] + clear);
  /** Cells other carves must leave alone, per storey (voids, cores): canonical coordinates. */
  const keep = Array.from({length: TERMINAL_LEVELS}, () => new Uint8Array(W * H));
  const hold = (r: Rect, levels: readonly number[], pad = 0) => {
    const m = M({x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad});
    for (const lv of levels) for (let y = Math.max(0, m.y); y < Math.min(H, m.y + m.h); y++) for (let x = Math.max(0, m.x); x < Math.min(W, m.x + m.w); x++) keep[lv][y * W + x] = 1;
  };
  const held = (r: Rect, lv: number) => {
    const m = M(r);
    for (let y = m.y - 1; y <= m.y + m.h; y++) for (let x = m.x - 1; x <= m.x + m.w; x++) if (x >= 0 && y >= 0 && x < W && y < H && keep[lv][y * W + x]) return true;
    return false;
  };
  /** Canonical rect free on a storey (rock with a one-cell wall margin, nothing held). */
  const free = (r: Rect, lv: number) => k.rectFree(M(r), lv) && !held(r, lv);
  const rock = (r: Rect, lv: number) => k.solid(M(r), lv);
  const area = (r: Rect, lv: number, kind: Area['kind'], type: Area['type'], ceil: number, label: string, extra: {publicSpace?: boolean; paid?: boolean; role?: Area['role']; parent?: number; also?: number[]} = {}): Area =>
    k.addArea(M(r), kind, type, ceil, extra.parent ?? -1, {...opt(lv), label, ...(extra.publicSpace !== undefined ? {publicSpace: extra.publicSpace} : {}), ...(extra.paid ? {paid: true} : {}), ...(extra.role ? {role: extra.role} : {}), ...(extra.also ? {also: extra.also} : {})});
  const door = (gap: Rect, a: Area, b: Area, h: number, arch = false, extra: Parameters<Kit['carveDoor']>[5] = {}) => k.carveDoor(M(gap), a, b, h, arch, extra);
  const links: LevelLink[] = [];
  const runs: TerminalRun[] = [];

  // --- 1. The train hall: two two-track beds between three platforms under ONE band whose top follows the canopy vault -------------
  const vault = (y: number): number => {
    const s = (y + 0.5 - hy0) / (hy1 - hy0);
    return r2(CANOPY.springY + (CANOPY.apexY - CANOPY.springY) * Math.sqrt(Math.max(0, 1 - (2 * s - 1) * (2 * s - 1))) + 0.5);
  };
  const g0 = k.grid(0);
  const yA = hy0 + HALL.p1, yI = yA + HALL.bed, yB = yI + HALL.island, y4 = yB + HALL.bed;
  const beds: TrenchCells[] = [];
  const px0 = hx0 + TIP, px1 = hx1 - TIP;
  for (const y0 of [yA, yB]) {
    for (let y = y0; y < y0 + HALL.bed; y++) for (let x = hx0; x < hx1; x++) {
      const i = g0.idx(x, y);
      g0.cells[i] = VOID; g0.ceil[i] = vault(y); g0.floor[i] = -TRENCH_DEPTH;
    }
    // world tracks 2 m and 6 m south of the bed's north edge (the platform faces 2.0 m from the nearest track: gen/playerTrain.ts)
    const t: TrenchCells = {x0: hx0, x1: hx1, y0, y1: y0 + HALL.bed, px0, px1, tracks: [y0 * CELL + 2.0, y0 * CELL + 6.0], third: [1, -1], columns: false, ceil: CANOPY.top};
    k.trenches.push(t);
    beds.push(t);
  }
  g0.voidFloor = -TRENCH_DEPTH;
  const platform = (y: number, h: number, label: string): Area => {
    const a = k.addArea({x: px0, y, w: px1 - px0, h}, 'platform', 'platform', CANOPY.top, -1, {label, paid: true});
    for (let yy = y; yy < y + h; yy++) for (let x = px0; x < px1; x++) g0.ceil[g0.idx(x, yy)] = vault(yy);
    return a;
  };
  const p1 = platform(hy0, HALL.p1, 'Platform 1');
  p1.edge = 'S'; p1.platformNo = 1;
  const island = platform(yI, HALL.island, 'Platforms 2 · 3');
  island.edge = 'NS'; island.platformNo = 2;
  const p4 = platform(y4, HALL.p4, 'Platform 4');
  p4.edge = 'N'; p4.platformNo = 4;
  if (y4 + HALL.p4 !== hy1) return fail('hall section');
  // the hall's air is never carved by the buildings' storeys
  hold({x: hx0, y: hy0, w: f.L, h: HALL_DEPTH}, [1, 2, 3, 4, 5]);

  // --- 2. The gate concourses: the ground floor of each building behind its side platform ----------------------------------------
  const ceil0 = r2(bases[1] - SLAB);
  if (ceil0 < CLEAR.concourse) return fail('concourse clear');
  const north = area({x: hx0 + 2, y: hy0 - 1 - CONC.north, w: f.L - 4, h: CONC.north}, 0, 'concourse', 'concourse', ceil0, 'North Concourse', {role: 'great-hall'});
  const south = area({x: hx0 + 2, y: hy1 + 1, w: f.L - 4, h: CONC.south}, 0, 'concourse', 'concourse', ceil0, 'South Concourse', {role: 'great-hall'});
  for (const pick of [0.12, 0.5, 0.88]) {
    if (!k.fareLine(p1, north, 4, pick)) return fail('north gates');
    if (!k.fareLine(p4, south, 4, pick)) return fail('south gates');
  }

  // --- 3. The bridges over the tracks and the open-fronted galleries --------------------------------------------------------------
  const gateW = f.gateW, plazaW = f.plazaW, skyW = f.skyW;
  const gx0 = T(f.gateAt) - gateW / 2, pzx0 = T(f.plazaAt) - plazaW / 2, skx0 = T(f.skyAt) - skyW / 2;
  const deck = (x0: number, w: number, lv: number, label: string, enclosed: number | null): Area => {
    const r: Rect = {x: x0, y: hy0, w, h: HALL_DEPTH};
    const a = area(r, lv, 'concourse', 'concourse', enclosed ?? CANOPY.top, label, {role: 'crossover', publicSpace: true});
    if (enclosed === null) {
      const g = k.grid(lv), m = M(r);
      for (let y = m.y; y < m.y + m.h; y++) for (let x = m.x; x < m.x + m.w; x++) g.ceil[g.idx(x, y)] = vault(y);
    }
    return a;
  };
  const gate = deck(gx0, gateW, 1, 'Gate Bridge', null);
  // the Clock Plaza spans the hall over YOUR train: a long well in its deck over platform 1's edge and the first track (glass
  // balustrades round it) — the parked train seen from above, the canopy seen from the platform through it
  const well: Rect = {x: pzx0 + 6, y: hy0 + 6, w: plazaW - 12, h: HALL.p1 - 6 + 8};
  const plazaPieces = minus({x: pzx0, y: hy0, w: plazaW, h: HALL_DEPTH}, [well]).sort((a, b) => b.w * b.h - a.w * a.h).map(r => {
    const a = area(r, 2, 'concourse', 'concourse', CANOPY.top, 'Clock Plaza', {role: 'crossover', publicSpace: true});
    const g = k.grid(2), m = M(r);
    for (let y = m.y; y < m.y + m.h; y++) for (let x = m.x; x < m.x + m.w; x++) g.ceil[g.idx(x, y)] = vault(y);
    return a;
  });
  const plaza = plazaPieces[0];
  // (open-topped band like the others: a closed band would leave the canopy air above it solid — ARCH draws its glazed tube)
  const sky = deck(skx0, skyW, 3, 'Sky Walk', null);
  const galN: Area[] = [], galS: Area[] = [];
  const GAL_LABEL_N = ['', 'North Gallery', 'North Gallery', 'Restaurant Gallery'], GAL_LABEL_S = ['', 'South Gallery', 'South Gallery', 'Rail-View Gallery'];
  for (const lv of [1, 2, 3]) {
    galN[lv] = area({x: hx0 + 2, y: hy0 - GAL, w: f.L - 4, h: GAL}, lv, 'concourse', 'retail-arcade', ceilOf(lv, CLEAR.gallery), GAL_LABEL_N[lv], {role: 'overlook', publicSpace: true});
    galS[lv] = area({x: hx0 + 2, y: hy1, w: f.L - 4, h: GAL}, lv, 'concourse', 'retail-arcade', ceilOf(lv, CLEAR.gallery), GAL_LABEL_S[lv], {role: 'overlook', publicSpace: true});
  }

  // --- 4. Public runs: the buildings' escalator banks, the island's stairs / grand escalators ---------------------------------------
  const carveRun = (id: string, rect: Rect, lo: number, hi: number, axis: 'x' | 'z', from: 'lo' | 'hi', kind: 'escalator' | 'stair', label: string, ceil: number | ((y: number) => number), lanesOf = 0): TerminalRun | null => {
    const m = M(rect), fm = MF(from, axis);
    const rise = bases[hi] - bases[lo];
    const specs = transitSpecs(rise);
    const need = specs.cells;
    if ((axis === 'x' ? m.w : m.h) < need) return null;
    const a = k.addArea(m, 'passage', 'stair-core', typeof ceil === 'number' ? ceil : CANOPY.top, -1, {...opt(lo), also: [hi], role: kind === 'escalator' ? 'escalator' : 'stair', publicSpace: true, label});
    const laneW = lanesOf || (kind === 'escalator' ? 3 : 5);
    const nLanes = Math.max(1, Math.floor((axis === 'x' ? m.h : m.w) / laneW));
    const spec: StairSpec = {...(kind === 'escalator' ? specs.escalator : specs.stair), headroom: 40};
    const ids: number[] = [];
    for (let li = 0; li < nLanes; li++) {
      const last = li === nLanes - 1;
      const lr: Rect = axis === 'x' ? {x: m.x, y: m.y + li * laneW, w: m.w, h: last ? m.h - li * laneW : laneW} : {x: m.x + li * laneW, y: m.y, w: last ? m.w - li * laneW : laneW, h: m.h};
      const fl: StairFlight[] = layStairRun([k.grid(lo), k.grid(hi)], lr, a.id, axis, fm, bases[hi], bases[lo], spec);
      for (const q of fl) { q.id = k.flights.length; q.spec = kind === 'escalator' ? 'escalator' : 'transit'; ids.push(q.id); k.flights.push(q); k.grid(lo).ramps[q.ramp].capCeil = true; }
    }
    // open well: both storeys' bands rise to the run's ceiling (the upper storey's clear height, or the canopy / the sky)
    for (const g of [k.grid(lo), k.grid(hi)]) for (let y = m.y; y < m.y + m.h; y++) for (let x = m.x; x < m.x + m.w; x++) g.ceil[g.idx(x, y)] = typeof ceil === 'number' ? ceil : ceil(y);
    const fl = ids.map(i => k.flights[i]);
    const low = fl.reduce((p, q) => (Math.min(q.h0, q.h1) < Math.min(p.h0, p.h1) ? q : p));
    const high = fl.reduce((p, q) => (Math.max(q.h0, q.h1) > Math.max(p.h0, p.h1) ? q : p));
    links.push({id: links.length, kind: 'stairs', lower: lo, upper: hi, ramp: fl[0].ramp, bottom: {...low.bottom}, top: {...high.top}, traversalId: fl[0].id});
    const run: TerminalRun = {id, lower: lo, upper: hi, rect, axis, from, kind, area: a.id, flights: ids};
    runs.push(run);
    return run;
  };
  const SL = ['Platforms', 'Level 1', 'Level 2', 'Level 3', 'Roof'];
  const runLabel = (kind: 'escalator' | 'stair', lo: number, hi: number) => `${kind === 'escalator' ? 'Escalators' : 'Stairs'} · ${SL[lo]} – ${SL[hi]}`;
  const bankAt = (c: number, side: 'N' | 'S'): Rect => {
    const x = T(c) - Math.floor(RUN6.cells / 2);
    return side === 'N' ? {x, y: hy0 - STRIP0 - STRIPW, w: RUN6.cells, h: STRIPW} : {x, y: hy1 + STRIP0, w: RUN6.cells, h: STRIPW};
  };
  for (let lo = 0; lo < 3; lo++) {
    const n = carveRun(`N${lo}`, bankAt(PLAN.runsN[lo], 'N'), lo, lo + 1, 'x', lo % 2 ? 'lo' : 'hi', 'escalator', runLabel('escalator', lo, lo + 1), ceilOf(lo + 1, CLEAR.gallery));
    const s = carveRun(`S${lo}`, bankAt(PLAN.runsS[lo], 'S'), lo, lo + 1, 'x', lo % 2 ? 'hi' : 'lo', 'escalator', runLabel('escalator', lo, lo + 1), ceilOf(lo + 1, CLEAR.gallery));
    if (!n || !s) return fail('building runs');
  }
  // the island: a broad stair up to the Gate Bridge (gable side) and the grand escalators up to the Clock Plaza (sky-walk side)
  const islandRow = yI + Math.floor((HALL.island - 6) / 2);
  if (!carveRun('gate-stair', {x: gx0 - RUN6.cells, y: islandRow - 1, w: RUN6.cells, h: 8}, 0, 1, 'x', 'hi', 'stair', 'Stairs · Platforms 2 · 3 – Gate Bridge', vault, 4)) return fail('gate stair');
  if (!carveRun('grand-escalators', {x: pzx0 + plazaW, y: islandRow, w: RUN12.cells, h: 6}, 0, 2, 'x', 'lo', 'escalator', 'Grand Escalators · Platforms 2 · 3 – Clock Plaza', vault)) return fail('grand escalators');

  // --- 5. The north ground floor behind the concourse: the Food Alley, the Hill Court, the gardeners' stair ----------------------
  const cx0 = T(PLAN.court[0]), cx1 = T(PLAN.court[1]);
  const cy0 = MARGIN + 2, cy1 = hy0 - 1 - CONC.north - 1; // court rows [cy0, cy1); row cy1 = the concourse's back wall
  const balc = 6;
  const courtDepth = cy1 - cy0;
  if (courtDepth < balc + RUN6.cells + 8) return fail('court depth');
  const courtCeil = r2(bases[4] - SLAB);
  const courtFloor = area({x: cx0, y: cy0, w: cx1 - cx0, h: courtDepth}, 0, 'concourse', 'concourse', courtCeil, 'Hill Court', {role: 'great-hall'});
  const voidR: Rect = {x: cx0 + balc, y: cy0, w: cx1 - cx0 - 2 * balc, h: courtDepth - balc};
  hold(voidR, [1, 2, 3]);
  const mid = Math.round((cx0 + cx1) / 2);
  // balconies round the void on storeys 1..3 (none along the north wall: the water clock stands the full height), the south one
  // running on to the gallery's back wall
  const balconies: Area[][] = [[]];
  for (const lv of [1, 2, 3]) {
    const row: Area[] = [];
    const sb = area({x: cx0, y: cy1 - balc, w: cx1 - cx0, h: hy0 - GAL - 1 - (cy1 - balc)}, lv, 'concourse', 'concourse', ceilOf(lv, CLEAR.gallery), 'Hill Court balcony', {role: 'overlook', publicSpace: true});
    row.push(sb, area({x: cx0, y: cy0, w: balc, h: cy1 - balc - cy0}, lv, 'concourse', 'concourse', ceilOf(lv, CLEAR.gallery), 'Hill Court balcony', {role: 'overlook', publicSpace: true}),
      area({x: cx1 - balc, y: cy0, w: balc, h: cy1 - balc - cy0}, lv, 'concourse', 'concourse', ceilOf(lv, CLEAR.gallery), 'Hill Court balcony', {role: 'overlook', publicSpace: true}));
    door({x: mid - 9, y: hy0 - GAL - 1, w: 18, h: 1}, galN[lv], sb, CLEAR.shopfront, true);
    balconies.push(row);
  }
  const hill = carveRun('hill-stair', {x: mid - 5, y: cy1 - balc - RUN6.cells, w: 10, h: RUN6.cells}, 0, 1, 'z', 'hi', 'stair', 'Hill Stair', courtCeil, 10);
  if (!hill) return fail('hill stair');
  const waterClock = {x: mid, y: cy0, w: 12};
  // the gardeners' stair: a scissor core east of the court, storey 0 -> 4 (crest door into the court, garden gate onto the roof)
  const coreR: Rect = {x: cx1 + 1, y: cy0, w: CORE_W, h: CORE_L};
  hold({x: coreR.x - 1, y: coreR.y - 1, w: coreR.w + 2, h: coreR.h + 2}, [0, 1, 2, 3, 4]);
  for (let lv = 0; lv <= 4; lv++) if (!k.solid(M(coreR), lv)) return fail('core rock');
  const landings: number[] = [];
  const coreSpec: StairSpec = {...RUN6.stair, headroom: 40};
  for (let lv = 0; lv <= 4; lv++) {
    const atA = lv % 2 === 0; // landing at end A (north) on even storeys
    const ly = atA ? coreR.y : coreR.y + CORE_L - CORE.landing;
    const la = area({x: coreR.x, y: ly, w: CORE_W, h: CORE.landing}, lv, 'room', 'stair-core', ceilOf(lv, CLEAR.core), "Gardeners' stair", {publicSpace: false, role: 'landing'});
    landings.push(la.id);
  }
  for (let lv = 0; lv < 4; lv++) {
    const lane = lv % 2; // flight lv: A -> B on lane 0 (even), B -> A on lane 1 (odd)
    const lr: Rect = {x: coreR.x + lane * (CORE.lane + CORE.divider), y: coreR.y + CORE.landing, w: CORE.lane, h: RUN6.cells};
    const fa = area(lr, lv, 'room', 'stair-core', ceilOf(lv + 1, CLEAR.core), "Gardeners' stair", {publicSpace: false, role: 'stair', also: [lv + 1]});
    const top: 'lo' | 'hi' = lv % 2 === 0 ? 'hi' : 'lo';
    const fl = layStairRun([k.grid(lv), k.grid(lv + 1)], M(lr), fa.id, 'z', top, bases[lv + 1], bases[lv], coreSpec);
    for (const q of fl) { q.id = k.flights.length; q.spec = 'transit'; k.flights.push(q); k.grid(lv).ramps[q.ramp].capCeil = true; }
    const mr = M(lr);
    for (const g of [k.grid(lv), k.grid(lv + 1)]) for (let y = mr.y; y < mr.y + mr.h; y++) for (let x = mr.x; x < mr.x + mr.w; x++) g.ceil[g.idx(x, y)] = ceilOf(lv + 1, CLEAR.core);
    links.push({id: links.length, kind: 'stairs', lower: lv, upper: lv + 1, ramp: fl[0].ramp, bottom: {...fl[0].bottom}, top: {...fl[fl.length - 1].top}, traversalId: fl[0].id});
  }
  const crest = door({x: cx1, y: coreR.y, w: 1, h: CORE.landing}, courtFloor, k.areas[landings[0]], CLEAR.door, false, {staff: true});
  // the pump cupboard (the water clock's valve) off the court's east wall, south of the core
  const pumpR: Rect = {x: cx1 + 1, y: coreR.y + CORE_L + 2, w: 7, h: 6};
  let pump: Area | null = null;
  if (free(pumpR, 0)) {
    pump = area(pumpR, 0, 'closet', 'utility', ceilOf(0, CLEAR.back), 'Pump cupboard', {publicSpace: false, parent: courtFloor.id});
    door({x: cx1, y: pumpR.y + 1, w: 1, h: 3}, courtFloor, pump, CLEAR.door, false, {staff: true});
  }

  // the Food Alley: a low, tight lane of food counters from the concourse to the court (its reveal), the kitchens behind
  const ax0 = T(PLAN.alley[0]);
  const aY = cy1 - 1 - 12 - 5; // alley rows [aY, aY + 5): room for 11-deep counters between it and the concourse
  if (aY - 1 - 11 - 1 - 4 - 1 < cy0) return fail('alley depth');
  const alley = area({x: ax0, y: aY, w: cx0 - 1 - ax0, h: 5}, 0, 'concourse', 'retail-arcade', ceilOf(0, CLEAR.back), 'Food Alley', {publicSpace: true});
  const mouth = area({x: ax0, y: aY + 5, w: 5, h: cy1 - (aY + 5)}, 0, 'passage', 'passage', ceilOf(0, CLEAR.back), 'Food Alley', {publicSpace: true, parent: alley.id});
  door({x: ax0, y: cy1, w: 5, h: 1}, north, mouth, CLEAR.door + 0.4, true);
  door({x: cx0 - 1, y: aY, w: 1, h: 5}, alley, courtFloor, CLEAR.back - 0.1, false);
  const used = new Set<string>();
  const sfL0 = carveStorefronts(k, [{hall: alley, sides: ['N', 'S'], mix: 'food', max: 10}], used, ['Sorakado']);
  // the delivery corridor behind the north counters + the kitchen passage down to the alley's west end (staff doors): the bypass
  const nUnits = sfL0.storefronts.filter(s => s.side === 'N' && s.unit >= 0);
  const uy = nUnits.length ? Math.min(...nUnits.map(s => s.uy)) : aY - 1 - 10;
  let corridor: Area | null = null, kitchen: Area | null = null;
  {
    const cr: Rect = {x: ax0 - 5, y: uy - 5, w: cx0 - 1 - (ax0 - 5), h: 4};
    const crM = M(cr);
    if (k.rectFree(crM, 0) || k.solid(crM, 0)) {
      corridor = area(cr, 0, 'service', 'service-corridor', ceilOf(0, 2.8), 'Delivery corridor', {publicSpace: false, parent: alley.id});
      k.wing.set(corridor.id, 'food');
      const kr: Rect = {x: ax0 - 5, y: uy - 1, w: 4, h: aY + 5 - (uy - 1)};
      if (rock(kr, 0)) {
        kitchen = area(kr, 0, 'service', 'service-corridor', ceilOf(0, 2.8), 'Kitchen passage', {publicSpace: false, parent: corridor.id});
        door({x: ax0 - 1, y: aY + 1, w: 1, h: 3}, alley, kitchen, CLEAR.door, false, {staff: true});
      }
      door({x: cx0 - 1, y: cr.y + 1, w: 1, h: 2}, corridor, courtFloor, CLEAR.door, false, {staff: true});
      for (const s of nUnits) {
        if (s.uy !== uy) continue;
        const d = k.connect(corridor, k.areas[s.unit], 3, 2.3, {arch: false, pick: rng.chance(0.5) ? 0.2 : 0.8, extra: {staff: true}});
        if (d) s.backDoor = d.id;
      }
    }
  }

  // --- 6. The south ground floor behind the concourse: coin lockers, lost & found, shops ------------------------------------------
  const sb0 = hy1 + 1 + CONC.south + 1;
  let lockers: Area | null = null, lostFound: Area | null = null;
  {
    const lr: Rect = {x: T(PLAN.lockers[0]), y: sb0, w: T(PLAN.lockers[1]) - T(PLAN.lockers[0]), h: 10};
    if (free(lr, 0)) {
      lockers = area(lr, 0, 'concourse', 'retail-arcade', ceilOf(0, CLEAR.shop), 'Coin Lockers', {publicSpace: true, parent: south.id});
      door({x: lr.x + 2, y: sb0 - 1, w: lr.w - 4, h: 1}, south, lockers, CLEAR.shopfront, true);
    }
    const fr: Rect = {x: T(PLAN.lostFound[0]) + 1, y: sb0, w: T(PLAN.lostFound[1]) - T(PLAN.lostFound[0]) - 1, h: 8};
    if (free(fr, 0)) {
      lostFound = area(fr, 0, 'room', 'agent-office', ceilOf(0, CLEAR.back), 'Lost & Found', {publicSpace: false, parent: south.id});
      lostFound.purpose = 'agent-office';
      door({x: fr.x + 2, y: sb0 - 1, w: 3, h: 1}, south, lostFound, CLEAR.door, false);
    }
  }
  const sfS0 = carveStorefronts(k, [{hall: south, sides: ['S'], mix: 'retail', max: 6}, {hall: north, sides: ['N'], mix: 'kiosk', max: 3}], used, ['Sorakado']);

  // --- 7. The upper storeys' units, the Restaurant Street, the Bell Court -------------------------------------------------------
  const upper: Storefront[] = [];
  const unitOn = (P: Area, lv: number, s: Side, t0: number, t1: number, pool: readonly ShopUse[], max: number): number => {
    // P's canonical rect (P is stored mirrored)
    const pr: Rect = mirror ? {x: W - P.x - P.w, y: P.y, w: P.w, h: P.h} : {x: P.x, y: P.y, w: P.w, h: P.h};
    let n = 0, t = Math.max(t0, pr.x + 1) + rng.int(0, 2);
    const count = new Map<ShopUse, number>();
    while (t < Math.min(t1, pr.x + pr.w) - 6 && n < max) {
      const least = Math.min(...pool.map(u => count.get(u) ?? 0));
      const use = rng.pick(pool.filter(u => (count.get(u) ?? 0) === least));
      const info = STORE_PURPOSES[use];
      const w = Math.min(rng.int(Math.max(6, info.w[0]), Math.max(7, info.w[1])), Math.min(t1, pr.x + pr.w) - t - 1);
      if (w < 6) break;
      let d = rng.int(Math.max(9, info.d[0]), Math.max(11, info.d[1]));
      const rectOf = (dd: number): Rect => (s === 'N' ? {x: t, y: pr.y - 1 - dd, w, h: dd} : {x: t, y: pr.y + pr.h + 1, w, h: dd});
      let r = rectOf(d);
      while (!free(r, lv) && d - 2 >= 8) { d -= 2; r = rectOf(d); }
      const gap: Rect = s === 'N' ? {x: t, y: pr.y - 1, w, h: 1} : {x: t, y: pr.y + pr.h, w, h: 1};
      if (!free(r, lv) || !rock(gap, lv)) { t += 2; continue; }
      const sf = shopfront(P, lv, MS(s), M(gap), M(r), use);
      upper.push(sf);
      count.set(use, (count.get(use) ?? 0) + 1);
      n++;
      t += w + 1;
    }
    return n;
  };
  const shopfront = (P: Area, lv: number, s: Side, gap: Rect, r: Rect, use: ShopUse): Storefront => {
    const info = STORE_PURPOSES[use];
    const food = info.category === 'food';
    const shutter = info.glazed ? 'open' as const : rng.weighted([['open', 0.65], ['partial', 0.35]] as const);
    const head = r2(rng.range(2.55, 2.8)), fasciaTop = r2(Math.min(head + rng.range(0.55, 0.75), P.ceil - bases[lv] - 0.15));
    const ow = gap.w + gap.h - 1;
    const glazed = info.glazed && ow >= 6;
    const entryW = Math.min(ow - 2, rng.int(2, 3));
    const e0 = !glazed ? 0 : rng.chance(0.5) ? 1 : Math.floor((ow - entryW) / 2);
    const sf: Storefront = {
      id: -1, hall: P.id, side: s, unit: -1, ox: gap.x, oy: gap.y, ow: gap.w, oh: gap.h, ux: r.x, uy: r.y, uw: r.w, uh: r.h,
      use, food, name: terminalShopName(use, used, rng), shutter, head, shutterY: shutter === 'partial' ? r2(rng.range(1.95, 2.2)) : head, fasciaTop,
      sign: shutter === 'open' ? rng.weighted([['lit', 0.45], ['dim', 0.35], ['dead', 0.2]] as const) : rng.weighted([['dim', 0.4], ['dead', 0.6]] as const),
      glazed, entry: glazed ? [e0, e0 + entryW] : [0, ow], color: rng.pick(info.colors), backDoor: -1, style: 'slat',
      level: lv, baseY: bases[lv],
    };
    const unit = k.addArea(r, 'room', food ? 'eatery' : 'shop', ceilOf(lv, CLEAR.shop), P.id, {...opt(lv), label: sf.name, publicSpace: true});
    unit.purpose = use;
    sf.unit = unit.id;
    k.carveDoor(gap, P, unit, sf.shutter === 'partial' ? sf.shutterY : head, false, {shopfront: true});
    k.reserve(gap.h === 1 ? {x: gap.x - 1, y: gap.y, w: gap.w + 2, h: 1} : {x: gap.x, y: gap.y - 1, w: 1, h: gap.h + 2});
    return sf;
  };
  /** Back-of-house rooms off the wall `s` of hall `P` (storey `lv`) where the rock is free: staff rooms, storage, utility, closets. */
  function rooms(P: Area, lv: number, s: Side, target: number): number {
    const pr: Rect = mirror ? {x: W - P.x - P.w, y: P.y, w: P.w, h: P.h} : {x: P.x, y: P.y, w: P.w, h: P.h};
    const types: [Area['type'], 'room' | 'closet', string, number][] = [['storage', 'room', 'Storage room', 3], ['crew-room', 'room', 'Staff room', 2],
      ['utility', 'room', 'Utility room', 1.5], ['stock-room', 'room', 'Stock room', 2], ['supply-closet', 'closet', 'Supply closet', 1], ['janitor-closet', 'closet', 'Janitor closet', 1]];
    let n = 0;
    for (let t = pr.x + 2; t < pr.x + pr.w - 8 && n < target; t += 3) {
      const [type, kind, label] = rng.weighted(types.map(q => [q, q[3]] as const));
      const along = kind === 'closet' ? rng.int(5, 7) : rng.int(9, 14), deep = kind === 'closet' ? rng.int(5, 6) : rng.int(8, 12);
      if (t + along > pr.x + pr.w - 1) break;
      const r: Rect = s === 'N' ? {x: t, y: pr.y - 1 - deep, w: along, h: deep} : {x: t, y: pr.y + pr.h + 1, w: along, h: deep};
      const gap: Rect = s === 'N' ? {x: t + 1, y: pr.y - 1, w: 3, h: 1} : {x: t + 1, y: pr.y + pr.h, w: 3, h: 1};
      if (!free(r, lv) || !rock(gap, lv) || k.reserved[M(gap).y * W + M(gap).x]) continue;
      const a = area(r, lv, kind, type, ceilOf(lv, CLEAR.back), label, {publicSpace: false, parent: P.id});
      door(gap, P, a, CLEAR.door, false, P.publicSpace ? {staff: true} : {});
      n++;
      t += along;
    }
    return n;
  }
  // storey 3 north: the Restaurant Street behind the gallery (west of the court), its eateries on the north side
  let restaurantStreet: Area | null = null;
  {
    const rx0 = T(0.04), rx1 = cx0 - 2;
    const rr: Rect = {x: rx0, y: hy0 - GAL - 1 - 8, w: rx1 - rx0, h: 8};
    if (free(rr, 3)) {
      restaurantStreet = area(rr, 3, 'concourse', 'food-court', ceilOf(3, CLEAR.shopfront + 0.4), 'Restaurant Street', {publicSpace: true, role: 'food-hall'});
      for (const t of [0.15, 0.5, 0.85]) door({x: rx0 + Math.round((rx1 - rx0) * t) - 4, y: hy0 - GAL - 1, w: 8, h: 1}, galN[3], restaurantStreet, CLEAR.shopfront, true);
      unitOn(restaurantStreet, 3, 'N', rx0, rx1, ['noodles', 'sushi', 'noodles', 'bakery', 'deli', 'coffee'], 6);
    }
  }
  // storey 1 south: the Bell Court behind the gallery where the Gate Bridge lands
  let bellCourt: Area | null = null;
  {
    const br: Rect = {x: gx0 - 4, y: hy1 + GAL + 1, w: gateW + 8, h: 14};
    if (free(br, 1)) {
      bellCourt = area(br, 1, 'concourse', 'concourse', ceilOf(1, CLEAR.gallery), 'Bell Court', {publicSpace: true});
      door({x: gx0, y: hy1 + GAL, w: gateW, h: 1}, galS[1], bellCourt, CLEAR.shopfront, true);
    }
  }
  // the north building's back of house on storeys 1..3: a service corridor behind the deepest units (west and east of the court /
  // the gardeners' core; storey 3 west is the Restaurant Street's), a staff passage from each corridor's outer end down to the gallery
  const UNIT_MAX = 16;
  const svcRows = {y: hy0 - GAL - 1 - UNIT_MAX - 1 - 4, h: 4};
  const corridors: {lv: number; area: Area}[] = [];
  const service = (lv: number, x0: number, x1: number, endAt: 'lo' | 'hi') => {
    if (x1 - x0 < 24) return;
    const cr: Rect = {x: x0, y: svcRows.y, w: x1 - x0, h: svcRows.h};
    if (!free(cr, lv)) return;
    const c = area(cr, lv, 'service', 'service-corridor', ceilOf(lv, CLEAR.back), 'Service corridor', {publicSpace: false});
    const px = endAt === 'lo' ? x0 : x1 - 3;
    const pr: Rect = {x: px, y: svcRows.y + svcRows.h, w: 3, h: hy0 - GAL - 1 - (svcRows.y + svcRows.h)};
    if (!rock(pr, lv)) return;
    const pa = area(pr, lv, 'service', 'service-corridor', ceilOf(lv, CLEAR.back), 'Service corridor', {publicSpace: false, parent: c.id});
    door({x: px, y: hy0 - GAL - 1, w: 3, h: 1}, galN[lv], pa, CLEAR.door, false, {staff: true});
    corridors.push({lv, area: c});
  };
  for (const lv of [1, 2, 3]) {
    if (lv !== 3) service(lv, hx0 + 3, cx0 - 2, 'lo');
    service(lv, coreR.x + CORE_W + 2, hx1 - 3, 'hi');
  }
  const RETAIL: readonly ShopUse[] = ['convenience', 'pharmacy', 'phone', 'keys', 'tech', 'florist', 'newsstand'];
  const CAFES: readonly ShopUse[] = ['coffee', 'bakery', 'juice', 'donut', 'newsstand', 'florist'];
  unitOn(galN[1], 1, 'N', hx0 + 2, hx1 - 2, RETAIL, 9);
  unitOn(galN[2], 2, 'N', hx0 + 2, hx1 - 2, CAFES, 9);
  unitOn(galN[3], 3, 'N', cx1 + 2, hx1 - 2, ['coffee', 'noodles', 'sushi', 'tech'], 4);
  unitOn(galS[1], 1, 'S', hx0 + 2, hx1 - 2, RETAIL, 8);
  unitOn(galS[2], 2, 'S', hx0 + 2, hx1 - 2, CAFES, 8);
  // back doors from the corridors into the units that reach them; back rooms behind the corridors
  for (const {lv, area: c} of corridors) {
    for (const sf of upper) {
      if (sf.level !== lv || sf.unit < 0 || sf.side !== 'N') continue;
      const u = k.areas[sf.unit];
      if (u.y !== svcRows.y + svcRows.h + 1) continue;
      const d = k.connect(c, u, 3, 2.3, {arch: false, pick: rng.chance(0.5) ? 0.2 : 0.8, extra: {staff: true}});
      if (d) sf.backDoor = d.id;
    }
    rooms(c, lv, 'N', rng.int(2, 4));
  }
  // rooms off the public halls' leftover walls (both buildings, every storey)
  for (const lv of [1, 2, 3]) rooms(galS[lv], lv, 'S', lv === 3 ? 4 : 1);
  rooms(south, 0, 'S', 2);
  rooms(north, 0, 'N', 2);
  if (bellCourt) rooms(bellCourt, 1, 'S', 1);

  // --- 8. The north roof (storey 4, open sky) and the roof farm (storey 5) ------------------------------------------------------
  const roofY0 = MARGIN + 2, roofH = hy0 - roofY0;
  const roofStair = carveRun('roof-stair', bankAt(PLAN.runsN[3], 'N'), 3, 4, 'x', 'hi', 'stair', runLabel('stair', 3, 4), SKY_TOP, 6);
  if (!roofStair) return fail('roof stair');
  const bx0 = T(PLAN.farm[0]), bx1 = T(PLAN.farm[1]);
  const block: Rect = {x: bx0, y: roofY0 + 6, w: bx1 - bx0, h: roofH - 6 - 12};
  hold(block, [4]);
  const skylight: Rect = voidR;
  const stairRect = M(bankAt(PLAN.runsN[3], 'N'));
  const coreHole: Rect = {x: coreR.x - 1, y: coreR.y - 1, w: coreR.w + 2, h: coreR.h + 2};
  const longR: Rect = {x: bx0 + 3, y: block.y + block.h, w: RUN6.cells, h: 5};
  const canon = (m: Rect): Rect => (mirror ? {x: W - m.x - m.w, y: m.y, w: m.w, h: m.h} : m);
  const holes = [skylight, coreHole, block, longR, canon(stairRect)];
  const rill: Area[] = [], garden: Area[] = [], deckA: Area[] = [];
  const zone = (x0: number, x1: number, label: string, into: Area[]) => {
    for (const p of minus({x: x0, y: roofY0, w: x1 - x0, h: roofH}, holes)) {
      if (!rock(p, 4)) continue;
      into.push(area(p, 4, 'concourse', 'concourse', SKY_TOP, label, {publicSpace: true}));
    }
  };
  zone(hx0 + 2, T(PLAN.rill[0]), 'Roof deck', deckA);
  zone(T(PLAN.rill[0]), T(PLAN.rill[1]), 'Rill Terrace', rill);
  zone(T(PLAN.garden[0]), T(PLAN.garden[1]), 'Stone Garden', garden);
  zone(T(PLAN.garden[1]), hx1 - 2, 'Roof deck', deckA);
  if (!rill.length || !garden.length) return fail('roof');
  // the gardeners' gate: the core's storey-4 landing (end A) opens west into the Stone Garden behind its bamboo screen
  const gateTo = garden.find(a => { const c = canon(a); return c.x + c.w === coreHole.x && c.y <= coreR.y && c.y + c.h >= coreR.y + CORE.landing; });
  if (!gateTo) return fail('garden gate');
  // the core hole's west margin column is rock: the gate opens across it
  const gardenGate = door({x: coreR.x - 1, y: coreR.y, w: 1, h: CORE.landing}, gateTo, k.areas[landings[4]], CLEAR.door, false, {staff: true});
  // the farm block: the greenhouse inside (storey 4), the farm on its roof (storey 5), the long open stair along its south face
  const gh: Rect = {x: block.x + 1, y: block.y + 1, w: block.w - 2, h: block.h - 2};
  const greenhouse = area(gh, 4, 'room', 'storage', r2(bases[5] - SLAB), 'Greenhouse', {publicSpace: true});
  const farm = area(block, 5, 'concourse', 'concourse', SKY_TOP, 'Roof Farm', {publicSpace: true});
  const pieceAt = (list: readonly Area[], x: number, y: number) => list.find(a => { const c = canon(a); return x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h; });
  const deckSouth = pieceAt(deckA, block.x + block.w - 5, block.y + block.h);
  if (!deckSouth) return fail('greenhouse door');
  door({x: block.x + block.w - 6, y: block.y + block.h - 1, w: 3, h: 1}, deckSouth, greenhouse, CLEAR.door, false);
  const longStair = carveRun('long-stair', longR, 4, 5, 'x', 'hi', 'stair', 'The Long Stair · Roof – Roof Farm', SKY_TOP, 5);
  if (!longStair) return fail('long stair');
  const roofTops = new Float32Array(W * H);
  const setTops = (r: Rect, y: number) => { const m = M(r); for (let yy = m.y; yy < m.y + m.h; yy++) for (let x = m.x; x < m.x + m.w; x++) roofTops[yy * W + x] = y; };
  setTops(block, bases[5]);
  setTops(coreHole, r2(bases[4] + CLEAR.core + 0.5));
  // (the storey-4 cells the roof never covers — over the court void: the skylight's upstand stands at the parapet)

  // --- 9. The column stack: every open band capped one SLAB under the next band up -----------------------------------------------
  const air = Array.from({length: TERMINAL_LEVELS}, () => new Uint8Array(W * H));
  stackColumns(k.levelGrids.slice(0, TERMINAL_LEVELS), air, 0, 0, W, H, SKY_TOP);

  // storefront ids: the ground floor's (both carves) then the upper storeys', in one list
  const storefronts: Storefront[] = [];
  for (const sf of [...sfL0.storefronts, ...sfS0.storefronts, ...upper]) {
    sf.id = storefronts.length;
    if (sf.unit >= 0) k.areas[sf.unit].storefront = sf.id;
    storefronts.push(sf);
  }
  // the ground floor's tenants take the terminal's own names (the station catalogue's are North American)
  const nr = rng.fork('terminal-shop-names');
  for (const sf of [...sfL0.storefronts, ...sfS0.storefronts]) {
    used.delete(sf.name);
    sf.name = terminalShopName(sf.use, used, nr);
    if (sf.unit >= 0) k.areas[sf.unit].label = sf.name;
  }
  return {
    f, bases, hx0, hx1, hy0, hy1, platforms: {p1, island, p4}, beds, concourse: {north, south},
    galleries: {north: galN.filter(Boolean), south: galS.filter(Boolean)}, bridges: {gate, plaza, sky}, plaza: {areas: plazaPieces, well}, runs,
    court: {floor: courtFloor, void: voidR, stair: hill, balconies, mouth: {x: cx0 - 1, y: aY, w: 1, h: 5}, waterClock},
    alley: {hall: alley, mouth, corridor, kitchen},
    core: {rect: coreR, landings, crestDoor: crest.id, gardenGate: gardenGate.id, pump},
    lockers, lostFound, bellCourt, restaurantStreet,
    roof: {rill, garden, deck: deckA, greenhouse, farm, skylight, block, stair: roofStair},
    storefronts, links, roofTops,
  };
}
