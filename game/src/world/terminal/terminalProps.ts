// Task studio-station-city-level-20261128-205735-01 (lane FEAT): THE GRAND TERMINAL's HERO PROPS, FINISHED — the code-drawn kinds of
// gen/terminal/kinds.ts (the SAME box parts, the same collider / scale) drawn in the terminal's own textured finishes
// (world/terminal/terminalTextures.ts: lane ART's Codex sets, at most 11 materials) instead of the generic shape paints. Dispatched from
// world/skywaysDestinations.ts buildSkywaysDestProp by one tagged line. Like that drawer: parts merged per material, one batch per
// variant, instanced per storey (userData.level: the level culler), meshes named `prop-<kind>[-v<variant>]-<material>` (damage /
// physics find each instance). Material map per kind: granite on the lanterns, basins, rocks, plinths and the water clock's stone;
// bamboo on the screens' canes and the basin spout; brass (the gilt clock) / pewter (the pewter clock) trim; the dial art on the clock
// faces under the CODE hands (the stopped 5:47); washi paper on the lanterns (red / white by vertex colour); bronze on the bell; soil in
// the beds; decking on the shrine house; water in the basins, the rill and the clock's vessels. Everything else keeps its shape paint.
//
// DYNAMIC pieces (the runtime, world/terminal/terminalFeatures.ts, animates them; named `terminal-*`, never `prop-*`, so damage never
// takes them over): the water clock's water (per-instance scale: three vessels, the basin and the three falling streams), its two hands
// and the crest disc that blooms over its dial; the bell frame's striker log, bell and lever handle. Faces: the meeting clocks' / water
// clock's dials, the message board's chalkboard notes (the decal atlas: lane ART's dial / chalkboard / crest art composited with code
// text, world/terminal/terminalAtlas.ts) and the departure boards' LED faces (code-drawn timetable text).
//
// Task studio-station-city-meshy-auth-recovery-20261128-235333-01: where the level's prop-model library holds a kind's Meshy model
// (world/terminal/terminalModels.ts), the MODEL draws it (`prop-<kind>-v<variant>-model`, instanced per storey the same way) with the
// code's dynamic overlays on its measured anchors; these code parts stay the drawing while a file is missing.

import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {PROP_DEFS, type PropPlacement} from '../../gen/props';
import type {StationLayout} from '../../gen/stationTypes';
import {isPurposeMat, type PartMat} from '../../gen/purposeShapes';
import type {ShapeMat} from '../../gen/propShapes';
import {TERMINAL_KIND_SPECS, TERMINAL_CLOCK_STOP, type TerminalKind} from '../../gen/terminal/kinds';
import type {DestDrawnPart} from '../../gen/skyways/destinations/kindTypes';
import {shapeMaterials} from '../shapeMaterials';
import {purposeMaterial} from '../purposeTextures';
import type {WorldMaterials} from '../materials';
import {terminalSurface, terminalWashi, terminalWater, type TerminalPropSet} from './terminalTextures';
import {terminalDecals, terminalLed, type AtlasRect} from './terminalAtlas';
import {modelWaterClockGeom, terminalAnchors, terminalModelOf, terminalModelOverlays, terminalModelVariantMatrix, type BellAnchors, type WaterClockAnchors, type WaterClockGeom} from './terminalModels';
import type {TerminalPropModel} from '../../assets/terminalProps.generated';

export {isTerminalKind} from '../../gen/terminal/kinds';

type TmMat = `tm:${TerminalPropSet | 'washi' | 'water'}`;
export type MatRef = PartMat | TmMat;
type V3 = readonly [number, number, number];
interface TPart { m: MatRef; s: V3; p: V3; rx?: number; ry?: number; color?: V3 }
/** A flat face quad (prop frame): centre, size, turn about Y, the atlas it shows and its rect. */
interface Face { atlas: 'decal' | 'led'; w: number; h: number; p: V3; ry: number; dial?: 'brass' | 'pewter' }

