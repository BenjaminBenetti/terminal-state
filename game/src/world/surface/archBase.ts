// Task studio-surface-military-base-20261128-204709-01 (lane LOOK): THE MILITARY BASE'S DRESSING — what the district record implies the
// compound looks like beyond its buildings and props, drawn by world/surface/arch.ts (the boards / outriggers) and archPlan.ts (the paint).
// PURE (no three.js / DOM), deterministic from the record and the district seed; null / empty below v3 (no SurfaceBase).
//
//  - GROUND PAINT (baseMarkings: runtime paint data, no texture): the helipad's touchdown marking (SurfaceBase.helipad: a white circle,
//    the white 'H' upright along its yaw's forward, the pad's dashed yellow square edge) and the parade ground's white border and rows
//    of formation markers.
//  - THE PERIMETER'S BARBED-WIRE OUTRIGGER (planBaseDress.outriggers): every chain-link panel standing on the fence line (GEN's
//    srChainFence rows: SurfaceBase.runs 'chain') carries two 45-degree arms on its post tops leaning OUT of the compound and three
//    strands between them. Visual only, above the 2.2 m panel (nobody reaches it; the panel is the collider).
//  - RESTRICTED-AREA BOARDS (planBaseDress.boards: runtime text, arch.ts baseSignAtlas): warning boards zip-tied to the OUTER face of the
//    chain-link panels (every few panels along each run, and either side of every on-foot breach), and two on the outer faces of the
//    front HESCO units flanking the vehicle gate (seen from the access road). Each board is a red header band over a white body band;
//    the texts come from a short fixed list (one atlas slot per distinct text: the boards share them). The boards stand flush on their
//    prop's face (props are their colliders); none is a prop of its own.

import type {StationLayout} from '../../gen/stationTypes';
import type {SurfaceBase} from '../../gen/surface/surfaceTypes';
import type {PropPlacement} from '../../gen/props';
import {mulberry32} from '../../core/rng';
import type {Decal, DecalKind} from './archPlan';

/** (v3) Base ground-paint tunables (m): the helipad marking (fractions of its size), the parade ground's lines. */
export const BASE_PAINT = {
  /** The touchdown circle (diameter, stroke), the 'H' (height along its yaw, width, stroke), the pad's dashed square edge. */
  ring: 0.7, ringW: 0.5, ringSegs: 40, hH: 0.32, hW: 0.2, hS: 0.045, edgeW: 0.3, edgeDash: 2, edgeGap: 1,
  /** The parade ground: its border (inset, stroke), the formation markers (pitch along / across, tick size) over its middle. */
  border: 1.5, borderW: 0.15, tickPitch: 2.5, rowPitch: 4, tick: [0.7, 0.1] as const,
} as const;

/**
 * (v3, lane LOOK) The Military Base's ground paint (runtime paint data, no texture; `y` left to the caller): the helipad's touchdown
 * marking (SurfaceBase.helipad: a white circle, the white 'H' upright along its yaw's forward, the pad's dashed yellow square edge) and
 * the parade ground's (zone role 'parade') white border and rows of formation markers along its long axis. Deterministic.
 */
