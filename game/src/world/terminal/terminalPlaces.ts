// Task studio-station-city-level-20261128-205735-01 (lane FEAT): THE GRAND TERMINAL's DISCOVERY SPOTS, derived deterministically from a
// generated layout (layout.terminal's places + the dresser's placements; pure, no three.js): the crest door's doorway cells and leaves,
// the water clock and its valve on the pump cupboard's door wall, the bell frame's lever, the Coin Lockers' numbered doors and the
// unclaimed-luggage cache among them, the clerk's log on the Lost & Found's door wall and the luggage tag on the floor at a seeded
// departure board. Nothing here changes the layout.

import {CELL, FLOOR, SOLID, type Grid} from '../../gen/grid';
import type {PropPlacement} from '../../gen/props';
import type {Door, StationLayout} from '../../gen/stationTypes';
import {TERMINAL_KIND_SIZE} from '../../gen/terminal/kinds';
import {cacheLockerIndex, lockerNumbers} from './terminalContent';
import {hashString} from '../../core/rng';

export interface V3 { x: number; y: number; z: number }
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** A placement-local point (prop frame: front +Z) in world metres. */
export function propPoint(p: Pick<PropPlacement, 'x' | 'y' | 'z' | 'rot'>, lx: number, ly: number, lz: number): V3 {
  const c = Math.cos(p.rot), s = Math.sin(p.rot);
  return {x: p.x + lx * c + lz * s, y: p.y + ly, z: p.z - lx * s + lz * c};
}

const gridOf = (layout: StationLayout, level: number): Grid => layout.levels?.[level]?.grid ?? layout.grid;
const levelOf = (layout: StationLayout, d: Door): number => d.level ?? layout.areas[d.a]?.level ?? 0;

/** A doorway: its cells, axis, the side facing area `a`, the floor. */
export interface Doorway {
  door: Door;
  level: number;
  /** Grid indices of the gap's cells (on its storey). */
  cells: number[];
  /** World rect of the gap. */
  x0: number; z0: number; x1: number; z1: number;
  /** 'z': the gap runs along z (an east / west wall); 'x': along x. */
  along: 'x' | 'z';
  /** Unit normal (x, z) from the gap toward area `a` (and its face line on that side, world). */
  na: [number, number];
  faceA: number; faceB: number;
  floor: number;
  height: number;
}

/** The doorway of door `id` (null: absent on this map). */
export function doorwayOf(layout: StationLayout, id: number): Doorway | null {
  const d = layout.doors[id];
  if (!d || id < 0) return null;
  const level = levelOf(layout, d), g = gridOf(layout, level);
  const cells: number[] = [];
  for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) if (g.inBounds(x, y)) cells.push(g.idx(x, y));
  const along: 'x' | 'z' = d.h >= d.w ? 'z' : 'x';
  // which side is area a: the cell beyond the gap's low face, else the high face
  let na: [number, number];
  if (along === 'z') {
    const lo = g.inBounds(d.x - 1, d.y) ? g.area[g.idx(d.x - 1, d.y)] : -1;
    na = lo === d.a ? [-1, 0] : [1, 0];
  } else {
    const lo = g.inBounds(d.x, d.y - 1) ? g.area[g.idx(d.x, d.y - 1)] : -1;
    na = lo === d.a ? [0, -1] : [0, 1];
  }
  const x0 = d.x * CELL, z0 = d.y * CELL, x1 = (d.x + d.w) * CELL, z1 = (d.y + d.h) * CELL;
  const lowFace = along === 'z' ? x0 : z0, highFace = along === 'z' ? x1 : z1;
  const aLow = (along === 'z' ? na[0] : na[1]) < 0;
  const fi = cells.length ? cells[0] : -1;
  return {door: d, level, cells, x0, z0, x1, z1, along, na, faceA: aLow ? lowFace : highFace, faceB: aLow ? highFace : lowFace,
    floor: fi >= 0 ? g.floorOf(fi) : layout.levels?.[level]?.baseY ?? 0, height: d.height};
}

/**
 * A point on the wall inside area `area` beside doorway `w` (its face on that side), `off` m beyond a jamb (`end` 0 = the low jamb,
 * 1 = the high one), `y` m above the floor, with the room-facing normal. null when no solid wall stands there (the gap's run ends in
 * an opening or the room is narrower).
 */