const UP = new THREE.Vector3(0, 1, 0);
const placeM = (p: PropPlacement) => new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(UP, p.rot), new THREE.Vector3(1, 1, 1));
const scaleOf = (p: PropPlacement) => { const h = PROP_DEFS[p.kind].h, s = h > 0 ? p.h / h : 1; return Math.abs(s - 1) < 0.005 || !(s > 0) ? 1 : s; };
const worldM = (p: PropPlacement) => { const s = scaleOf(p); return placeM(p).multiply(new THREE.Matrix4().makeScale(s, s, s)); };

/** Washi tints (linear vertex colours): the red and the white lanterns. */
export const WASHI_TINT: Readonly<Record<0 | 1, V3>> = {0: [0.82, 0.13, 0.08], 1: [1, 0.97, 0.9]};
/** The water clock's vessels (prop frame centres) and their inner water boxes; the basin's water; the streams between them (the code version). */
export const WATER_CLOCK = {
  vessels: [[0.95, 3.55, -0.08], [0, 2.6, -0.08], [-0.95, 1.65, -0.08]] as const,
  inner: {w: 0.56, h: 0.66, d: 0.44},
  /** The basin's water inside its rim (on the stone block's top at 0.5 m; full = 0.1 m deep). */
  basin: {w: 2.98, h: 0.1, d: 0.98, y: 0.5, z: 0.04},
  /** Streams: from each spout's mouth down to the next vessel's top (the last into the basin): x, top y, bottom y, z. */
  streams: [[0.25, 3.22, 2.96, 0.02], [-0.7, 2.27, 2.01, 0.02], [-1.38, 0.64, 0.5, 0.2]] as const,
  /** The dial's face plane (the dial art quad), its centre and size. */
  dial: {x: 0, y: 3.7, z: -0.309, size: 0.8},
} as const satisfies WaterClockGeom;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const key = (p: DestDrawnPart | TPart) => `${p.m}`;

