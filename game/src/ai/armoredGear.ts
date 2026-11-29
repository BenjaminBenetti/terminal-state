// Task studio-surface-military-base-20261128-204709-01 (lane ARMOR): an ARMORED soldier zombie's visible armour — a HELMET on its Head bone
// and a PLATE CARRIER on its Chest bone of the standard 18-joint zombie rig — and the piece flying off when the rule breaks it
// (ai/armoredZombie.ts resolveArmorHit; feedback: combat/armorHit.ts).
//
// THE PIECES are rigid meshes parented to the bones, so they follow every clip, the ragdoll (it drives the same bones) and a carried
// body's pose; they are never skinned. Models (auth-recovery continuation: user "re-work any hand made items"): the PURPOSE-MADE armour of
// this task — accepted Meshy T2.5 image-to-3D models from Codex initial designs, cooked by tools/asset-pipeline/enemy/build-armored-gear.mjs
// (assets/armoredGear.generated.ts: enemy-armored-helmet.glb, an olive helmet with rails, a front mount plate and a chin strap;
// enemy-armored-carrier.glb, a HOLLOW olive plate carrier with front / back panels, shoulder straps and three front pouches). Their Meshy
// PBR maps are worn AS GENERATED (no grade, no clone: the GLB's own material). They replace the re-graded office gear the fallback pass
// wore (office-gear-helmet / office-gear-armor-vest stay the gear ITEMS' models, untouched).
// AVAILABILITY = the office gear's before: BOOT-loaded (preloadArmorPieces, awaited by Game.load with the other item models), resident in
// every level — wherever an armored body can be built (the base; a CARRIED armored corpse rebuilt in the train or a host station:
// world/corpses.ts buildBody -> Game.buildEnemyActor) the pieces are there. No level asset family (the files are not surface-*).
// Without a loaded file (Node, a failed load) a clearly labelled PROCEDURAL STAND-IN of primitives is worn instead (wornStandin: vertex
// colours, no texture).
// The geometry and material are SHARED by every worn copy (never disposed with an actor; one program for every armored zombie; a
// thrown-off piece reuses the same material, so it needs no new pipeline).
//
// THE FIT is measured per assembled look from the actor's own skinned meshes at its rest pose (the rig's bind-pose local rotations are
// identity: bone frames are aligned with the model frame): the body's Head-weighted vertices give the head box (the cranium: above the
// brow), the Chest- and Spine-weighted vertices of the body AND its worn top the torso box (the carrier sits outside the jacket). The
// helmet is scaled uniformly so its SHELL (the cook's measured largest island; the chin strap hangs below it) is a little wider and
// deeper than the cranium and centred on it, its crown on the head's top, its front rim never below the brow. The carrier is HOLLOW:
// its measured CAVITY (the tightest inner walls along eight rays: an octagon, over the zone it is closed all round) is scaled and
// shifted to the smallest cross-section that holds the torso inside it there and behind the front / back panels below their tops, with
// a margin; its height from the torso box (the shoulder straps on the shoulders). Cached by look (actor root name); deterministic, no RNG.
//
// A BREAK hides the worn piece and throws a rigid copy of it (the same piece: its posed shape, baked) off the body through the bounded
// chunk physics (physics/chunks.ts spawnFlesh: MAX_FLESH_CHUNKS, sleeping, retired, faded out at the end of its life) — never an
// unbounded body.

import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {assetUrl} from '../assets/loader';
import {ARMORED_CARRIER_CAVITY, ARMORED_GEAR_MODELS, ARMORED_HELMET_SHELL} from '../assets/armoredGear.generated';
import {newArmorState, type ArmorPiece, type ArmorState} from './armoredZombie';

/** The visible armour of one armored actor (ZombieActor.armor). */
export interface ArmorWear {
  readonly state: ArmorState;
  /** The worn pieces (wrapper groups under the Chest / Head bones); null when the rig lacks that bone. */
  readonly plate: THREE.Object3D | null;
  readonly helmet: THREE.Object3D | null;
  /** Where each worn piece came from (QA). */
  readonly source: {plate: string; helmet: string};
  /** Hits a standing piece took / pieces broken off (QA / tests). */
  readonly counts: {deflected: number; broken: number; thrown: number};
}

