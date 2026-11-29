// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL's own furnishing of its signature spaces (after the station
// dresser, before the populations / lighting / traversal finishing; own RNG fork). The station dresser never touches these areas: their
// cells are HELD while it runs (holdTerminalAreas, the Skyways / Office hold mechanism), so nothing generic lands in them, and then:
//  - the CLOCK PLAZA (storey 2): the two Meeting Clocks side by side south of the well, benches facing each, the roofed message board
//    between them, a departure board at the well's balustrade, a kissa's bistro tables, trees and palms at the deck's corners;
//  - the GATE BRIDGE (storey 1): two departure boards on the centre line (one read from each building), back-to-back benches and two
//    trees between them; the SKY WALK (storey 3): a couple of benches along its glazed tube;
//  - the HILL COURT (storey 0): the stone water clock against the court's north wall (the record's spot) between two stone lanterns,
//    two fig-tree bench rings either side of the axis from the Hill Stair to the clock, benches; its balconies: a bench each;
//  - the FOOD ALLEY (storey 0) and the RESTAURANT STREET (storey 3): paper lanterns hung along the centre line (never at a fixture or a
//    hung sign); the COIN LOCKERS: banks of lockers along the walls (openable, finite contents from the loot tables), a bench; the LOST
//    & FOUND: shelving, totes and cartons; the BELL COURT (storey 1): the bell frame facing the gallery door between stone lanterns;
//  - the ROOF (storey 4): the Stone Garden's shrine, rocks, lanterns, basin and bamboo screens; the Rill Terrace's channel (segments
//    with crossing gaps every few metres), benches and trees; roof-deck plant (HVAC, a dish, a water tower); the Greenhouse's plant
//    benches, palms, a wheelbarrow and totes; the ROOF FARM (storey 5): a grid of raised beds with paths, wind turbines, totes;
//  - a departure board in each gate concourse.
// Everything goes through the placement kit (door zones, stair approaches, link landings, aperture setbacks, connectivity) and is then
// lifted onto its storey's floor. Holders among them (lockers, totes, cartons, bins) take finite seeded contents from the loot tables
// like every other holder (items/lootTables.ts HOLDER tables): no literal item lists here.

import type {Rng} from '../../core/rng';
import {CELL} from '../grid';
import {holdCells} from '../office/transit';
import {areaLevel, begin, commit, makePlaceCtx, placeAgainstWall, rollback, rowAlongWall, tryPlaceProp, type PlaceCtx, type PlaceOpts} from '../placeKit';
import {PROP_DEFS, type PropKind, type PropPlacement} from '../props';
import type {Area, StationLayout} from '../stationTypes';
import type {Side} from '../stationTypes';
import type {TerminalCarve} from './carve';
import {TERMINAL_KIND_SIZE} from './kinds';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const Q = Math.PI / 2;

/** Counts of the pass (QA / tests): placed per kind and the spots refused. */
export interface TerminalDressStats { placed: Record<string, number>; refused: number; lanterns: number }

/** The areas the terminal dresses itself (held from the station dresser). */
export function terminalOwnAreas(tc: TerminalCarve): number[] {
  const out = [tc.bridges.gate.id, tc.bridges.sky.id, ...tc.plaza.areas.map(a => a.id), tc.court.floor.id, ...tc.court.balconies.flat().map(a => a.id),
    tc.alley.hall.id, ...[tc.lockers, tc.lostFound, tc.bellCourt, tc.roof.greenhouse, tc.roof.farm].filter((a): a is Area => !!a).map(a => a.id),
    ...tc.roof.rill.map(a => a.id), ...tc.roof.garden.map(a => a.id), ...tc.roof.deck.map(a => a.id)];
  return [...new Set(out)];
}