/** The parts of `kind` / `variant` re-finished (static) and its face quads. */
function finished(kind: TerminalKind, variant: number): {parts: TPart[]; faces: Face[]} {
  const src = TERMINAL_KIND_SPECS[kind].parts!(variant);
  const parts: TPart[] = [], faces: Face[] = [];
  const as = (q: DestDrawnPart, m: MatRef): TPart => ({m, s: q.s, p: q.p, ...(q.rx ? {rx: q.rx} : {}), ...(q.ry ? {ry: q.ry} : {})});
  const keep = (q: DestDrawnPart) => parts.push(as(q, q.m));
  switch (kind) {
    case 'tmMeetingClock': {
      const trim: PartMat = variant === 1 ? 'steelBright' : 'paintYellow', metal: TmMat = variant === 1 ? 'tm:pewter' : 'tm:brass';
      for (const q of src) {
        if (q.m === 'concrete') parts.push(as(q, 'tm:granite'));
        else if (q.m === trim) parts.push(as(q, metal));
        else if (q.m === 'porcelain') faces.push(dialFace(q, variant === 1 ? 'pewter' : 'brass'));
        else keep(q);
      }
      break;
    }
    case 'tmBellFrame':
      for (const q of src) {
        if (bellDynamic(q)) continue; // (the bell, striker and lever handle: drawn apart for the runtime)
        parts.push(q.m === 'concrete' ? as(q, 'tm:granite') : as(q, q.m));
      }
      break;
    case 'tmWaterClock':
      for (const q of src) {
        if (q.m === 'concrete') parts.push(as(q, 'tm:granite'));
        else if (q.m === 'glass' && q.s[1] < 0.05) continue; // (the basin's water sheet: dynamic water)
        else if (q.m === 'porcelain') faces.push(dialFace(q, 'pewter'));
        else if (q.m === 'black' && q.s[0] < 0.02) continue; // (the hands: dynamic)
        else keep(q);
      }
      // the basin's kerb round the top of its stone block (the water stands inside it: WATER_CLOCK.basin)
      parts.push({m: 'tm:granite', s: [3.2, 0.12, 0.1], p: [0, 0.56, 0.55]}, {m: 'tm:granite', s: [3.2, 0.12, 0.1], p: [0, 0.56, -0.29]},
        {m: 'tm:granite', s: [0.1, 0.12, 0.74], p: [-1.55, 0.56, 0.13]}, {m: 'tm:granite', s: [0.1, 0.12, 0.74], p: [1.55, 0.56, 0.13]});
      break;
    case 'tmStoneLantern': case 'tmGardenRock':
      for (const q of src) parts.push(q.m === 'concrete' ? as(q, 'tm:granite') : as(q, q.m));
      break;
    case 'tmBambooScreen':
      for (const q of src) parts.push(q.m === 'paintYellow' ? as(q, 'tm:bamboo') : as(q, q.m));
      break;
    case 'tmTsukubai':
      for (const q of src) {
        // the basin's top slab becomes a ring of stone round the water (the water stands in it, not under a lid)
        if (q.m === 'concrete' && Math.abs(q.p[1] - 0.45) < 0.01) {
          const o = q.s[0] / 2, t = 0.07, y = q.p[1], hh = q.s[1];
          parts.push({m: 'tm:granite', s: [q.s[0], hh, t], p: [q.p[0], y, q.p[2] + o - t / 2]}, {m: 'tm:granite', s: [q.s[0], hh, t], p: [q.p[0], y, q.p[2] - o + t / 2]},
            {m: 'tm:granite', s: [t, hh, q.s[2] - 2 * t], p: [q.p[0] + o - t / 2, y, q.p[2]]}, {m: 'tm:granite', s: [t, hh, q.s[2] - 2 * t], p: [q.p[0] - o + t / 2, y, q.p[2]]});
        } else if (q.m === 'glass') parts.push({m: 'tm:water', s: [q.s[0] - 0.02, 0.02, q.s[2] - 0.02], p: [q.p[0], 0.455, q.p[2]]});
        else parts.push(as(q, q.m === 'concrete' ? 'tm:granite' : q.m === 'paintYellow' ? 'tm:bamboo' : q.m));
      }
      break;
    case 'tmRillChannel':
      for (const q of src) parts.push(as(q, q.m === 'concrete' ? 'tm:granite' : q.m === 'glass' ? 'tm:water' : q.m));
      break;
    case 'tmRaisedBed':
      for (const q of src) parts.push(q.m === 'black' ? as(q, 'tm:soil') : as(q, q.m));
      break;
    case 'tmRoofShrine':
      for (const q of src) parts.push(as(q, q.m === 'concrete' ? 'tm:granite' : q.m === 'wood' ? 'tm:decking' : q.m));
      break;
    case 'tmPaperLantern': {
      const tint = WASHI_TINT[(variant % 2) as 0 | 1];
      for (const q of src) parts.push(q.m === 'paintRed' || q.m === 'paintWhite' ? {...as(q, 'tm:washi'), color: tint} : as(q, q.m));
      break;
    }
    case 'tmDepartureBoard':
      for (const q of src) {
        if (q.m === 'black' && q.s[2] < 0.05) faces.push({atlas: 'led', w: q.s[0], h: q.s[1], p: [q.p[0], q.p[1], q.p[2] + Math.sign(q.p[2]) * 0.0105], ry: q.p[2] < 0 ? Math.PI : 0});
        else keep(q);
      }
      break;
    case 'tmMessageBoard':
      for (const q of src) {
        if (q.m === 'noticeBoard') { keep(q); faces.push({atlas: 'decal', w: q.s[0], h: q.s[1], p: [q.p[0], q.p[1], q.p[2] + q.s[2] / 2 + 0.002], ry: 0}); }
        else keep(q);
      }
      break;
    default:
      for (const q of src) keep(q);
  }
  return {parts, faces};
}

/** The dial art quad replacing a porcelain dial box (its front face, turned with it). */
function dialFace(q: DestDrawnPart, dial: 'brass' | 'pewter'): Face {
  const ry = q.ry ?? 0, d = q.s[2] / 2 + 0.001;
  return {atlas: 'decal', w: q.s[0], h: q.s[1], p: [r3(q.p[0] + Math.sin(ry) * d), q.p[1], r3(q.p[2] + Math.cos(ry) * d)], ry, dial};
}