/** The measured fit of one look (root frame, unscaled model metres). */
export interface ArmorFit {
  head: THREE.Box3;
  torso: THREE.Box3;
  /** What the carrier's cavity wraps: x = the torso over its closed zone, z = the torso in front of / behind
   *  it up to where its front / back panel ends, y = the carrier's bottom to the higher panel's top. */
  chest: THREE.Box3;
  /** The head above the brow (the helmet's width / depth / centre). */
  cranium: THREE.Box3;
  /** The plate carrier / helmet transforms in the root frame. */
  plate: THREE.Matrix4;
  helmet: THREE.Matrix4;
}

/** Fit constants (model metres / factors). Measured against the CPU renders (qa-artifacts/surface-military-base/armor/). */
export const ARMOR_FIT = {
  /** The CRANIUM = the head above the brow (brimBelowTop x the head's height under its top). The shell is at least widthGain x its
   *  width and depthGain x its depth, centred on it; its crown crownLift over the head's top, its front rim (brim) never under the brow. */
  helmet: {bone: 'Head', widthGain: 1.38, depthGain: 1.25, crownLift: 0.015, brimBelowTop: 0.42},
  /** The carrier's top (the shoulder straps) topBelowChest under the torso's top, heightOfTorso x the torso's height tall. Its cavity's
   *  width is widthGain .. widthGain x maxGrow x the torso's width over its CLOSED zone (the cook's measured `closed` fractions: the
   *  cummerbund; the arm holes open above); per width the least depth (and its forward / back shift) that holds the closed zone inside
   *  the measured octagon and the torso behind the front / back panels up to where they end, x depthGain; the smallest cross-section
   *  wins. */
  plate: {bone: 'Chest', widthGain: 1.04, depthGain: 1.04, maxGrow: 1.3, topBelowChest: 0.0, heightOfTorso: 0.84},
  /** A thrown-off piece: the throw along the shot (m/s), the lift, the spin (rad/s), the density (kg / m^3 of its box x 0.5). */
  throw: {along: 2.2, up: 1.7, spin: 7, density: {plate: 240, helmet: 220}},
} as const;

/** The carrier fit's width steps (widthGain .. x maxGrow). */
const ARMOR_FIT_WIDTH_STEPS = 15;

/** The cooked model of each piece (assets/armoredGear.generated.ts). */
export const ARMOR_PIECE_MODEL: Readonly<Record<ArmorPiece, {key: string; url: string}>> = {plate: ARMORED_GEAR_MODELS.carrier, helmet: ARMORED_GEAR_MODELS.helmet};

// ---------------------------------------------------------------------------------------------------------------------------
// The models: boot-loaded once (Game.load awaits preloadArmorPieces); tests / a re-delivery register them directly

const pieceModels = new Map<ArmorPiece, {scene: THREE.Object3D}>();
let preload: Promise<void> | null = null;

/** Fetch both GLBs once (no browser / a failure resolves quietly -> the worn stand-in). Never rejects. */
export function preloadArmorPieces(): Promise<void> {
  if (preload) return preload;
  if (typeof window === 'undefined') return (preload = Promise.resolve());
  const loader = new GLTFLoader();
  preload = Promise.all((['helmet', 'plate'] as const).map(piece => {
    const url = ARMOR_PIECE_MODEL[piece].url;
    return loader.loadAsync(assetUrl(url)).then(g => { if (g?.scene && !pieceModels.has(piece)) pieceModels.set(piece, g); },
      err => { console.warn(`armored zombie: ${url} did not load — the worn stand-in is used`, err); });
  })).then(() => undefined);
  return preload;
}

/** Use an already-loaded model for a piece (tests; null = back to the stand-in). Call before the first armored zombie is built, or
 *  resetArmorFits() afterwards. */