/** Blocks every cell of `ids` on its storey (the station dresser then leaves them alone); returns the release. */
export function holdTerminalAreas(layout: StationLayout, ids: readonly number[]): () => void {
  const zones: {level: number; cells: number[]}[] = [];
  for (const id of ids) {
    const a = layout.areas[id];
    if (!a) continue;
    const lv = areaLevel(a), g = layout.levels[lv].grid, cells: number[] = [];
    for (let y = a.y; y < a.y + a.h; y++) for (let x = a.x; x < a.x + a.w; x++) if (g.inBounds(x, y) && g.area[g.idx(x, y)] === id) cells.push(g.idx(x, y));
    zones.push({level: lv, cells});
  }
  return holdCells(layout, zones);
}

interface D {
  layout: StationLayout;
  rng: Rng;
  st: TerminalDressStats;
  ctx: (a: Area) => PlaceCtx;
  place: (a: Area, kind: PropKind, x: number, z: number, rot: number, o?: PlaceOpts) => PropPlacement | null;
}

/** World centre / extent of an area (m). */
const ctr = (a: Area) => ({x: (a.x + a.w / 2) * CELL, z: (a.y + a.h / 2) * CELL, w: a.w * CELL, d: a.h * CELL, x0: a.x * CELL, z0: a.y * CELL, x1: (a.x + a.w) * CELL, z1: (a.y + a.h) * CELL});
const largest = (list: readonly Area[]) => list.reduce<Area | null>((b, a) => (!b || a.w * a.h > b.w * b.h ? a : b), null);
const snap = (v: number) => r3(Math.round(v / 0.25) * 0.25);

/** Furnishes the held areas (call after the station dresser and the hold's release). */
export function dressTerminal(layout: StationLayout, tc: TerminalCarve, rng: Rng): TerminalDressStats {
  const st: TerminalDressStats = {placed: {}, refused: 0, lanterns: 0};
  const ctxs = new Map<number, PlaceCtx>();
  const ctx = (a: Area) => { const lv = areaLevel(a); let c = ctxs.get(lv); if (!c) ctxs.set(lv, (c = makePlaceCtx(layout, rng, lv))); return c; };
  const mark = layout.props.length;
  const d: D = {
    layout, rng, st, ctx,
    place: (a, kind, x, z, rot, o = {}) => {
      const p = tryPlaceProp(ctx(a), a, kind, snap(x), snap(z), rot, o);
      if (p) st.placed[kind] = (st.placed[kind] ?? 0) + 1; else st.refused++;
      return p;
    },
  };
  clockPlaza(d, tc);
  bridges(d, tc);
  hillCourt(d, tc);
  hangLanterns(d, tc.alley.hall);
  if (tc.restaurantStreet) hangLanterns(d, tc.restaurantStreet);
  lockers(d, tc);
  bellCourt(d, tc);
  roof(d, tc);
  farm(d, tc);
  concourseBoards(d, tc);
  // onto each storey's floor (the station dresser's liftLevels has run; storey 0 is lifted by finishTraversal)
  for (let i = mark; i < layout.props.length; i++) {
    const p = layout.props[i];
    if (!p.level) continue;
    const g = layout.levels[p.level].grid, [cx, cy] = g.cellOf(p.x, p.z);
    p.y = r3(p.y + (g.inBounds(cx, cy) ? g.floorOf(g.idx(cx, cy)) : layout.levels[p.level].baseY));
  }
  return st;
}

/** Up to `n` of `kind` at random spots inside `a` (inset `pad` m, `gap` m apart, each with a walking ring). */
function scatter(d: D, a: Area, kind: PropKind, n: number, o: {pad?: number; gap?: number; ring?: number; rots?: readonly number[]; variant?: () => number; avoid?: {x: number; z: number; r: number}[]} = {}): number {
  const c = ctr(a), pad = o.pad ?? 1.5, gap = o.gap ?? 2.5, pts: {x: number; z: number}[] = [];
  let placed = 0;
  for (let t = 0; t < n * 12 && placed < n; t++) {
    if (c.w - 2 * pad < 0.5 || c.d - 2 * pad < 0.5) break;
    const x = d.rng.range(c.x0 + pad, c.x1 - pad), z = d.rng.range(c.z0 + pad, c.z1 - pad);
    if (pts.some(p => Math.hypot(p.x - x, p.z - z) < gap) || o.avoid?.some(q => Math.hypot(q.x - x, q.z - z) < q.r)) continue;
    const p = tryPlaceProp(d.ctx(a), a, kind, snap(x), snap(z), o.rots ? d.rng.pick(o.rots) : 0, {ring: o.ring ?? 0.8, variant: o.variant?.()});
    if (!p) continue;
    pts.push({x, z});
    placed++;
    d.st.placed[kind] = (d.st.placed[kind] ?? 0) + 1;
  }
  return placed;
}