/** The bell frame's runtime-driven pieces: the bell (5 dark boxes on the centre line), the striker log + ropes, the red handle. */
function bellDynamic(q: DestDrawnPart): boolean {
  if (q.m === 'steelDark' && Math.abs(q.p[0]) < 1e-6 && q.p[1] > 2.2 && q.p[1] < 3.6) return true;
  if (q.m === 'wood' && q.p[0] < -0.5 && Math.abs(q.p[1] - 2.66) < 0.01) return true;
  if (q.m === 'black' && q.p[0] < -0.5 && q.p[1] > 3.2) return true;
  return q.m === 'paintRed';
}

// ---------------------------------------------------------------------------------------------
// Materials / geometry

/** The material of a part ref (a terminal finish, a purpose paint or a shape paint): the runtime's views share them. */
export function terminalMaterialOf(wm: WorldMaterials, m: MatRef): THREE.Material {
  return materialOf(wm, m);
}
function materialOf(wm: WorldMaterials, m: MatRef): THREE.Material {
  if (m === 'tm:washi') return terminalWashi(wm);
  if (m === 'tm:water') return terminalWater(wm);
  if (m.startsWith('tm:')) return terminalSurface(wm, m.slice(3) as TerminalPropSet);
  return isPurposeMat(m) ? purposeMaterial(m) : shapeMaterials(wm)[m as ShapeMat];
}

function partGeo(part: TPart): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(part.s[0], part.s[1], part.s[2]);
  if (part.rx) g.rotateX(part.rx);
  if (part.ry) g.rotateY(part.ry);
  g.translate(part.p[0], part.p[1], part.p[2]);
  if (part.color) {
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(part.color, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  return g;
}

/** Parts merged per material (a geometry per material), in prop frame. */
export function mergedParts(parts: readonly TPart[]): Map<MatRef, THREE.BufferGeometry> {
  const by = new Map<MatRef, THREE.BufferGeometry[]>();
  for (const q of parts) { let l = by.get(q.m); if (!l) by.set(q.m, (l = [])); l.push(partGeo(q)); }
  const out = new Map<MatRef, THREE.BufferGeometry>();
  for (const [m, geos] of by) {
    const g = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
    if (geos.length > 1) for (const x of geos) x.dispose();
    out.set(m, g);
  }
  return out;
}

const byLevel = <T extends {level?: number}>(list: readonly T[]) => {
  const m = new Map<number, T[]>();
  for (const p of list) { const l = m.get(p.level ?? 0); if (l) l.push(p); else m.set(p.level ?? 0, [p]); }
  return m;
};

function instanced(group: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, list: readonly PropPlacement[], name: string, local?: THREE.Matrix4 | null): void {
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  for (const [level, ps] of byLevel(list)) {
    const im = new THREE.InstancedMesh(geo, mat, ps.length);
    ps.forEach((p, i) => im.setMatrixAt(i, local ? worldM(p).multiply(local) : worldM(p)));
    im.name = name;
    im.userData.level = level;
    im.computeBoundingSphere();
    group.add(im);
  }
}

/** A face quad of placement p in world space with its atlas rect's UVs. */
function faceGeo(p: PropPlacement, f: Face, rect: AtlasRect): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(f.w, f.h), uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, rect[0] + uv.getX(i) * (rect[2] - rect[0]), rect[1] + uv.getY(i) * (rect[3] - rect[1]));
  if (f.ry) g.rotateY(f.ry);
  g.translate(f.p[0], f.p[1], f.p[2]);
  g.applyMatrix4(worldM(p));
  return g;
}

/** Faces of several placements merged per storey into one mesh of `mat`. */
function drawFaces(group: THREE.Group, name: string, mat: THREE.Material, items: {p: PropPlacement; geo: THREE.BufferGeometry}[]): void {
  for (const [level, list] of byLevel(items.map(e => ({...e, level: e.p.level ?? 0})))) {
    const geo = list.length > 1 ? mergeGeometries(list.map(e => e.geo), false) : list[0].geo;
    if (list.length > 1) for (const e of list) e.geo.dispose();
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.userData.level = level;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    group.add(m);
  }
}

// ---------------------------------------------------------------------------------------------
// Dynamic handles (the runtime reads them after the world build)

