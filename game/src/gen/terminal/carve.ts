// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL's carve — the frame cut into a fresh Kit (cells; canvas = grid,
// fixed crop origin). Slice A: the train hall's platform storey (platform 1 | bed A | island 2·3 | bed B | platform 4 under one tall band
// up to the canopy) and the two ground-floor gate concourses behind the side platforms, joined to them through ticket-gate lines.

import type {Rng} from '../../core/rng';
import {CELL, VOID} from '../grid';
import type {Kit, TrenchCells} from '../stationKit';
import {TRENCH_DEPTH, type Area, type Rect} from '../stationTypes';
import {CANOPY, CLEAR, HALL, HALL_DEPTH, MARGIN, STOREY, TERMINAL_BASES, TIP, terminalCanvas, type TerminalFrame} from './frame';
import {SLAB} from '../levelGen';

export interface TerminalCarve {
  f: TerminalFrame;
  bases: readonly number[];
  /** Hall extent (cells, exclusive ends): gables at x = hx0 / hx1, building faces at y = hy0 (north) / hy1 (south). */
  hx0: number; hx1: number; hy0: number; hy1: number;
  platforms: {p1: Area; island: Area; p4: Area};
  beds: TrenchCells[];
  concourse: {north: Area; south: Area};
}

/** Why the last attempts failed (QA / tests). */
export const TERMINAL_CARVE_FAILS: Record<string, number> = {};
const fail = (why: string): null => { TERMINAL_CARVE_FAILS[why] = (TERMINAL_CARVE_FAILS[why] ?? 0) + 1; return null; };

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Carves the terminal into `k` (its level grids sized by terminalCanvas(f)); null when the programme does not fit (the caller re-rolls). */
export function carveTerminal(k: Kit, f: TerminalFrame, rng: Rng): TerminalCarve | null {
  void rng;
  const {W, H} = terminalCanvas(f);
  if (k.g.w !== W || k.g.h !== H) return fail('canvas size');
  const M = (r: Rect): Rect => (f.mirror ? {x: W - r.x - r.w, y: r.y, w: r.w, h: r.h} : r);
  const g0 = k.grid(0);
  const hx0 = MARGIN, hx1 = MARGIN + f.L;
  const hy0 = MARGIN + f.ND, hy1 = hy0 + HALL_DEPTH;
  const top = CANOPY.top;

  // --- 1. The platform storey of the hall: two-track beds between three platforms, one band up to the canopy ---------------------
  const yA = hy0 + HALL.p1, yI = yA + HALL.bed, yB = yI + HALL.island, y4 = yB + HALL.bed;
  const beds: TrenchCells[] = [];
  const px0 = hx0 + TIP, px1 = hx1 - TIP;
  for (const y0 of [yA, yB]) {
    for (let y = y0; y < y0 + HALL.bed; y++) for (let x = hx0; x < hx1; x++) {
      const i = g0.idx(x, y);
      g0.cells[i] = VOID; g0.ceil[i] = top; g0.floor[i] = -TRENCH_DEPTH;
    }
    // world tracks 2 m and 6 m south of the bed's north edge (the platform faces 2.0 m from the nearest track: gen/playerTrain.ts)
    const t: TrenchCells = {x0: hx0, x1: hx1, y0, y1: y0 + HALL.bed, px0, px1, tracks: [y0 * CELL + 2.0, y0 * CELL + 6.0], third: [1, -1], columns: false, ceil: top};
    k.trenches.push(t);
    beds.push(t);
  }
  g0.voidFloor = -TRENCH_DEPTH;
  const p1 = k.addArea({x: px0, y: hy0, w: px1 - px0, h: HALL.p1}, 'platform', 'platform', top, -1, {label: 'Platform 1', paid: true});
  p1.edge = 'S'; p1.platformNo = 1;
  const island = k.addArea({x: px0, y: yI, w: px1 - px0, h: HALL.island}, 'platform', 'platform', top, -1, {label: 'Platforms 2 · 3', paid: true});
  island.edge = 'NS'; island.platformNo = 2;
  const p4 = k.addArea({x: px0, y: y4, w: px1 - px0, h: HALL.p4}, 'platform', 'platform', top, -1, {label: 'Platform 4', paid: true});
  p4.edge = 'N'; p4.platformNo = 4;
  if (y4 + HALL.p4 !== hy1) return fail('hall section');

  // --- 2. The gate concourses: the ground floor of each building behind its side platform ----------------------------------------
  const ceil0 = r2(TERMINAL_BASES[1] - SLAB);
  if (ceil0 < CLEAR.concourse) return fail('concourse clear');
  const cd = 24;
  const north = k.addArea(M({x: hx0 + 2, y: hy0 - 1 - cd, w: f.L - 4, h: cd}), 'concourse', 'concourse', ceil0, -1, {label: 'North Concourse', role: 'great-hall'});
  const south = k.addArea(M({x: hx0 + 2, y: hy1 + 1, w: f.L - 4, h: cd - 4}), 'concourse', 'concourse', ceil0, -1, {label: 'South Concourse', role: 'great-hall'});
  // ticket-gate lines: three gate banks between each side platform and its concourse
  for (const pick of [0.12, 0.5, 0.88]) {
    if (!k.fareLine(p1, north, 4, pick)) return fail('north gates');
    if (!k.fareLine(p4, south, 4, pick)) return fail('south gates');
  }
  void STOREY;
  return {f, bases: TERMINAL_BASES, hx0, hx1, hy0, hy1, platforms: {p1, island, p4}, beds, concourse: {north, south}};
}