/** A bench at `(x, z)` facing the point `(fx, fz)` (quarter turns). */
function benchFacing(d: D, a: Area, x: number, z: number, fx: number, fz: number, kind: PropKind = 'mallBench'): PropPlacement | null {
  const dx = fx - x, dz = fz - z;
  const rot = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? Q : -Q) : (dz > 0 ? 0 : Math.PI);
  return d.place(a, kind, x, z, rot, {ring: 0.5});
}

// ---------------------------------------------------------------------------------------------
// The bridge decks

function clockPlaza(d: D, tc: TerminalCarve): void {
  const deck = largest(tc.plaza.areas);
  if (!deck) return;
  const c = ctr(deck), W = d.layout.grid.w;
  const wr = tc.f.mirror ? {x: W - tc.plaza.well.x - tc.plaza.well.w, y: tc.plaza.well.y, w: tc.plaza.well.w, h: tc.plaza.well.h} : tc.plaza.well;
  const wellS = (wr.y + wr.h) * CELL, wellX = (wr.x + wr.w / 2) * CELL;
  // the two Meeting Clocks: either side of the deck's centre line, a third of the way from the well's balustrade into the deck
  const south = wellS > c.z0 + 1 && wellS < c.z1 - 1 ? wellS : c.z0;
  const cz = south + Math.min(9, (c.z1 - south) * 0.35), half = Math.min(4.5, c.w * 0.18);
  const clocks: {x: number; z: number}[] = [];
  for (const [k, sx] of [[0, 1], [1, -1]] as const) {
    const x = wellX + sx * half;
    if (d.place(deck, 'tmMeetingClock', x, cz, 0, {ring: 1.2, variant: k})) clocks.push({x, z: cz});
  }
  for (const k of clocks) {
    const off = TERMINAL_KIND_SIZE.tmMeetingClock.w / 2 + 2.0;
    benchFacing(d, deck, k.x + off * Math.sign(k.x - wellX || 1), k.z, k.x, k.z);
    benchFacing(d, deck, k.x, k.z + off, k.x, k.z);
  }
  // the message board between the clocks (read from the south), the departure board at the well's balustrade
  d.place(deck, 'tmMessageBoard', wellX, cz + 2.2, 0, {ring: 0.6, front: 1.0});
  d.place(deck, 'tmDepartureBoard', wellX, south + 2.0, 0, {ring: 0.6, front: 1.2});
  // the kissa's tables in the deck's far corner (a table and two chairs each: all or nothing)
  const ex = c.x1 - 4, ez = c.z1 - 4;
  let sets = 0;
  for (let t = 0; t < 14 && sets < 4; t++) {
    const x = ex - d.rng.range(0, Math.min(8, c.w / 3)), z = ez - d.rng.range(0, Math.min(8, c.d / 3));
    const cx = d.ctx(deck);
    begin(cx);
    const tbl = tryPlaceProp(cx, deck, 'cafeBistroTable', snap(x), snap(z), 0);
    const ok = tbl && tryPlaceProp(cx, deck, 'cafeChair', snap(x - 0.75), snap(z), Q) && tryPlaceProp(cx, deck, 'cafeChair', snap(x + 0.75), snap(z), -Q);
    if (ok) { commit(cx); sets++; d.st.placed.cafeBistroTable = (d.st.placed.cafeBistroTable ?? 0) + 1; d.st.placed.cafeChair = (d.st.placed.cafeChair ?? 0) + 2; } else rollback(cx);
  }
  // trees at the deck's corners, palms and bins about it
  for (const [x, z] of [[c.x0 + 2.5, c.z1 - 2.5], [c.x1 - 2.5, c.z1 - 2.5], [c.x0 + 2.5, south + 2.5], [c.x1 - 2.5, south + 2.5]]) d.place(deck, 'planterTree', x, z, 0, {ring: 0.6});
  const avoid = clocks.map(k => ({...k, r: 4}));
  scatter(d, deck, 'skyDPottedPalm', 3, {pad: 2, gap: 5, avoid});
  scatter(d, deck, 'bin', 2, {pad: 2, gap: 8, avoid});
  // the narrow pieces round the well: a bench or two looking down into it
  for (const a of tc.plaza.areas) if (a !== deck) scatter(d, a, 'mallBench', a.w * a.h > 120 ? 2 : 0, {pad: 1.2, gap: 4, rots: [0, Math.PI]});
}