/** The water clock's driven meshes. */
export interface WaterClockView {
  prop: PropPlacement;
  /** Its driven geometry (prop frame): WATER_CLOCK on the code version, the measured one on the model. */
  geom: WaterClockGeom;
  /** Instances 0..2 vessels, 3 the basin, 4..6 the streams (unit boxes scaled per frame). */
  water: THREE.InstancedMesh;
  /** The two hands' pivot (turned about the dial's normal) and each hand. */
  hands: {pivot: THREE.Group; hour: THREE.Object3D; minute: THREE.Object3D};
  /** The crest disc over the dial (scaled 0 → 1 as it blooms). */
  crest: THREE.Mesh;
  root: THREE.Group;
}
/**
 * The bell frame's driven pivots (prop frame: the striker about its beam axis, the bell about its yoke, the handle about its post). On the
 * model: the five bells swing together about the beam (`swing` 'x'), the lever turns towards the puller (`pull` > 0) and the striker is
 * empty (the clappers are the bells' own). `anchors`: the lever grip and the bells' centre (prop frame) the runtime aims / sounds at.
 */
export interface BellView {
  prop: PropPlacement; root: THREE.Group; striker: THREE.Group; bell: THREE.Group; handle: THREE.Group;
  swing: 'x' | 'z'; swingAmp: number; pull: number; anchors: {lever: V3; bell: V3};
}
export interface TerminalPropHandles { waterClock: WaterClockView | null; bell: BellView | null }
const HANDLES = new WeakMap<StationLayout, TerminalPropHandles>();
/** The driven pieces drawn for `layout` (its last world build). */
export const terminalPropHandles = (layout: StationLayout): TerminalPropHandles => {
  let h = HANDLES.get(layout);
  if (!h) HANDLES.set(layout, (h = {waterClock: null, bell: null}));
  return h;
};

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const IDENTITY = new THREE.Matrix4();
/** Every mesh under root carries its storey (the level culler reads meshes). */
const tagLevel = (root: THREE.Object3D, level: number) => root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.userData.level = level; });

/** Water level of an instance (0..1): its box from the vessel / basin floor up (streams: on / off). */
export function setWaterLevel(v: WaterClockView, i: number, level: number, tmp = new THREE.Matrix4()): void {
  const k = Math.max(0, Math.min(1, level)), W = v.geom;
  const tiny = 1e-4;
  if (i < 3) {
    const [x, y, z] = W.vessels[i], h = Math.max(tiny, W.inner.h * k);
    tmp.makeTranslation(x, y - W.inner.h / 2 + h / 2, z).multiply(new THREE.Matrix4().makeScale(k > 0 ? W.inner.w : tiny, h, k > 0 ? W.inner.d : tiny));
  } else if (i === 3) {
    const b = W.basin, h = Math.max(tiny, b.h * k);
    tmp.makeTranslation(b.x ?? 0, b.y + h / 2, b.z).multiply(new THREE.Matrix4().makeScale(k > 0 ? b.w : tiny, h, k > 0 ? b.d : tiny));
  } else {
    const [x, top, bot, z] = W.streams[i - 4], len = (top - bot) * k;
    tmp.makeTranslation(x, top - len / 2, z).multiply(new THREE.Matrix4().makeScale(k > 0 ? 0.035 : tiny, Math.max(tiny, len), k > 0 ? 0.035 : tiny));
  }
  v.water.setMatrixAt(i, tmp);
  v.water.instanceMatrix.needsUpdate = true;
}

/** Hand angles (rad, clockwise from 12) of a time (hours, minutes). */
export const handAngles = (h: number, m: number) => ({hour: ((h % 12) + m / 60) * (Math.PI / 6), minute: m * (Math.PI / 30)});