export function registerArmorPieceModel(piece: ArmorPiece, gltf: {scene: THREE.Object3D} | null): void {
  if (gltf) pieceModels.set(piece, gltf); else pieceModels.delete(piece);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Templates: the cooked model when loaded, else the worn stand-in (cached per source)

interface Template {
  obj: THREE.Object3D;
  source: string;
  /** Its bounds (template frame). */
  box: THREE.Box3;
  /** helmet: the shell's bounds (the fit's width / crown) and its FRONT rim's height (the brim over the brow); carrier: the bounds. */
  shell: THREE.Box3;
  brim: number;
  /** carrier: its hollow (template frame; assets/armoredGear.generated.ts ARMORED_CARRIER_CAVITY); helmet: unused. */
  cavity: Cavity;
}
const templates = new Map<string, Template>();

/** A carrier's hollow: the inner walls (x / z), the ray origin and the octagon of inner wall distances along +x, +x+z, +z, -x+z, -x,
 *  -x-z, -z, +x-z; the height fractions (of its bounds) it is closed all round, and up to which its front / back panel stands. */
interface Cavity {
  x: readonly [number, number]; z: readonly [number, number];
  origin: readonly [number, number]; rays: readonly number[];
  closed: readonly [number, number]; front: number; back: number;
}

function template(piece: ArmorPiece): Template {
  const model = pieceModels.get(piece);
  const key = `${piece}|${model ? model.scene.uuid : 'standin'}`;
  let t = templates.get(key);
  if (t) return t;
  const obj = model ? model.scene.clone(true) : wornStandin(piece); // (a clone shares the model's geometry and material: kept as generated)
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  let shell = box.clone(), brim = box.min.y, cavity: Template['cavity'] = STANDIN_CAVITY;
  if (model && piece === 'helmet') {
    shell = new THREE.Box3(new THREE.Vector3(...ARMORED_HELMET_SHELL.min), new THREE.Vector3(...ARMORED_HELMET_SHELL.max));
    brim = ARMORED_HELMET_SHELL.brim;
  }
  if (model && piece === 'plate') cavity = ARMORED_CARRIER_CAVITY;
  t = {obj, box, shell, brim, cavity, source: model ? `${ARMOR_PIECE_MODEL[piece].url} (Meshy T2.5 image-to-3D of a Codex design; its maps as generated)`
    : `procedural worn stand-in (ai/armoredGear.ts: ${ARMOR_PIECE_MODEL[piece].url} is not loaded)`};
  templates.set(key, t);
  return t;
}

let standinMat: THREE.MeshStandardMaterial | null = null;
function standinMaterial(): THREE.MeshStandardMaterial {
  standinMat ??= new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.82, metalness: 0.05, name: 'armor-standin'});
  return standinMat;
}

function painted(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (geo !== g) g.dispose();
  const n = geo.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return geo;
}

/** The stand-in carrier's hollow (the inner faces of its plate bags and cummerbund sides, below; fractions of its 0.05..0.48 bounds). */
const STANDIN_CAVITY: Cavity = {x: [-0.15, 0.15], z: [-0.105, 0.105], origin: [0, 0], rays: [0.15, 0.1485, 0.105, 0.1485, 0.15, 0.1485, 0.105, 0.1485],
  closed: [0.03, 0.48], front: 0.95, back: 0.97};

/**
 * The procedural worn stand-ins (frame: origin bottom-centre, front +Z, metres — the cooked pieces' frame): an olive combat helmet
 * (dome + rim) and an olive plate carrier (front / back plate bags, cummerbund, shoulder straps, front pouches). Primitives only.
 */
export function wornStandin(piece: ArmorPiece): THREE.Object3D {
  const P: THREE.BufferGeometry[] = [];
  const olive = 0x4d5236, dark = 0x353925, strap = 0x2b2d22;
  const box = (w: number, h: number, d: number, x: number, y0: number, z: number, color: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y0 + h / 2, z);
    return painted(g, color);
  };
  if (piece === 'helmet') {
    const dome = new THREE.SphereGeometry(0.132, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(1, 1.0, 1.12);
    dome.translate(0, 0.03, 0);
    P.push(painted(dome, olive));
    const rim = new THREE.CylinderGeometry(0.137, 0.14, 0.035, 20, 1, true);
    rim.scale(1, 1, 1.12);
    rim.translate(0, 0.0175, 0);
    P.push(painted(rim, dark));
  } else {
    P.push(box(0.34, 0.4, 0.05, 0, 0.06, 0.13, olive), box(0.34, 0.42, 0.05, 0, 0.05, -0.13, olive)); // front / back plate bags
    P.push(box(0.05, 0.2, 0.24, -0.175, 0.06, 0, dark), box(0.05, 0.2, 0.24, 0.175, 0.06, 0, dark)); // cummerbund sides
    P.push(box(0.06, 0.03, 0.3, -0.11, 0.45, 0, strap), box(0.06, 0.03, 0.3, 0.11, 0.45, 0, strap)); // shoulder straps
    for (const x of [-0.1, 0, 0.1]) P.push(box(0.085, 0.12, 0.04, x, 0.07, 0.17, dark)); // magazine pouches
  }
  const merged = mergeGeometries(P, false);
  for (const g of P) g.dispose();
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, standinMaterial());
  mesh.name = `armor-standin-${piece}`;
  const root = new THREE.Group();
  root.add(mesh);
  return root;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Fit