function bridges(d: D, tc: TerminalCarve): void {
  const gate = tc.bridges.gate, c = ctr(gate);
  d.place(gate, 'tmDepartureBoard', c.x, c.z0 + c.d / 3, 0, {ring: 0.6, front: 1.2});
  d.place(gate, 'tmDepartureBoard', c.x, c.z0 + (2 * c.d) / 3, Math.PI, {ring: 0.6, front: 1.2});
  d.place(gate, 'mallBench', c.x, c.z - 0.42, Math.PI, {ring: 0.4});
  d.place(gate, 'mallBench', c.x, c.z + 0.42, 0, {ring: 0.4});
  for (const sx of [-1, 1]) d.place(gate, 'planterTree', c.x + sx * Math.min(3.5, c.w * 0.3), c.z, 0, {ring: 0.6});
  const sky = tc.bridges.sky, s = ctr(sky);
  for (const t of [1 / 3, 2 / 3]) d.place(sky, 'mallBench', s.x, s.z0 + t * s.d, Q, {ring: 0.4});
}

// ---------------------------------------------------------------------------------------------
// The Hill Court

function hillCourt(d: D, tc: TerminalCarve): void {
  const court = tc.court.floor, c = ctr(court), W = d.layout.grid.w;
  const wc = tc.court.waterClock, wx = (tc.f.mirror ? W - wc.x : wc.x) * CELL, wz = wc.y * CELL;
  const clock = TERMINAL_KIND_SIZE.tmWaterClock;
  d.place(court, 'tmWaterClock', wx, wz + clock.d / 2 + 0.04, 0, {checkZone: false, front: 1.0});
  for (const sx of [-1, 1]) d.place(court, 'tmStoneLantern', wx + sx * (clock.w / 2 + 1.0), wz + 1.0, 0, {ring: 0.4});
  // the fig rings either side of the axis between the stair and the clock (bench-planters where a ring does not fit)
  const stair = d.layout.areas[tc.court.stair.area];
  const sz0 = stair ? stair.y * CELL : c.z1 - 8;
  const fz = (wz + clock.d + sz0) / 2, fdx = Math.min(7, c.w * 0.28);
  for (const sx of [-1, 1]) {
    if (!d.place(court, 'skyDFigTree', wx + sx * fdx, fz, 0, {ring: 0.8})) d.place(court, 'skyArchBenchPlanter', wx + sx * fdx, fz, 0, {ring: 0.8});
  }
  for (const sx of [-1, 1]) benchFacing(d, court, wx + sx * 2.6, fz, wx + sx * 10, fz);
  scatter(d, court, 'planterTree', 2, {pad: 2, gap: 6, avoid: [{x: wx, z: fz, r: 3}]});
  // the balconies: a bench against each one's back wall, facing the void
  const v = tc.court.void, vx = ((tc.f.mirror ? W - v.x - v.w : v.x) + v.w / 2) * CELL;
  for (const a of tc.court.balconies.flat()) {
    const b = ctr(a);
    const side: Side = b.z > c.z + 1 && a.w > a.h ? 'S' : b.x < vx ? 'W' : 'E';
    if (placeAgainstWall(d.ctx(a), a, 'mallBench', {sides: [side], tries: 8})) d.st.placed.mallBench = (d.st.placed.mallBench ?? 0) + 1;
  }
}