function buildWaterClockView(group: THREE.Group, wm: WorldMaterials, p: PropPlacement, decal: THREE.Material, crestRect: AtlasRect, geom: WaterClockGeom = WATER_CLOCK,
  handMat: THREE.Material = shapeMaterials(wm).black): WaterClockView {
  const root = new THREE.Group();
  root.name = 'terminal-waterclock';
  root.userData.level = p.level ?? 0;
  root.matrixAutoUpdate = false;
  root.matrix.copy(worldM(p));
  const water = new THREE.InstancedMesh(unitBox, terminalWater(wm), 7);
  water.name = 'terminal-waterclock-water';
  water.userData.level = p.level ?? 0;
  water.frustumCulled = false; // (the instances change scale: a fixed bound would be stale)
  root.add(water);
  const view: WaterClockView = {prop: p, geom, water, root, hands: null!, crest: null!};
  for (let i = 0; i < 7; i++) setWaterLevel(view, i, 0);
  // the hands on their pivot at the dial centre (in front of the dial art)
  const D = geom.dial, pivot = new THREE.Group();
  pivot.name = 'terminal-waterclock-hands';
  pivot.position.set(D.x, D.y, D.z + 0.012);
  const hand = (len: number, w: number, z: number) => {
    const g = new THREE.BoxGeometry(w, len, 0.015);
    g.translate(0, len / 2 - 0.04, z);
    const m = new THREE.Mesh(g, handMat);
    m.name = 'terminal-waterclock-hand';
    pivot.add(m);
    return m;
  };
  const hour = hand(D.size * 0.3, 0.05, 0), minute = hand(D.size * 0.44, 0.035, 0.008);
  root.add(pivot);
  view.hands = {pivot, hour, minute};
  setHands(view, TERMINAL_CLOCK_STOP.h, TERMINAL_CLOCK_STOP.m);
  // the crest disc (the decal atlas' crest dial), hidden until it blooms
  const cg = new THREE.CircleGeometry(D.size / 2, 40), uv = cg.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, crestRect[0] + uv.getX(i) * (crestRect[2] - crestRect[0]), crestRect[1] + uv.getY(i) * (crestRect[3] - crestRect[1]));
  const crest = new THREE.Mesh(cg, decal);
  crest.name = 'terminal-waterclock-crest';
  crest.position.set(D.x, D.y, D.z + 0.004);
  crest.scale.setScalar(1e-3);
  crest.visible = false;
  root.add(crest);
  view.crest = crest;
  tagLevel(root, p.level ?? 0);
  group.add(root);
  root.updateMatrixWorld(true);
  return view;
}

/** Turns the water clock's hands to (h, m). */
export function setHands(v: WaterClockView, h: number, m: number): void {
  const a = handAngles(h, m);
  // clockwise as seen from the front (+Z): a negative turn about +Z
  v.hands.hour.rotation.set(0, 0, -a.hour);
  v.hands.minute.rotation.set(0, 0, -a.minute);
}

function buildBellView(group: THREE.Group, wm: WorldMaterials, p: PropPlacement): BellView {
  const src = TERMINAL_KIND_SPECS.tmBellFrame.parts!(p.variant ?? 0).filter(bellDynamic);
  const root = new THREE.Group();
  root.name = 'terminal-bell';
  root.userData.level = p.level ?? 0;
  root.matrixAutoUpdate = false;
  root.matrix.copy(worldM(p));
  const pivotAt = (name: string, at: V3, parts: TPart[]): THREE.Group => {
    const g = new THREE.Group();
    g.name = `terminal-bell-${name}`;
    g.position.set(at[0], at[1], at[2]);
    for (const [m, geo] of mergedParts(parts.map(q => ({...q, p: [q.p[0] - at[0], q.p[1] - at[1], q.p[2] - at[2]] as V3})))) {
      const mesh = new THREE.Mesh(geo, materialOf(wm, m));
      mesh.name = `terminal-bell-${name}-${m.replace('tm:', '')}`;
      g.add(mesh);
    }
    root.add(g);
    return g;
  };
  const pick = (f: (q: DestDrawnPart) => boolean, m?: MatRef) => src.filter(f).map(q => ({m: m ?? q.m, s: q.s, p: q.p, ...(q.rx ? {rx: q.rx} : {}), ...(q.ry ? {ry: q.ry} : {})}) as TPart);
  const bell = pivotAt('bell', [0, 3.59, 0], pick(q => q.m === 'steelDark', 'tm:bronze'));
  const striker = pivotAt('striker', [-0.78, 3.79, 0], pick(q => q.m === 'wood' || q.m === 'black'));
  const handle = pivotAt('handle', [0.7, 1.05, 0.6], pick(q => q.m === 'paintRed'));
  tagLevel(root, p.level ?? 0);
  group.add(root);
  root.updateMatrixWorld(true);
  return {prop: p, root, striker, bell, handle, swing: 'z', swingAmp: 0.2, pull: -0.7, anchors: {lever: [0.7, 1.08, 0.48], bell: [0, 2.7, 0]}};
}