const fits = new Map<string, ArmorFit>();
const vtx = new THREE.Vector3(), inv = new THREE.Matrix4(), toRoot = new THREE.Matrix4();

/** The actor surface the fit reads (ZombieActor satisfies it). */
export interface ArmorActor {
  readonly root: THREE.Object3D;
  readonly meshes: readonly THREE.SkinnedMesh[];
  bone(name: string): THREE.Object3D | undefined;
  armor: ArmorWear | null;
}

/** Each vertex (root frame) of `meshes` whose dominant skin bone is in `bones` (only those inside `yBand`, when given). `inv` = the
 *  root's inverse world matrix. */
function eachWeighted(meshes: readonly THREE.SkinnedMesh[], bones: ReadonlySet<string>, yBand: readonly [number, number] | undefined, fn: (v: THREE.Vector3) => void): void {
  for (const m of meshes) {
    const g = m.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position;
    if (!si || !sw || !pos || !m.skeleton) continue;
    const names = m.skeleton.bones.map(b => b.name);
    toRoot.multiplyMatrices(inv, m.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      let best = 0, w = sw.getX(i);
      if (sw.getY(i) > w) { w = sw.getY(i); best = 1; }
      if (sw.getZ(i) > w) { w = sw.getZ(i); best = 2; }
      if (sw.getW(i) > w) { w = sw.getW(i); best = 3; }
      const bi = best === 0 ? si.getX(i) : best === 1 ? si.getY(i) : best === 2 ? si.getZ(i) : si.getW(i);
      if (!bones.has(names[bi])) continue;
      m.getVertexPosition(i, vtx); // (SkinnedMesh: already skinned by the current bone matrices)
      vtx.applyMatrix4(toRoot);
      if (yBand && (vtx.y < yBand[0] || vtx.y > yBand[1])) continue;
      fn(vtx);
    }
  }
}

/** Bounds (root frame) of the vertices whose dominant skin bone is in `bones`, over `meshes` (only those inside `yBand`, when given). */
function weightedBox(meshes: readonly THREE.SkinnedMesh[], bones: ReadonlySet<string>, yBand?: readonly [number, number]): THREE.Box3 {
  const box = new THREE.Box3();
  eachWeighted(meshes, bones, yBand, v => { box.expandByPoint(v); });
  return box;
}

/** The hollow's measured octagon (cavity frame x / z): its vertices along the eight rays from the ray origin (straight chords between
 *  them: never further out than the real, rounded wall), as its FRONT chain (+x round +z to -x) and its BACK chain (-x round -z to +x). */
function cavityChains(cav: Pick<Cavity, 'origin' | 'rays'>): {front: [number, number][]; back: [number, number][]} {
  const s = Math.PI / 4, v = cav.rays.map((r, i): [number, number] => [cav.origin[0] + r * Math.cos(i * s), cav.origin[1] + r * Math.sin(i * s)]);
  return {front: [0, 1, 2, 3, 4].map(i => v[i]), back: [4, 5, 6, 7, 0].map(i => v[i])};
}

/** A chain's z at cavity x `X` (NaN outside its x span). */
function chainZ(chain: readonly (readonly [number, number])[], X: number): number {
  for (let i = 0; i + 1 < chain.length; i++) {
    const [ax, az] = chain[i], [bx, bz] = chain[i + 1];
    if (X < Math.min(ax, bx) || X > Math.max(ax, bx)) continue;
    return Math.abs(bx - ax) < 1e-12 ? (Math.abs(az) < Math.abs(bz) ? az : bz) : az + ((bz - az) * (X - ax)) / (bx - ax);
  }
  return NaN;
}

const HEAD = new Set(['Head']), TORSO = new Set(['Chest', 'Spine']);

/**
 * The fit of an actor's look (cached by its root name: type + look). Call at the actor's REST pose (right after construction: no clip has
 * been applied yet). Null when its rig has no Head / Chest bone or no weighted vertices there.
 */