// ---------------------------------------------------------------------------------------------
// The Food Alley, the Restaurant Street, the lockers, the Bell Court

/** Paper lanterns along the area's long centre line (alternating red / white), their underside >= 2.3 m, never at a light or sign. */
function hangLanterns(d: D, a: Area): void {
  const c = ctr(a), lv = areaLevel(a), base = d.layout.levels[lv].baseY, size = TERMINAL_KIND_SIZE.tmPaperLantern;
  const y = r3(a.ceil - base - 0.12 - size.h);
  if (y < 2.3) return;
  const alongX = c.w >= c.d, len = alongX ? c.w : c.d, n = Math.floor((len - 1.6) / 1.6);
  const g = d.layout.levels[lv].grid;
  for (let k = 0; k <= n; k++) {
    const t = 0.8 + k * 1.6 + (len - 1.6 - n * 1.6) / 2;
    const x = alongX ? c.x0 + t : c.x, z = alongX ? c.z : c.z0 + t;
    const [cx, cy] = g.cellOf(x, z);
    if (!g.inBounds(cx, cy) || g.area[g.idx(cx, cy)] !== a.id) continue;
    if (d.layout.lights.some(l => l.area === a.id && Math.hypot(l.x - x, l.z - z) < 0.9)) continue;
    if (d.layout.signs.some(s => s.area === a.id && s.hang && Math.hypot(s.x - x, s.z - z) < 1.2)) continue;
    const p: PropPlacement = {kind: 'tmPaperLantern', x: r3(x), z: r3(z), y, rot: 0, area: a.id, hx: size.w / 2, hz: size.d / 2, h: size.h, blocksSight: false, variant: k % 2, mounted: true, ...(lv ? {level: lv} : {})};
    d.layout.props.push(p);
    d.st.lanterns++;
  }
}

function lockers(d: D, tc: TerminalCarve): void {
  const L = tc.lockers;
  if (L) {
    let n = 0;
    for (const side of ['S', 'W', 'E'] as const) n += rowAlongWall(d.ctx(L), L, side, 'staffLockers', {cluster: 4, gap: 0.8}).length;
    d.st.placed.staffLockers = (d.st.placed.staffLockers ?? 0) + n;
    const c = ctr(L);
    d.place(L, 'mallBench', c.x, c.z + 0.3, 0, {ring: 0.6});
  }
  const F = tc.lostFound;
  if (F) {
    for (const kind of ['officeShelf', 'officeShelf', 'storageTote', 'storageTote', 'cardboardBoxFlaps', 'cardboardBoxFlaps', 'storageTote'] as const) {
      if (placeAgainstWall(d.ctx(F), F, kind, {tries: 10})) d.st.placed[kind] = (d.st.placed[kind] ?? 0) + 1; else d.st.refused++;
    }
  }
}

function bellCourt(d: D, tc: TerminalCarve): void {
  const B = tc.bellCourt;
  if (!B) return;
  const c = ctr(B);
  // the frame faces the gallery door in the court's north wall (front -Z)
  d.place(B, 'tmBellFrame', c.x, c.z + 0.4, Math.PI, {ring: 1.0, front: 1.2});
  for (const sx of [-1, 1]) d.place(B, 'tmStoneLantern', c.x + sx * 2.6, c.z - 1.4, 0, {ring: 0.4});
  rowAlongWall(d.ctx(B), B, 'S', 'mallBench', {cluster: 1, gap: 2.5, max: 2}).forEach(() => { d.st.placed.mallBench = (d.st.placed.mallBench ?? 0) + 1; });
}