export function besideDoor(layout: StationLayout, w: Doorway, area: number, end: 0 | 1, off: number, y: number): {x: number; y: number; z: number; nx: number; nz: number; rot: number} | null {
  const g = gridOf(layout, w.level), inA = area === w.door.a;
  const n: [number, number] = inA ? w.na : [-w.na[0], -w.na[1]];
  const face = inA ? w.faceA : w.faceB;
  const a = w.along === 'z' ? (end === 0 ? w.z0 - off : w.z1 + off) : (end === 0 ? w.x0 - off : w.x1 + off);
  const px = w.along === 'z' ? face + n[0] * 0.02 : a, pz = w.along === 'z' ? a : face + n[1] * 0.02;
  // the wall cell (behind the face) must be SOLID, the room cell (in front) the area's floor
  const [wx, wz] = g.cellOf(px - n[0] * 0.25, pz - n[1] * 0.25), [rx, rz] = g.cellOf(px + n[0] * 0.25, pz + n[1] * 0.25);
  if (!g.inBounds(wx, wz) || !g.inBounds(rx, rz)) return null;
  if (g.cells[g.idx(wx, wz)] !== SOLID || g.cells[g.idx(rx, rz)] !== FLOOR || g.area[g.idx(rx, rz)] !== area) return null;
  const ri = g.idx(rx, rz);
  return {x: r3(px), y: r3(g.floorOf(ri) + y), z: r3(pz), nx: n[0], nz: n[1], rot: Math.atan2(n[0], n[1])};
}

/** Clear of every prop footprint (expanded by `pad` m) of area `area` on its storey? */
function clearOfProps(layout: StationLayout, area: number, x: number, z: number, pad: number): boolean {
  for (const p of layout.props) {
    if (p.area !== area) continue;
    const c = Math.abs(Math.cos(p.rot)), s = Math.abs(Math.sin(p.rot));
    const hx = p.hx * c + p.hz * s, hz = p.hx * s + p.hz * c;
    if (Math.abs(x - p.x) < hx + pad && Math.abs(z - p.z) < hz + pad) return false;
  }
  return true;
}

/** A door wall spot inside `area` beside its first door from `from` (or any door), clear of props; else the first wall spot. */
function wallSpotBesideDoor(layout: StationLayout, area: number, y: number, pad: number, from = -1): {x: number; y: number; z: number; nx: number; nz: number; rot: number; door: number} | null {
  if (area < 0 || !layout.areas[area]) return null;
  const doors = layout.doors.filter(d => (d.a === area || d.b === area) && (from < 0 || d.a === from || d.b === from));
  let first: ReturnType<typeof wallSpotBesideDoor> = null;
  for (const d of doors) {
    const w = doorwayOf(layout, d.id);
    if (!w) continue;
    for (const off of [0.45, 0.8]) for (const end of [1, 0] as const) {
      const s = besideDoor(layout, w, area, end, off, y);
      if (!s) continue;
      const spot = {...s, door: d.id};
      first ??= spot;
      if (clearOfProps(layout, area, s.x + s.nx * 0.15, s.z + s.nz * 0.15, pad)) return spot;
    }
  }
  return first;
}

// ---------------------------------------------------------------------------------------------
// The water clock, its valve, the crest door

/** The water clock placement (null: none on this map). */
export const waterClockProp = (layout: StationLayout): PropPlacement | null => layout.props.find(p => p.kind === 'tmWaterClock') ?? null;

/** The valve on the pump cupboard's door wall (inside, beside the door from the court; 1.15 m up), or null. */
export function valveSpot(layout: StationLayout): ReturnType<typeof wallSpotBesideDoor> {
  const P = layout.terminal?.places;
  if (!P || P.pump < 0) return null;
  return wallSpotBesideDoor(layout, P.pump, 1.15, 0.3, P.court.floor);
}

/** The crest door's doorway (storey 0, into the Hill Court) and its two leaves (hinged at the jambs on the court face, swinging out into
 *  the court: shut, they stand flush in the court's wall, the crest plates toward the court). */
export interface CrestDoor extends Doorway {
  /** The court side's unit normal (x, z) and face line; the stair side's. */
  courtN: [number, number];
  courtFace: number; stairFace: number;
  /** The leaf hinge points (world x / z on the court face) and each leaf's shut direction along the gap (+1 / -1), width (m). */
  leaves: {hx: number; hz: number; dir: 1 | -1; width: number}[];
  /** Leaf height (m). */
  leafH: number;
}
export function crestDoorOf(layout: StationLayout): CrestDoor | null {
  const P = layout.terminal?.places;
  if (!P) return null;
  const w = doorwayOf(layout, P.gardeners.crestDoor);
  if (!w) return null;
  const courtIsA = w.door.a === P.court.floor;
  const courtN: [number, number] = courtIsA ? w.na : [-w.na[0], -w.na[1]];
  const courtFace = courtIsA ? w.faceA : w.faceB, stairFace = courtIsA ? w.faceB : w.faceA;
  const lo = w.along === 'z' ? w.z0 : w.x0, hi = w.along === 'z' ? w.z1 : w.x1, half = (hi - lo) / 2;
  const at = (a: number) => (w.along === 'z' ? {hx: courtFace, hz: a} : {hx: a, hz: courtFace});
  return {...w, courtN, courtFace, stairFace, leafH: Math.min(w.height - 0.03, 2.27),
    leaves: [{...at(lo), dir: 1, width: half}, {...at(hi), dir: -1, width: half}]};
}