export function measureArmorFit(a: ArmorActor): ArmorFit | null {
  const key = a.root.name;
  const hit = fits.get(key);
  if (hit) return hit;
  a.root.updateMatrixWorld(true);
  inv.copy(a.root.matrixWorld).invert();
  const body = a.meshes.filter(m => m.userData.slot === 'body');
  const torsoMeshes = a.meshes.filter(m => m.userData.slot === 'body' || m.userData.slot === 'upper');
  const head = weightedBox(body.length ? body : a.meshes, HEAD);
  const torso = weightedBox(torsoMeshes, TORSO);
  if (head.isEmpty() || torso.isEmpty()) return null;
  const H = ARMOR_FIT.helmet, Pf = ARMOR_FIT.plate;
  // the helmet: uniform, its SHELL wider and deeper than the CRANIUM (the head above the brow) and centred on it; the shell's crown just
  // above the head's top — unless that would pull its front rim (the brim) under the brow (a deep shell on a short head): then the brim
  // sits at the brow and the crown rides higher. The side rails and the nape reach lower than the brim, and the chin strap hangs below,
  // as generated.
  const ht = template('helmet'), sh = ht.shell, shs = sh.getSize(new THREE.Vector3()), shc = sh.getCenter(new THREE.Vector3());
  const hs = head.getSize(new THREE.Vector3()), brow = head.max.y - H.brimBelowTop * hs.y;
  const crBox = weightedBox(body.length ? body : a.meshes, HEAD, [brow, Infinity]);
  const cranium = crBox.isEmpty() ? head.clone() : crBox;
  const crs = cranium.getSize(new THREE.Vector3()), crc = cranium.getCenter(new THREE.Vector3());
  const k = Math.max((crs.x * H.widthGain) / Math.max(1e-3, shs.x), (crs.z * H.depthGain) / Math.max(1e-3, shs.z));
  const brim = Math.max(head.max.y + H.crownLift - (sh.max.y - ht.brim) * k, brow);
  const helmet = new THREE.Matrix4().compose(new THREE.Vector3(crc.x - shc.x * k, brim - ht.brim * k, crc.z - shc.z * k), new THREE.Quaternion(), new THREE.Vector3(k, k, k));
  // the plate carrier: its height from the whole torso (the shoulder straps on the shoulders, the hem over the belly); its hollow CAVITY
  // wraps the torso — body and worn top — wherever the carrier has walls: all round over the zone it is closed (the cummerbund; the
  // arm holes open above), in front of / behind it below where each panel ends (a hood or collar bunched at the shoulders, above the
  // panels, never makes it deeper). The smallest cross-section that does it: per width (widthGain .. x maxGrow over the closed zone's
  // width), the depth and the forward / back shift where the front and back walls need the same depth scale (each torso point of the
  // closed zone inside the measured octagon, each panel-zone point behind its panel), then x depthGain
  const ts = torso.getSize(new THREE.Vector3());
  const pt = template('plate'), cav = pt.cavity, H0 = Math.max(1e-3, pt.box.max.y - pt.box.min.y);
  const top = torso.max.y - Pf.topBelowChest, h = ts.y * Pf.heightOfTorso, bottom = top - h, at = (f: number) => bottom + f * h;
  const closedY = [at(cav.closed[0]), at(cav.closed[1])] as const, frontTop = at(cav.front), backTop = at(cav.back);
  const ring: number[] = [], xs = new THREE.Box3();
  let frontMax = -Infinity, backMin = Infinity;
  eachWeighted(torsoMeshes, TORSO, [bottom, Math.max(frontTop, backTop)], v => {
    if (v.y >= closedY[0] && v.y <= closedY[1]) { ring.push(v.x, v.z); xs.expandByPoint(v); }
    if (v.y <= frontTop) frontMax = Math.max(frontMax, v.z);
    if (v.y <= backTop) backMin = Math.min(backMin, v.z);
  });
  if (xs.isEmpty()) xs.copy(torso);
  if (!Number.isFinite(frontMax)) frontMax = torso.max.z;
  if (!Number.isFinite(backMin)) backMin = torso.min.z;
  const chest = new THREE.Box3(new THREE.Vector3(xs.min.x, bottom, backMin), new THREE.Vector3(xs.max.x, Math.max(frontTop, backTop), frontMax));
  const cs = chest.getSize(new THREE.Vector3()), cc = chest.getCenter(new THREE.Vector3());
  const sy = h / H0, ty = top - sy * pt.box.max.y;
  const cw = Math.max(1e-3, cav.x[1] - cav.x[0]), cmx = (cav.x[0] + cav.x[1]) / 2, chains = cavityChains(cav);
  const n = ring.length / 2, zf = new Float64Array(n), zb = new Float64Array(n);
  // the depth scale the front / back walls need with the cavity's z = 0 at root z `tz` (the front's falls as it moves forward, the back's rises)
  const need = (tz: number): [number, number] => {
    let F = Math.max(0, (frontMax - tz) / cav.z[1]), B = Math.max(0, (backMin - tz) / cav.z[0]);
    for (let i = 0; i < n; i++) { const d = ring[2 * i + 1] - tz; if (d > 0) F = Math.max(F, d / zf[i]); else B = Math.max(B, d / zb[i]); }
    return [F, B];
  };
  let best: {sx: number; sz: number; tz: number} | null = null;
  for (let g = 0; g <= ARMOR_FIT_WIDTH_STEPS; g++) {
    const sx = ((cs.x * Pf.widthGain) / cw) * (1 + ((Pf.maxGrow - 1) * g) / ARMOR_FIT_WIDTH_STEPS), tx = cc.x - sx * cmx;
    let ok = true;
    for (let i = 0; i < n && ok; i++) {
      const X = (ring[2 * i] - tx) / sx;
      zf[i] = chainZ(chains.front, X); zb[i] = chainZ(chains.back, X);
      ok = zf[i] > 1e-4 && zb[i] < -1e-4; // (NaN: outside the octagon's width)
    }
    if (!ok) continue;
    let lo = cc.z - 0.2, hi = cc.z + 0.2;
    for (let it = 0; it < 18; it++) { const mid = (lo + hi) / 2, [F, B] = need(mid); if (F > B) lo = mid; else hi = mid; }
    const tz = (lo + hi) / 2, sz = Math.max(...need(tz)) * Pf.depthGain;
    if (!best || sx * sz < best.sx * best.sz) best = {sx, sz, tz};
  }
  // (none fits within maxGrow: the widest, as deep as the octagon's front / back rays round the torso's box)
  const sx = best ? best.sx : ((cs.x * Pf.widthGain) / cw) * Pf.maxGrow, tx = cc.x - sx * cmx;
  const sz = best ? best.sz : ((cs.z * Pf.depthGain) / Math.max(1e-3, cav.z[1] - cav.z[0])) * Pf.maxGrow;
  const tz = best ? best.tz : cc.z - (sz * (cav.z[0] + cav.z[1])) / 2;
  const plate = new THREE.Matrix4().compose(new THREE.Vector3(tx, ty, tz), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
  const fit: ArmorFit = {head, torso, chest, cranium, plate, helmet};
  fits.set(key, fit);
  return fit;
}

/** Forget the cached fits / templates (tests; a piece model registered after the first armored zombie was built). */
export function resetArmorFits(): void {
  fits.clear();
  templates.clear();
}

/** A worn piece: a wrapper under `bone` whose fixed local matrix puts the template at `inRoot` (root frame) at the rest pose. */
function wear(a: ArmorActor, piece: ArmorPiece, boneName: string, inRoot: THREE.Matrix4): THREE.Object3D | null {
  const bone = a.bone(boneName);
  if (!bone) return null;
  a.root.updateMatrixWorld(true);
  inv.copy(a.root.matrixWorld).invert();
  const boneInRoot = new THREE.Matrix4().multiplyMatrices(inv, bone.matrixWorld);
  const wrap = new THREE.Group();
  wrap.name = `armor-${piece}`;
  wrap.matrixAutoUpdate = false;
  wrap.matrix.copy(boneInRoot.invert().multiply(inRoot));
  const obj = template(piece).obj.clone(true); // (shares the template's geometry and material)
  obj.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.userData.armorPiece = piece; m.castShadow = true; m.receiveShadow = true; } });
  wrap.add(obj);
  wrap.userData.armorPiece = piece;
  bone.add(wrap);
  return wrap;
}