// ---------------------------------------------------------------------------------------------
// The roof (storey 4) and the farm (storey 5)

function roof(d: D, tc: TerminalCarve): void {
  const garden = largest(tc.roof.garden);
  if (garden) {
    const g = ctr(garden), shrine = TERMINAL_KIND_SIZE.tmRoofShrine;
    // the shrine near the garden's north parapet, facing into the garden; its basin beside the gate
    const sx = g.x + d.rng.range(-0.2, 0.2) * g.w;
    const sh = d.place(garden, 'tmRoofShrine', sx, g.z0 + 1.6 + shrine.d / 2, 0, {ring: 0.6});
    if (sh) d.place(garden, 'tmTsukubai', sh.x + shrine.w / 2 + 1.2, sh.z + shrine.d / 2 + 0.2, 0, {ring: 0.3});
    const avoid = sh ? [{x: sh.x, z: sh.z + shrine.d, r: 3.5}] : [];
    scatter(d, garden, 'tmGardenRock', 5, {pad: 2, gap: 3.5, ring: 0.6, rots: [0, Q, Math.PI, -Q], variant: () => d.rng.int(0, 2), avoid});
    scatter(d, garden, 'tmStoneLantern', 3, {pad: 2, gap: 5, ring: 0.5, avoid});
    scatter(d, garden, 'planterTree', 2, {pad: 2.5, gap: 6, avoid});
    for (let k = 0; k < 4; k++) if (placeAgainstWall(d.ctx(garden), garden, 'tmBambooScreen', {sides: ['N', 'S'], tries: 6})) d.st.placed.tmBambooScreen = (d.st.placed.tmBambooScreen ?? 0) + 1;
    for (const a of tc.roof.garden) if (a !== garden) scatter(d, a, 'tmGardenRock', a.w * a.h > 200 ? 2 : 0, {pad: 1.5, gap: 3, variant: () => d.rng.int(0, 2)});
  }
  const rill = largest(tc.roof.rill);
  if (rill) {
    const r = ctr(rill), seg = TERMINAL_KIND_SIZE.tmRillChannel.w;
    // the channel down the terrace's long axis: three segments, a stride's gap to cross, three more ...
    const alongX = r.w >= r.d, len = (alongX ? r.w : r.d) - 4, n = Math.floor(len / seg);
    for (let k = 0; k < n; k++) {
      if (k % 4 === 3) continue;
      const t = 2 + seg / 2 + k * seg + (len - n * seg) / 2;
      d.place(rill, 'tmRillChannel', alongX ? r.x0 + t : r.x, alongX ? r.z : r.z0 + t, alongX ? 0 : Q, {checkZone: false});
    }
    const avoid = [{x: r.x, z: r.z, r: 0}];
    for (const sz of [-1, 1]) for (const t of [0.3, 0.7]) {
      const x = alongX ? r.x0 + t * r.w : r.x + sz * 2.2, z = alongX ? r.z + sz * 2.2 : r.z0 + t * r.d;
      benchFacing(d, rill, x, z, alongX ? x : r.x, alongX ? r.z : z);
    }
    scatter(d, rill, 'planterTree', 3, {pad: 2, gap: 6, avoid});
    scatter(d, rill, 'skyArchBenchPlanter', 2, {pad: 2, gap: 8, rots: [0, Math.PI]});
  }
  const decks = [...tc.roof.deck].sort((a, b) => b.w * b.h - a.w * a.h);
  decks.forEach((a, k) => {
    if (placeAgainstWall(d.ctx(a), a, 'roofHvac', {tries: 10})) d.st.placed.roofHvac = (d.st.placed.roofHvac ?? 0) + 1;
    if (k === 0) scatter(d, a, 'waterTower', 1, {pad: 2.5, ring: 0.6});
    if (k <= 1) scatter(d, a, 'satelliteDish', 1, {pad: 2, ring: 0.5});
    scatter(d, a, 'mallBench', 1, {pad: 2, rots: [0, Math.PI]});
  });
  const gh = tc.roof.greenhouse;
  if (gh) {
    const c = ctr(gh), along = c.w >= c.d;
    let n = 0;
    for (const side of (along ? ['N', 'S'] : ['W', 'E']) as Side[]) n += rowAlongWall(d.ctx(gh), gh, side, 'skyDPlantBench', {cluster: 3, gap: 1.2, max: 6}).length;
    d.st.placed.skyDPlantBench = (d.st.placed.skyDPlantBench ?? 0) + n;
    scatter(d, gh, 'skyDPottedPalm', 2, {pad: 1.5, gap: 3});
    scatter(d, gh, 'skyDWheelbarrow', 1, {pad: 1.5, rots: [0, Q, Math.PI, -Q]});
    for (const kind of ['storageTote', 'storageTote', 'cardboardBoxFlaps'] as const) if (placeAgainstWall(d.ctx(gh), gh, kind, {tries: 10})) d.st.placed[kind] = (d.st.placed[kind] ?? 0) + 1;
  }
}