export function baseMarkings(B: SurfaceBase): Omit<Decal, 'y'>[] {
  const out: Omit<Decal, 'y'>[] = [], P = BASE_PAINT;
  /** A rect of length `len` along unit (dx, dz), width `w`, centred at (cx, cz). */
  const bar = (kind: DecalKind, cx: number, cz: number, dx: number, dz: number, len: number, w: number) =>
    out.push({kind, x0: cx - len / 2, z0: cz - w / 2, x1: cx + len / 2, z1: cz + w / 2, rot: Math.atan2(dz, dx)});
  const h = B.helipad;
  if (h && h.size > 2) {
    // forward (the 'H' upright) and right on the ground
    const fx = -Math.sin(h.yaw), fz = -Math.cos(h.yaw), rx = -fz, rz = fx, S = h.size;
    const at = (u: number, v: number): [number, number] => [h.x + rx * u + fx * v, h.z + rz * u + fz * v];
    const R = (P.ring * S) / 2, n = P.ringSegs, seg = ((2 * Math.PI * R) / n) * 1.02;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      bar('white', h.x + Math.cos(a) * R, h.z + Math.sin(a) * R, -Math.sin(a), Math.cos(a), seg, P.ringW);
    }
    const hh = P.hH * S, hw = P.hW * S, hs = P.hS * S;
    for (const u of [-(hw - hs) / 2, (hw - hs) / 2]) { const [cx, cz] = at(u, 0); bar('white', cx, cz, fx, fz, hh, hs); }
    { const [cx, cz] = at(0, 0); bar('white', cx, cz, rx, rz, hw - hs, hs); }
    // the pad's edge: a dashed square, the dashes along each side
    const half = S / 2 - P.edgeW / 2;
    for (const [u0, v0, du, dv] of [[-half, -half, 1, 0], [half, -half, 0, 1], [half, half, -1, 0], [-half, half, 0, -1]] as const) {
      for (let t = P.edgeGap / 2; t + P.edgeDash <= 2 * half + 1e-6; t += P.edgeDash + P.edgeGap) {
        const [cx, cz] = at(u0 + du * (t + P.edgeDash / 2), v0 + dv * (t + P.edgeDash / 2));
        bar('yellow', cx, cz, rx * du + fx * dv, rz * du + fz * dv, P.edgeDash, P.edgeW);
      }
    }
  }
  for (const z of B.zones) {
    if (z.role !== 'parade') continue;
    const r = z.rect, b = P.border, w = P.borderW;
    if (r.x1 - r.x0 < 4 * b || r.z1 - r.z0 < 4 * b) continue;
    out.push({kind: 'white', x0: r.x0 + b, z0: r.z0 + b, x1: r.x1 - b, z1: r.z0 + b + w}, {kind: 'white', x0: r.x0 + b, z0: r.z1 - b - w, x1: r.x1 - b, z1: r.z1 - b},
      {kind: 'white', x0: r.x0 + b, z0: r.z0 + b + w, x1: r.x0 + b + w, z1: r.z1 - b - w}, {kind: 'white', x0: r.x1 - b - w, z0: r.z0 + b + w, x1: r.x1 - b, z1: r.z1 - b - w});
    // formation markers: rows along the long axis over the middle half of the short axis
    const alongX = r.x1 - r.x0 >= r.z1 - r.z0, L0 = alongX ? r.x0 : r.z0, L1 = alongX ? r.x1 : r.z1, C0 = alongX ? r.z0 : r.x0, C1 = alongX ? r.z1 : r.x1;
    const cm = (C0 + C1) / 2, span = (C1 - C0) / 4, [tl, tw] = P.tick;
    for (let c = cm - span; c <= cm + span + 1e-6; c += P.rowPitch) {
      for (let s = L0 + 4 * b; s <= L1 - 4 * b + 1e-6; s += P.tickPitch) {
        out.push(alongX ? {kind: 'white', x0: s - tw / 2, z0: c - tl / 2, x1: s + tw / 2, z1: c + tl / 2} : {kind: 'white', x0: c - tl / 2, z0: s - tw / 2, x1: c + tl / 2, z1: s + tw / 2});
      }
    }
  }
  return out;
}

/** (v3) The perimeter dressing's tunables (m): the chain-link panel (srChainFence: posts at +-1.45, 2.2 m tall), the outrigger, the boards. */
export const BASE_FENCE_DRESS = {
  /** A perimeter panel: within `line` of the fence rect's side; its post offset and top. */
  panel: {line: 1.2, post: 1.45, top: 2.2},
  /** The outrigger: arm length (45 degrees up and out), arm / strand thickness, strands along the arm. */
  outrigger: {arm: 0.6, armT: 0.035, wire: 0.012, strands: 3},
  /** A board: width, header / body band heights, bottom height, its face's offset off the panel's mesh plane; one per `every` panels. */
  board: {w: 1.0, header: 0.25, body: 0.25, y0: 1.2, off: 0.035, every: 6, breach: 4.5},
  /** The gate boards on the front HESCO (srHesco 2.1 x 1.05 x 1.26, the Meshy cells' measured box: its outer face half its depth out):
   *  bottom height (the 0.5 m board then tops out at 1.20 m, below the 1.26 m sand rim), face offset. */
  hesco: {y0: 0.7, off: 0.04, depth: 1.05},
} as const;

/** The board texts (runtime text): the red header, the white body. */
export const BASE_BOARD_TEXT = {
  header: ['RESTRICTED AREA', 'WARNING', 'DANGER'],
  body: ['AUTHORIZED PERSONNEL ONLY', 'KEEP OUT', 'NO TRESPASSING', 'USE OF DEADLY FORCE AUTHORIZED', 'MILITARY PROPERTY'],
} as const;

/** One outrigger: the panel's centre on its mesh plane, its top, its axis, the outward side (+-1 along the normal axis), the post offset. */
export interface BaseOutrigger { x: number; z: number; y: number; alongX: boolean; n: 1 | -1; half: number }
/** One band of a board (one atlas slot per distinct kind + text). */
export interface BaseBoardBand { kind: 'header' | 'body'; text: string; y0: number; y1: number }
/** One warning board: its face plane (z for an alongX board, else x) and outward sign, its span along the face, its bands top-down. */
export interface BaseBoard { alongX: boolean; plane: number; n: 1 | -1; s0: number; s1: number; bands: BaseBoardBand[]; on: 'chain' | 'hesco' }
export interface BaseDress { outriggers: BaseOutrigger[]; boards: BaseBoard[] }

/** The atlas key of a board band (its kind and text). */
export const boardBandKey = (b: Pick<BaseBoardBand, 'kind' | 'text'>): string => `${b.kind}|${b.text}`;

/**
 * (v3) The perimeter's outriggers and the restricted-area boards (see above). Null without a base. Its own seeded stream (`seed`: the
 * district's look seed), nothing else read but the record and the placed props.
 */