/**
 * Put the armour on an armored actor built at its rest pose (Game.buildEnemyActor, right after the actor is made): full armour state, the
 * helmet on the Head bone, the plate carrier on the Chest bone. Idempotent (an actor wears one set). Null: no fit (an unusual rig) — the
 * armour state still applies, the pieces are not drawn.
 */
export function installArmor(a: ArmorActor): ArmorWear {
  if (a.armor) return a.armor;
  const fit = measureArmorFit(a);
  const plate = fit ? wear(a, 'plate', ARMOR_FIT.plate.bone, fit.plate) : null;
  const helmet = fit ? wear(a, 'helmet', ARMOR_FIT.helmet.bone, fit.helmet) : null;
  const w: ArmorWear = {state: newArmorState(), plate, helmet, source: {plate: template('plate').source, helmet: template('helmet').source}, counts: {deflected: 0, broken: 0, thrown: 0}};
  a.armor = w;
  return w;
}

/** Which pieces an armored actor still wears (a carried body's record). */
export function armorWorn(w: ArmorWear): {plate: boolean; helmet: boolean} {
  return {plate: w.state.plate, helmet: w.state.helmet};
}

/** A rebuilt body (corpse record): the pieces it had lost stay off (no throw). */
export function applyArmorWorn(w: ArmorWear, worn: {plate: boolean; helmet: boolean}): void {
  for (const p of ['plate', 'helmet'] as const) {
    if (worn[p]) continue;
    w.state[p] = false;
    w.state[p === 'plate' ? 'plateHp' : 'helmetHp'] = 0;
    const o = w[p];
    if (o) o.visible = false;
  }
}

