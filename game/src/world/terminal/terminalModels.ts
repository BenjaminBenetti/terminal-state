// Task studio-station-city-meshy-auth-recovery-20261128-235333-01: THE GRAND TERMINAL's HERO-PROP MODELS at runtime. The user's
// "re-work any hand made items": the code-drawn box parts of gen/terminal/kinds.ts are now drawn by Meshy T2.5 models made from this
// level's own Codex conditioning images (assets/terminalProps.generated.ts; tools/asset-pipeline/props/build-terminal-props.mjs fits
// each inside its kind's collider box, grounded and centred: the model IS the prop frame). Lazy, level-only `terminal-*` files in the
// prop-model library (game.ts); while a file is missing (Node tests, a failed fetch) the code parts still draw the kind.
//
// What stays CODE on a model (dynamic content, placed on the anchors the cook measured on the shipped mesh): the pewter Meeting Clock's
// stopped hands on its four dials, the departure boards' LED rows (front and back screens), the message board's chalk notes, and the
// water clock's glass vessels with their water, the three streams from its spouts, the basin's water, its two hands and the crest disc;
// the bell frame's bells and lever are the model's own parts, driven about the measured beam axis / hub. The brass Meeting Clock (its
// Meshy request is held uncertain, never re-sent) and the rill channel keep their code parts.

import * as THREE from 'three';
import {TERMINAL_PROP_MODELS, type TerminalPropModel} from '../../assets/terminalProps.generated';
import {isTerminalKind} from '../../gen/terminal/kinds';
import type {PropPlacement} from '../../gen/props';

type V3 = readonly [number, number, number];
const ROWS: readonly TerminalPropModel[] = Object.values(TERMINAL_PROP_MODELS);

/** The model that draws `kind` / `variant` (null: its code parts draw it). */
export function terminalModelOf(kind: string, variant: number): TerminalPropModel | null {
  return ROWS.find(r => r.kind === kind && (!r.variants || r.variants.includes(variant))) ?? null;
}

/** The prop-model catalogue entries (game.ts PropModelLibrary: lazy, level-only terminal-*). */
export const TERMINAL_PROP_MODEL_FILES: Readonly<Record<string, {url: string; bytes: number}>> = Object.fromEntries(ROWS.map(r => [r.key, {url: r.url, bytes: r.bytes}]));

/** The model keys a layout needs: the terminal kinds / variants it placed (game.ts sectionModelKeys). */
export function terminalPropModelKeysFor(layout: {terminal?: unknown; props: readonly Pick<PropPlacement, 'kind' | 'variant'>[]}): readonly string[] {
  if (!layout.terminal) return [];
  const keys = new Set<string>();
  for (const p of layout.props) {
    if (!isTerminalKind(p.kind)) continue;
    const m = terminalModelOf(p.kind, p.variant ?? 0);
    if (m) keys.add(m.key);
  }
  return [...keys].sort();
}

/**
 * A variant's own pose of the one model (prop frame, after the placement): the rock turned / a smaller stone, the beds turned end for
 * end (their crops differ). Inside the collider either way; never mirrored (a mirrored instance flips its winding). Null: as cooked.
 */
export function terminalModelVariantMatrix(kind: string, variant: number): THREE.Matrix4 | null {
  if (kind === 'tmGardenRock') {
    if (variant % 3 === 1) return new THREE.Matrix4().makeRotationY(Math.PI);
    if (variant % 3 === 2) return new THREE.Matrix4().makeRotationY(Math.PI).multiply(new THREE.Matrix4().makeScale(0.9, 0.85, 0.9));
  }
  if (kind === 'tmRaisedBed' && variant % 2 === 1) return new THREE.Matrix4().makeRotationY(Math.PI);
  return null;
}

// ---------------------------------------------------------------------------------------------
// The anchors (typed views of the registry's measured records)

export interface DialAnchor { psi: number; x: number; y: number; off: number; size: number }
export interface WaterClockAnchors {
  wallZ: number;
  dial: {x: number; y: number; z: number; size: number};
  spouts: readonly {x: number; yTop: number; yBot: number; z: number}[];
  panels: readonly {x: number; y: number; w: number; h: number}[];
  basin: {x: number; y: number; h: number; w: number; d: number; z: number; rim: number};
}
export interface BellAnchors { bellPivot: V3; bell: V3; bellLip: number; leverPivot: V3; lever: V3 }
export interface RectAnchor { x: number; y: number; w: number; h: number }

export const terminalAnchors = <T>(m: TerminalPropModel): T => m.anchors as unknown as T;

// ---------------------------------------------------------------------------------------------
// The water clock on its model

/** The water clock's driven geometry (prop frame): the code version's WATER_CLOCK or the model's, measured. */
export interface WaterClockGeom {
  vessels: readonly V3[];
  inner: {w: number; h: number; d: number};
  basin: {x?: number; w: number; h: number; d: number; y: number; z: number};
  streams: readonly (readonly [number, number, number, number])[];
  dial: {x: number; y: number; z: number; size: number};
}