/** The model bell frame's driven parts: its own `bells` / `lever` meshes on pivots at the measured beam axis / lever hub. */
function buildBellModelView(group: THREE.Group, p: PropPlacement, gltf: GLTF, m: TerminalPropModel): BellView | null {
  const a = terminalAnchors<BellAnchors>(m);
  const src = (part: string) => gltf.scene.getObjectByName(`${m.key}-${part}`) as THREE.Mesh | undefined;
  const bells = src('bells'), lever = src('lever');
  if (!bells?.isMesh || !lever?.isMesh) return null;
  const root = new THREE.Group();
  root.name = 'terminal-bell';
  root.userData.level = p.level ?? 0;
  root.matrixAutoUpdate = false;
  root.matrix.copy(worldM(p));
  const pivotAt = (name: string, at: V3, from?: THREE.Mesh): THREE.Group => {
    const g = new THREE.Group();
    g.name = `terminal-bell-${name}`;
    g.position.set(at[0], at[1], at[2]);
    if (from) {
      // (the library's geometry / material, shared: the file's frame is the prop frame)
      const mesh = new THREE.Mesh(from.geometry, from.material);
      mesh.name = `terminal-bell-${name}-model`;
      mesh.position.set(-at[0], -at[1], -at[2]);
      g.add(mesh);
    }
    root.add(g);
    return g;
  };
  const bell = pivotAt('bell', a.bellPivot, bells), handle = pivotAt('handle', a.leverPivot, lever), striker = pivotAt('striker', a.bellPivot);
  tagLevel(root, p.level ?? 0);
  group.add(root);
  root.updateMatrixWorld(true);
  return {prop: p, root, striker, bell, handle, swing: 'x', swingAmp: 0.14, pull: 0.45, anchors: {lever: a.lever, bell: a.bell}};
}

// ---------------------------------------------------------------------------------------------
// The drawer

/** The loaded model drawing `kind` / `variant` (null: the code parts draw it). */
function modelFor(kind: TerminalKind, variant: number, lib?: Readonly<Record<string, GLTF | undefined>>): {m: TerminalPropModel; gltf: GLTF} | null {
  const m = terminalModelOf(kind, variant), gltf = m ? lib?.[m.key] : undefined;
  return m && gltf ? {m, gltf} : null;
}
const STOP = {hour: ((TERMINAL_CLOCK_STOP.h % 12) + TERMINAL_CLOCK_STOP.m / 60) * (Math.PI / 6), minute: TERMINAL_CLOCK_STOP.m * (Math.PI / 30)};

/**
 * Renders one terminal kind's placements in the terminal's finishes: a variant whose Meshy model `lib` holds draws the model (its meshes
 * instanced per storey, the code overlays on its anchors), any other the code parts. Returns the instance count.
 */