// ---------------------------------------------------------------------------------------------
// The bell frame

/**
 * The bell frame and its lever / bell points (world), or null. `at`: the drawn frame's own points (prop frame: the Meshy model's measured
 * lever grip and bells, world/terminal/terminalModels.ts); default the code frame's lever handle and bell.
 */
export function bellOf(layout: StationLayout, at?: {lever: readonly [number, number, number]; bell: readonly [number, number, number]}): {prop: PropPlacement; lever: V3; bell: V3; level: number} | null {
  const p = layout.props.find(q => q.kind === 'tmBellFrame');
  if (!p) return null;
  const lever = at?.lever ?? [0.7, 1.08, 0.48], bell = at?.bell ?? [0, 2.7, 0];
  return {prop: p, lever: propPoint(p, lever[0], lever[1], lever[2]), bell: propPoint(p, bell[0], bell[1], bell[2]), level: p.level ?? 0};
}

// ---------------------------------------------------------------------------------------------
// The Coin Lockers

/** One locker door of the Coin Lockers: its bank placement (layout index), compartment (openables part), number. */
export interface LockerDoor { prop: PropPlacement; propIndex: number; part: number; number: number; cache: boolean }
/** The staff-locker banks of the Coin Lockers (3 doors each: left, middle, right), numbered; exactly one is the cache. */
export function coinLockers(layout: StationLayout): LockerDoor[] {
  const P = layout.terminal?.places;
  if (!P || P.lockers < 0) return [];
  const banks: {p: PropPlacement; i: number}[] = [];
  layout.props.forEach((p, i) => { if (p.kind === 'staffLockers' && p.area === P.lockers && !p.cargoGone) banks.push({p, i}); });
  const doors = banks.flatMap(b => [0, 1, 2].map(part => ({prop: b.p, propIndex: b.i, part})));
  const nums = lockerNumbers(layout.seed, doors.length), cache = cacheLockerIndex(layout.seed, doors.length);
  return doors.map((d, k) => ({...d, number: nums[k], cache: k === cache}));
}
/** The cache locker (null: no lockers on this map). */
export const cacheLocker = (layout: StationLayout): LockerDoor | null => coinLockers(layout).find(d => d.cache) ?? null;

// ---------------------------------------------------------------------------------------------
// The clerk's log and the luggage tag

/** The clerk's log: a clipboard on the Lost & Found's door wall (inside, 1.4 m up), or null. */
export function logSpot(layout: StationLayout): ReturnType<typeof wallSpotBesideDoor> {
  const P = layout.terminal?.places;
  if (!P || P.lostFound < 0) return null;
  return wallSpotBesideDoor(layout, P.lostFound, 1.4, 0.25);
}

/**
 * The luggage tag: on the floor in front of a seeded departure board's leg on a lower storey (an anchored board: the tag never floats
 * or moves with it), or null.
 */
export function tagSpot(layout: StationLayout): {x: number; y: number; z: number; rot: number; level: number} | null {
  const boards = layout.props.filter(p => p.kind === 'tmDepartureBoard' && (p.level ?? 0) <= 1);
  if (!boards.length) return null;
  const k = hashString('terminal-feat:tag', layout.seed >>> 0) % boards.length;
  for (let t = 0; t < boards.length; t++) {
    const p = boards[(k + t) % boards.length], lv = p.level ?? 0, g = gridOf(layout, lv);
    for (const side of [1, -1]) {
      const q = propPoint(p, side * (TERMINAL_KIND_SIZE.tmDepartureBoard.w / 2 - 0.25), 0, 0.55);
      const [cx, cz] = g.cellOf(q.x, q.z);
      if (!g.walkable(cx, cz)) continue;
      return {x: r3(q.x), y: r3(g.floorOf(g.idx(cx, cz)) + 0.004), z: r3(q.z), rot: r3(p.rot + side * 0.4), level: lv};
    }
  }
  return null;
}