function farm(d: D, tc: TerminalCarve): void {
  const F = tc.roof.farm;
  if (!F) return;
  const c = ctr(F), bed = TERMINAL_KIND_SIZE.tmRaisedBed;
  // the bed grid: rows along x (1.4 m paths between rows, 1.0 m between beds), a 2 m walk all round inside the parapet
  const pitchX = bed.w + 1.0, pitchZ = bed.d + 1.4;
  const nx = Math.floor((c.w - 4 + 1.0) / pitchX), nz = Math.floor((c.d - 4 + 1.4) / pitchZ);
  const ox = c.x0 + (c.w - (nx * pitchX - 1.0)) / 2 + bed.w / 2, oz = c.z0 + (c.d - (nz * pitchZ - 1.4)) / 2 + bed.d / 2;
  for (let j = 0; j < nz; j++) {
    const crop = d.rng.int(0, 3);
    for (let i = 0; i < nx; i++) {
      if (j === Math.floor(nz / 2) && i === Math.floor(nx / 2)) continue; // (a cross path through the middle)
      d.place(F, 'tmRaisedBed', ox + i * pitchX, oz + j * pitchZ, 0, {variant: d.rng.chance(0.8) ? crop : d.rng.int(0, 3)});
    }
  }
  for (const [x, z] of [[c.x0 + 1.0, c.z0 + 1.0], [c.x1 - 1.0, c.z0 + 1.0]]) d.place(F, 'tmWindTurbine', x, z, 0, {checkZone: false});
  for (let k = 0; k < 2; k++) if (placeAgainstWall(d.ctx(F), F, 'tmTrellis', {sides: ['N'], tries: 6})) d.st.placed.tmTrellis = (d.st.placed.tmTrellis ?? 0) + 1;
  scatter(d, F, 'skyDWheelbarrow', 1, {pad: 1.2, ring: 0.4, rots: [0, Q]});
  for (const kind of ['storageTote', 'storageTote'] as const) if (placeAgainstWall(d.ctx(F), F, kind, {tries: 10})) d.st.placed[kind] = (d.st.placed[kind] ?? 0) + 1;
}

/** A departure board in each gate concourse, facing the hall (where the station dresser left room). */
function concourseBoards(d: D, tc: TerminalCarve): void {
  for (const [a, rot] of [[tc.concourse.north, 0], [tc.concourse.south, Math.PI]] as const) {
    const c = ctr(a);
    for (let t = 0; t < 10; t++) {
      const x = c.x + d.rng.range(-0.3, 0.3) * c.w, z = c.z + d.rng.range(-0.15, 0.15) * c.d;
      if (d.place(a, 'tmDepartureBoard', x, z, rot, {ring: 0.6, front: 1.5})) break;
    }
  }
  void PROP_DEFS;
}