export function buildTerminalProp(group: THREE.Group, kind: TerminalKind, list: readonly PropPlacement[], wm: WorldMaterials, layout?: StationLayout,
  lib?: Readonly<Record<string, GLTF | undefined>>): number {
  if (!list.length) return 0;
  const byVariant = new Map<number, PropPlacement[]>();
  for (const p of list) { const l = byVariant.get(p.variant ?? 0); if (l) l.push(p); else byVariant.set(p.variant ?? 0, [p]); }
  const decals = layout ? terminalDecals(layout) : null;
  const faceItems: {atlas: 'decal' | 'led'; p: PropPlacement; geo: THREE.BufferGeometry}[] = [];
  for (const [v, ps] of byVariant) {
    const model = modelFor(kind, v, lib);
    let parts: TPart[], faces: Face[];
    if (model) {
      // the model's meshes (the bell frame's bells / lever: its driven view's, when there is one)
      const local = terminalModelVariantMatrix(kind, v), own = [`${model.m.key}-bells`, `${model.m.key}-lever`];
      const driven = layout && kind === 'tmBellFrame' && own.every(nm => model.gltf.scene.getObjectByName(nm)) ? new Set(own) : null;
      let n = 0;
      model.gltf.scene.updateMatrixWorld(true);
      model.gltf.scene.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || driven?.has(mesh.name)) return;
        const at = mesh.matrixWorld.equals(IDENTITY) ? local : (local ? local.clone().multiply(mesh.matrixWorld) : mesh.matrixWorld);
        instanced(group, mesh.geometry, mesh.material as THREE.Material, ps, `prop-${kind}-v${v}-model${n++ ? `-${n - 1}` : ''}`, at);
      });
      ({parts, faces} = terminalModelOverlays(kind, model.m, STOP));
    } else ({parts, faces} = finished(kind, v));
    for (const [m, geo] of mergedParts(parts)) instanced(group, geo, materialOf(wm, m), ps, `prop-${kind}-v${v}-${m.replace('tm:', 'tm-')}`);
    for (const p of ps) faces.forEach((f, k) => {
      const rect = faceRect(kind, f, p, k, layout);
      if (rect) faceItems.push({atlas: f.atlas, p, geo: faceGeo(p, f, rect)});
    });
  }
  const dec = faceItems.filter(e => e.atlas === 'decal'), led = faceItems.filter(e => e.atlas === 'led');
  if (dec.length) drawFaces(group, `terminal-${kind}-faces`, decals?.material ?? shapeMaterials(wm).porcelain, dec);
  if (led.length) drawFaces(group, `terminal-${kind}-led`, (layout ? terminalLed(layout).material : null) ?? shapeMaterials(wm).screen, led);
  // the driven pieces (one of each per map; any further placement draws them too, at rest)
  if (layout && kind === 'tmWaterClock') {
    const hs = terminalPropHandles(layout);
    hs.waterClock = null;
    for (const p of list) {
      const model = modelFor(kind, p.variant ?? 0, lib), geom = model ? modelWaterClockGeom(terminalAnchors<WaterClockAnchors>(model.m)) : WATER_CLOCK;
      // (the model's dial is a dark bronze disc: light steel hands read on it; the code dial art is light: black hands)
      const v = buildWaterClockView(group, wm, p, decals?.material ?? shapeMaterials(wm).porcelain, decals?.rects.crestDial ?? [0, 0, 1, 1], geom,
        model ? materialOf(wm, 'steelBright') : undefined);
      hs.waterClock ??= v;
    }
  }
  if (layout && kind === 'tmBellFrame') {
    const hs = terminalPropHandles(layout);
    hs.bell = null;
    for (const p of list) {
      const model = modelFor(kind, p.variant ?? 0, lib);
      const v = (model ? buildBellModelView(group, p, model.gltf, model.m) : null) ?? buildBellView(group, wm, p);
      hs.bell ??= v;
    }
  }
  return list.length;
}

/** The atlas rect of face k of placement p (null: not drawn). */
function faceRect(kind: TerminalKind, f: Face, p: PropPlacement, k: number, layout?: StationLayout): AtlasRect | null {
  if (!layout) return [0, 0, 1, 1];
  if (f.atlas === 'led') {
    const boards = layout.props.filter(q => q.kind === 'tmDepartureBoard');
    return terminalLed(layout).rectOf(boards.indexOf(p), f.ry ? 1 : 0);
  }
  const d = terminalDecals(layout).rects;
  if (kind === 'tmMessageBoard') return d.message;
  void k;
  return f.dial === 'pewter' ? d.pewter : d.brass;
}

/** Keys of the material refs a kind draws (QA / tests: the bounded set). */
export function terminalKindMaterials(kind: TerminalKind, variant = 0): string[] {
  const {parts} = finished(kind, variant);
  return [...new Set(parts.map(key))];
}