/** What a break throws the piece through (physics/chunks.ts PhysChunks satisfies it). */
export interface ArmorChunkSink {
  spawnFlesh(geometry: THREE.BufferGeometry, material: THREE.Material, pos: THREE.Vector3, q: THREE.Quaternion, half: THREE.Vector3,
    s: {vel: THREE.Vector3; spin: THREE.Vector3; mat: 'metal'; density: number}): THREE.Mesh | null;
}

const IDENT = new THREE.Quaternion();

/**
 * The piece leaves the body: the worn one is hidden and a rigid copy of it (its posed world shape, baked) is thrown off along the shot
 * `dir` through the bounded chunk physics (`chunks`; none: it is only hidden). Returns the thrown mesh (null: nothing thrown).
 */
export function breakArmorPiece(w: ArmorWear, piece: ArmorPiece, dir: THREE.Vector3, chunks?: ArmorChunkSink | null, inherit?: THREE.Vector3): THREE.Mesh | null {
  const o = w[piece];
  if (!o || !o.visible) return null;
  o.updateWorldMatrix(true, true);
  let src: THREE.Mesh | null = null, n = -1;
  o.traverse(c => { const m = c as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material) && (m.geometry.attributes.position?.count ?? 0) > n) { src = m; n = m.geometry.attributes.position.count; } });
  o.visible = false;
  w.counts.broken++;
  const mesh = src as THREE.Mesh | null;
  if (!chunks || !mesh) return null;
  const geo = mesh.geometry.clone();
  geo.applyMatrix4(mesh.matrixWorld);
  geo.computeBoundingBox();
  const bb = geo.boundingBox!, c = bb.getCenter(new THREE.Vector3()), half = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  geo.translate(-c.x, -c.y, -c.z);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  half.set(Math.max(0.01, half.x), Math.max(0.01, half.y), Math.max(0.01, half.z));
  const T = ARMOR_FIT.throw, d = dir.lengthSq() > 1e-9 ? dir.clone().normalize() : new THREE.Vector3(0, 0, 1);
  // (presentation only: Math.random, never a gameplay stream)
  const vel = d.multiplyScalar(T.along).add(new THREE.Vector3((Math.random() - 0.5) * 0.8, T.up + Math.random() * 0.5, (Math.random() - 0.5) * 0.8));
  if (inherit) vel.add(inherit);
  const spin = new THREE.Vector3((Math.random() - 0.5) * 2 * T.spin, (Math.random() - 0.5) * T.spin, (Math.random() - 0.5) * 2 * T.spin);
  const out = chunks.spawnFlesh(geo, mesh.material as THREE.Material, c, IDENT, half, {vel, spin, mat: 'metal', density: T.density[piece]});
  if (out) { out.name = `armor-chunk-${piece}`; w.counts.thrown++; } else geo.dispose();
  return out;
}