/** The glass vessels' depth on the model (from the wall face into the court: in front of the flat niche panels, behind the spout tips). */
export const MODEL_VESSEL_D = 0.26;

/**
 * The model water clock's driven geometry: a vessel in front of each niche panel (top, middle, low: the fill order), each stream from its
 * spout's mouth straight down to the basin's full water line, the basin water in the measured hollow, the hands on the bronze dial.
 */
export function modelWaterClockGeom(a: WaterClockAnchors): WaterClockGeom {
  const z = a.wallZ + 0.01 + MODEL_VESSEL_D / 2, top = a.basin.y + a.basin.h;
  return {
    vessels: a.panels.map(q => [q.x, q.y, z] as const),
    inner: {w: Math.min(...a.panels.map(q => q.w)) - 0.05, h: Math.min(...a.panels.map(q => q.h)) - 0.07, d: MODEL_VESSEL_D - 0.04},
    basin: {x: a.basin.x, w: a.basin.w, h: a.basin.h, d: a.basin.d, y: a.basin.y, z: a.basin.z},
    streams: a.spouts.map(s => [s.x, s.yBot + 0.005, top, s.z - 0.02] as const),
    dial: {...a.dial},
  };
}

// ---------------------------------------------------------------------------------------------
// The code overlays on a model

/** A code part (prop frame box) / a face quad drawn over a model: the same records terminalProps draws for the code kinds. */
export interface OverlayPart { m: 'black' | 'glass' | 'steelBright'; s: V3; p: V3; rx?: number; ry?: number }
export interface OverlayFace { atlas: 'decal' | 'led'; w: number; h: number; p: V3; ry: number }

const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** `p` (face frame: front +Z) turned by `psi` about +Y (three's rotateY). */
const turn = (p: V3, psi: number): V3 => [r3(p[0] * Math.cos(psi) + p[2] * Math.sin(psi)), p[1], r3(-p[0] * Math.sin(psi) + p[2] * Math.cos(psi))];

/** The stopped hands (hour, minute angles clockwise from 12) and their hub on one measured dial, as the code clock face draws them. */
function dialHands(out: OverlayPart[], d: DialAnchor, hour: number, minute: number): void {
  const off = d.off + 0.012;
  for (const [a, len, w] of [[hour, d.size * 0.3, 0.045], [minute, d.size * 0.44, 0.03]] as const) {
    const c: V3 = [d.x + Math.sin(a) * (len / 2 - 0.03), d.y + Math.cos(a) * (len / 2 - 0.03), off];
    out.push({m: 'black', s: [0.012, len, w], p: turn(c, d.psi), rx: a, ry: Math.PI / 2 + d.psi});
  }
  out.push({m: 'black', s: [0.05, 0.05, 0.016], p: turn([d.x, d.y, off + 0.004], d.psi), ry: d.psi});
}

/** What code draws over the model of `kind` (static parts, face quads). `stop`: the Meeting Clocks' stopped hand angles. */
export function terminalModelOverlays(kind: string, m: TerminalPropModel, stop: {hour: number; minute: number}): {parts: OverlayPart[]; faces: OverlayFace[]} {
  const parts: OverlayPart[] = [], faces: OverlayFace[] = [];
  if (kind === 'tmMeetingClock') for (const d of terminalAnchors<{dials: readonly DialAnchor[]}>(m).dials) dialHands(parts, d, stop.hour, stop.minute);
  if (kind === 'tmDepartureBoard') {
    const {display: s} = terminalAnchors<{display: RectAnchor & {front: number; back: number}}>(m);
    faces.push({atlas: 'led', w: s.w, h: s.h, p: [s.x, s.y, s.front], ry: 0}, {atlas: 'led', w: s.w, h: s.h, p: [s.x, s.y, -s.back], ry: Math.PI});
  }
  if (kind === 'tmMessageBoard') {
    const {board: b} = terminalAnchors<{board: RectAnchor & {z: number}}>(m);
    faces.push({atlas: 'decal', w: b.w, h: b.h, p: [b.x, b.y, b.z], ry: 0});
  }
  if (kind === 'tmWaterClock') {
    // the glass vessels (steel-rimmed) in front of the niche panels; their water is the driven view's
    const a = terminalAnchors<WaterClockAnchors>(m), z = a.wallZ + 0.01 + MODEL_VESSEL_D / 2, D = MODEL_VESSEL_D;
    for (const q of a.panels) {
      parts.push({m: 'glass', s: [q.w, q.h, D], p: [q.x, q.y, z]});
      for (const sy of [-1, 1]) parts.push({m: 'steelBright', s: [q.w + 0.04, 0.035, D + 0.03], p: [q.x, r3(q.y + sy * (q.h / 2 + 0.0175)), z]});
    }
  }
  return {parts, faces};
}
