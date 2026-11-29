// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL's frame — the seeded proportions of one terminal (pure, cells
// unless noted; CELL = 0.5 m). Canonical orientation: the tracks run along world X, the NORTH gate building (low z) carries the roof
// gardens and the farm, the SOUTH gate building (high z) the coin-locker hall and the rail-view gallery. `mirror` swaps west / east.

import {Rng, hashString} from '../../core/rng';
import {terminalNameOf} from './names';

/** Storeys: 0 = platforms + the gate concourses, 1 = the Gate Bridge storey, 2 = the Clock Plaza storey, 3 = the Sky Walk storey,
 *  4 = the north building's roof terraces (open sky), 5 = the rooftop farm (open sky). */
export const TERMINAL_LEVELS = 6;
/** Storey height (m): floor k at y = STOREY * k. */
export const STOREY = 6.0;
export const TERMINAL_BASES: readonly number[] = Array.from({length: TERMINAL_LEVELS}, (_, i) => i * STOREY);
/** Clear heights above a storey floor (m). */
export const CLEAR = {concourse: 5.2, shop: 4.2, gallery: 5.2, back: 3.2, corridor: 3.4, core: 3.2, door: 2.3, shopfront: 3.4};
/** The canopy: springing line along the building faces and crown over the hall (absolute m); the hall band's top (rays, light). */
export const CANOPY = {springY: 23.0, apexY: 32.0, top: 32.0};
/** Open-sky band top over the roof terraces (absolute m: the Surface Run's SKY_CEIL convention, high over the terraces). */
export const SKY_TOP = 60;

/** Hall cross-section (cells, north -> south): platform 1 | bed A (two tracks) | island 2·3 | bed B (two tracks) | platform 4. */
export const HALL = {p1: 14, bed: 16, island: 22, p4: 14};
export const HALL_DEPTH = HALL.p1 + HALL.bed + HALL.island + HALL.bed + HALL.p4;
/** Platform tips stop this many cells short of the gables (0: the platforms run gable to gable — no solid corner columns in the hall). */
export const TIP = 0;
/** Canvas margin (cells) of solid rock / city round the carved terminal. */
export const MARGIN = 4;
/** Building sections (cells, from the hall face): the ground concourses' depth (N / S), the upper galleries' depth (incl. the open
 *  face row), the escalator strip inside a gallery / concourse (rows from the face: [STRIP0, STRIP0 + STRIPW)). */
export const CONC = {north: 24, south: 20};
export const GAL = 20;
export const STRIP0 = 8, STRIPW = 6;
/** Along-hall plan (fractions of L, canonical west -> east; `mirror` flips): the north ground floor's Food Alley, Hill Court and the
 *  gardeners' stair beside it; the roof's Rill Terrace, Stone Garden and farm block; the escalator banks per storey pair. */
export const PLAN = {
  alley: [0.05, 0.40] as const,
  court: [0.42, 0.64] as const,
  rill: [0.06, 0.40] as const,
  garden: [0.40, 0.72] as const,
  farm: [0.75, 0.93] as const,
  lockers: [0.30, 0.42] as const,
  lostFound: [0.42, 0.49] as const,
  /** Escalator bank centres: north / south building, by lower storey (0: L0->L1, 1: L1->L2, 2: L2->L3, 3: the north roof stair). */
  runsN: [0.66, 0.35, 0.66, 0.30] as const,
  runsS: [0.36, 0.66, 0.36] as const,
};

export interface TerminalFrame {
  levelSeed: number;
  name: string;
  /** West <-> east mirror of the programme along the hall. */
  mirror: boolean;
  /** Hall length between the gables (cells, along X). */
  L: number;
  /** North / south building depth (cells). */
  ND: number;
  SD: number;
  /** Along-hall positions (0..1 of the hall) of the Gate Bridge, the Clock Plaza and the Sky Walk centres. */
  gateAt: number;
  plazaAt: number;
  skyAt: number;
  /** Deck widths along X (cells). */
  gateW: number;
  plazaW: number;
  skyW: number;
}

/** The generator's seed of a terminal station. */
export const terminalSeed = (levelSeed: number): number => hashString('terminal-state:terminal', levelSeed >>> 0);

/** The seeded frame (`salt` > 0: a re-roll after a carve failure). */
export function terminalFrame(levelSeed: number, salt = 0): TerminalFrame {
  const rng = new Rng(hashString(`terminal-state:terminal-frame:${salt}`, levelSeed >>> 0));
  const mirror = rng.chance(0.5);
  const L = 2 * rng.int(104, 116);
  // the three spans in order along the hall: the Gate Bridge toward one end, the Clock Plaza near the middle, the Sky Walk beyond it
  const plazaAt = 0.5 + (rng.next() - 0.5) * 0.12;
  const gateAt = 0.2 + rng.next() * 0.06;
  const skyAt = 0.76 + rng.next() * 0.06;
  return {
    levelSeed, name: terminalNameOf(levelSeed), mirror, L,
    ND: 2 * rng.int(33, 37), SD: 2 * rng.int(25, 28),
    gateAt, plazaAt, skyAt,
    gateW: 2 * rng.int(11, 13), plazaW: 2 * rng.int(24, 28), skyW: 8,
  };
}

/** Canvas size (cells) of a frame. */
export function terminalCanvas(f: TerminalFrame): {W: number; H: number} {
  return {W: f.L + 2 * MARGIN, H: f.ND + HALL_DEPTH + f.SD + 2 * MARGIN};
}