export function planBaseDress(layout: StationLayout, seed: number): BaseDress | null {
  const B = layout.surface?.base;
  if (!B) return null;
  const F = B.fence, D = BASE_FENCE_DRESS;
  const r = mulberry32(((seed ^ 0x6d1b5e3) >>> 0) || 1);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length) % xs.length];
  const lvl0 = (p: PropPlacement) => !(p as PropPlacement & {level?: number}).level;
  /** The fence side a prop stands on (its axis and plane: the side line it is within `tol` of), or null. */
  const sideOf = (p: PropPlacement, tol: number): {alongX: boolean; n: 1 | -1} | null => {
    const alongX = p.hx >= p.hz;
    if (alongX) {
      if (p.x < F.x0 - tol || p.x > F.x1 + tol) return null;
      if (Math.abs(p.z - F.z0) < tol) return {alongX, n: -1};
      if (Math.abs(p.z - F.z1) < tol) return {alongX, n: 1};
    } else {
      if (p.z < F.z0 - tol || p.z > F.z1 + tol) return null;
      if (Math.abs(p.x - F.x0) < tol) return {alongX, n: -1};
      if (Math.abs(p.x - F.x1) < tol) return {alongX, n: 1};
    }
    return null;
  };
  const panels = layout.props.filter(p => p.kind === 'srChainFence' && lvl0(p)).map(p => ({p, s: sideOf(p, D.panel.line)})).filter((q): q is {p: PropPlacement; s: {alongX: boolean; n: 1 | -1}} => !!q.s);
  const outriggers: BaseOutrigger[] = panels.map(({p, s}) => ({x: p.x, z: p.z, y: p.y + D.panel.top, alongX: s.alongX, n: s.n, half: D.panel.post}));
  // boards: per side line, the panels in order along it; every `every`-th from a seeded start, and the panels beside each breach
  const boards: BaseBoard[] = [];
  const band = (y0: number): BaseBoardBand[] => [
    {kind: 'header', text: pick(BASE_BOARD_TEXT.header), y0: y0 + D.board.body, y1: y0 + D.board.body + D.board.header},
    {kind: 'body', text: pick(BASE_BOARD_TEXT.body), y0, y1: y0 + D.board.body},
  ];
  const lines = new Map<string, typeof panels>();
  for (const q of panels) { const k = `${q.s.alongX ? 'x' : 'z'}${q.s.n}`; const l = lines.get(k); if (l) l.push(q); else lines.set(k, [q]); }
  for (const k of [...lines.keys()].sort()) {
    const row = lines.get(k)!.sort((a, b) => (a.s.alongX ? a.p.x - b.p.x : a.p.z - b.p.z));
    const start = Math.floor(r() * D.board.every);
    row.forEach(({p, s}, i) => {
      const along = s.alongX ? p.x : p.z;
      const nearBreach = B.breaches.some(b => Math.abs((s.alongX ? b.x : b.z) - along) < D.board.breach && Math.abs((s.alongX ? b.z : b.x) - (s.alongX ? p.z : p.x)) < D.panel.line + 0.5);
      if ((i - start) % D.board.every !== 0 && !nearBreach) return;
      const plane = (s.alongX ? p.z : p.x) + s.n * D.board.off;
      boards.push({alongX: s.alongX, plane, n: s.n, s0: along - D.board.w / 2, s1: along + D.board.w / 2, bands: band(p.y + D.board.y0), on: 'chain'});
    });
  }
  // the gate: the front HESCO unit nearest the gate on each side of it (their outer faces toward the access road)
  const g = B.gate, gAlongX = g.side === 'N' || g.side === 'S', gn: 1 | -1 = g.side === 'N' || g.side === 'W' ? -1 : 1;
  const front = layout.props.filter(p => p.kind === 'srHesco' && lvl0(p) && Math.abs((gAlongX ? p.z : p.x) - (gAlongX ? g.z : g.x)) < D.hesco.depth + 0.6);
  for (const dir of [-1, 1]) {
    const best = front.map(p => ({p, d: ((gAlongX ? p.x : p.z) - (gAlongX ? g.x : g.z)) * dir})).filter(q => q.d > 0).sort((a, b) => a.d - b.d)[0];
    if (!best) continue;
    const p = best.p, along = gAlongX ? p.x : p.z;
    const plane = (gAlongX ? p.z : p.x) + gn * (D.hesco.depth / 2 + D.hesco.off);
    boards.push({alongX: gAlongX, plane, n: gn, s0: along - D.board.w / 2, s1: along + D.board.w / 2,
      bands: [{kind: 'header', text: 'RESTRICTED AREA', y0: p.y + D.hesco.y0 + D.board.body, y1: p.y + D.hesco.y0 + D.board.body + D.board.header},
        {kind: 'body', text: dir < 0 ? 'AUTHORIZED PERSONNEL ONLY' : 'USE OF DEADLY FORCE AUTHORIZED', y0: p.y + D.hesco.y0, y1: p.y + D.hesco.y0 + D.board.body}], on: 'hesco'});
  }
  return {outriggers, boards};
}
