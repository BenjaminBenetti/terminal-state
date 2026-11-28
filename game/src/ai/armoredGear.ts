// Task studio-surface-military-base-20261128-204709-01 (lane ARMOR): an ARMORED soldier zombie's visible armour — a HELMET on its Head bone
// and a PLATE CARRIER on its Chest bone of the standard 18-joint zombie rig — and the piece flying off when the rule breaks it
// (ai/armoredZombie.ts resolveArmorHit; feedback: combat/armorHit.ts).
//
// THE PIECES are rigid meshes parented to the bones, so they follow every clip, the ragdoll (it drives the same bones) and a carried
// body's pose; they are never skinned. Models: the EXISTING approved gear derivatives (gear/models.ts gearItemModel: 'armor_vest' =
// office-gear-armor-vest.glb, 'helmet' = office-gear-helmet.glb; Meshy T2.5, their own maps kept), loaded at boot with the gear icons
// (ui/itemIcons.ts preloadGearModels: every level has them resident, so no level asset family changes). Without a loaded file (Node, a
// failed load) a clearly labelled PROCEDURAL STAND-IN of primitives is worn instead (wornStandin: vertex colours, no texture).
// The geometry and material are SHARED with the gear item's template (never disposed with an actor; one program for every armored zombie;
// a thrown-off piece reuses the same material, so it needs no new pipeline).
//
// THE FIT is measured per assembled look from the actor's own skinned meshes at its rest pose (the rig's bind-pose local rotations are
// identity: bone frames are aligned with the model frame): the body's Head-weighted vertices give the cranium box, the Chest- and
// Spine-weighted vertices of the body AND its worn garments the torso box (the carrier sits outside the jacket). The helmet is scaled
// uniformly to the cranium's width and seated on its crown (its brim never below the brow); the carrier takes its height from the torso
// box and its width / depth from the torso's chest band (a small margin outside it; a hood bunched at the shoulders does not count).
// Cached by look (actor root name); deterministic, no RNG.
//
// A BREAK hides the worn piece and throws a rigid copy of it off the body through the bounded chunk physics (physics/chunks.ts spawnFlesh:
// MAX_FLESH_CHUNKS, sleeping, retired, faded out at the end of its life) — never an unbounded body.

import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {gearItemModel, gearModelSource} from '../gear/models';
import {newArmorState, type ArmorPiece, type ArmorState} from './armoredZombie';
import {ARMOR_DRAB, gradeRgba} from './armorGrade';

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
  /** The torso's chest band (ARMOR_FIT.plate.band): the carrier's width / depth / centre. */
  chest: THREE.Box3;
  /** The plate carrier / helmet transforms in the root frame. */
  plate: THREE.Matrix4;
  helmet: THREE.Matrix4;
}

/** Fit constants (model metres / factors). Measured against the CPU renders (qa-artifacts/surface-military-base/). */
export const ARMOR_FIT = {
  /** widthGain x the cranium's width; the crown crownLift over the head's top, the brim never lower than brimBelowTop x the head's height
   *  under its top (the brow); `back`: z offset. */
  helmet: {bone: 'Head', widthGain: 1.18, crownLift: 0.022, brimBelowTop: 0.45, back: -0.008},
  /** width / depth gains over the chest band (`band`: the torso's height share left out below / above); the top topBelowChest under the
   *  torso's top; heightOfTorso x the torso's height tall. */
  plate: {bone: 'Chest', widthGain: 1.08, depthGain: 1.22, band: [0.25, 0.3], topBelowChest: 0.035, heightOfTorso: 0.66},
  /** A thrown-off piece: the throw along the shot (m/s), the lift, the spin (rad/s), the density (kg / m^3 of its box x 0.5). */
  throw: {along: 2.2, up: 1.7, spin: 7, density: {plate: 240, helmet: 220}},
} as const;

const GEAR_ID: Record<ArmorPiece, string> = {plate: 'armor_vest', helmet: 'helmet'};

// ---------------------------------------------------------------------------------------------------------------------------
// Templates: the approved gear derivative when loaded, else the worn stand-in (cached per source)

interface Template { obj: THREE.Object3D; source: string; size: THREE.Vector3 }
const templates = new Map<string, Template>();

function template(piece: ArmorPiece): Template {
  const id = GEAR_ID[piece], src = gearModelSource(id), stand = src.startsWith('procedural');
  const key = `${piece}|${stand ? 'standin' : src}`;
  let t = templates.get(key);
  if (t) return t;
  const obj = stand ? wornStandin(piece) : gearItemModel(id);
  const drab = stand ? 0 : drabMaterials(obj, piece);
  obj.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
  t = {obj, source: stand ? `procedural worn stand-in (ai/armoredGear.ts: the ${id} derivative is not loaded)`
    : `${src}${drab ? ` + ${ARMOR_DRAB.id} v${ARMOR_DRAB.version} grade (ai/armorGrade.ts)` : ' (ungraded: its map could not be read)'}`, size};
  templates.set(key, t);
  return t;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The drab (ai/armorGrade.ts): the worn template's materials are CLONES whose base colour map is the graded copy of the gear item's own
// map (the gear item keeps its look). Same material type and maps otherwise: the clone shares the gear item's program.

const drabbed = new Map<string, THREE.Material>();

/** Swap the template's materials for their drab clones; how many were graded. */
function drabMaterials(obj: THREE.Object3D, piece: ArmorPiece): number {
  let n = 0;
  obj.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const d = drabMaterial(m.material, piece);
    if (d !== m.material) { m.material = d; n++; }
  });
  return n;
}

function drabMaterial(mat: THREE.Material, piece: ArmorPiece): THREE.Material {
  const key = `${piece}|${mat.uuid}`;
  const hit = drabbed.get(key);
  if (hit) return hit;
  const std = mat as THREE.MeshStandardMaterial, map = std.map;
  const px = map ? readPixels(map.image) : null;
  let out: THREE.Material = mat;
  if (map && px) {
    const graded = gradeRgba(px.data, ARMOR_DRAB[piece]);
    const tex = new THREE.Texture().copy(map); // (sampling settings, colour space, flipY, channel; then its OWN source below)
    tex.source = new THREE.Source(toImage(graded, px.width, px.height));
    tex.name = `${map.name || std.name}-drab`;
    tex.needsUpdate = true;
    const c = std.clone();
    c.name = `${std.name}-drab`;
    c.map = tex;
    out = c;
  }
  drabbed.set(key, out);
  return out;
}

interface Pixels { width: number; height: number; data: ArrayLike<number> }

/** A map image's RGBA8 texels: a data image ({width, height, data}: Node / tests) as is; a browser image / bitmap / canvas through a 2D
 *  canvas. Null when neither is possible (the piece stays ungraded). */
function readPixels(img: unknown): Pixels | null {
  const im = img as {width?: number; height?: number; data?: ArrayLike<number>} | null;
  const w = im?.width ?? 0, h = im?.height ?? 0;
  if (!im || w <= 0 || h <= 0) return null;
  if (im.data && im.data.length === w * h * 4) return {width: w, height: h, data: im.data};
  const ctx = canvas2d(w, h);
  if (!ctx) return null;
  try {
    ctx.drawImage(im as CanvasImageSource, 0, 0, w, h);
    return {width: w, height: h, data: ctx.getImageData(0, 0, w, h).data};
  } catch { return null; }
}

/** A 2D context (an OffscreenCanvas one where there is one: same calls used here). */
type Ctx2d = CanvasRenderingContext2D;
function canvas2d(w: number, h: number): Ctx2d | null {
  try {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h).getContext('2d', {willReadFrequently: true}) as unknown as Ctx2d | null;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c.getContext('2d', {willReadFrequently: true});
    }
  } catch { /* no 2D canvas here */ }
  return null;
}

/** The graded texels as a texture image: a canvas in a browser, a data image elsewhere. */
function toImage(data: Uint8ClampedArray<ArrayBuffer>, w: number, h: number): unknown {
  const ctx = canvas2d(w, h);
  if (ctx && typeof ImageData !== 'undefined') {
    ctx.putImageData(new ImageData(data, w, h), 0, 0);
    return ctx.canvas;
  }
  return {width: w, height: h, data};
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

/**
 * The procedural worn stand-ins (frame: origin bottom-centre, front +Z, metres — the gear templates' frame): an olive combat helmet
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

/** Bounds (root frame) of the vertices whose dominant skin bone is in `bones`, over `meshes` (only those inside `yBand`, when given). */
function weightedBox(meshes: readonly THREE.SkinnedMesh[], bones: ReadonlySet<string>, yBand?: readonly [number, number]): THREE.Box3 {
  const box = new THREE.Box3();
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
      box.expandByPoint(vtx);
    }
  }
  return box;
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
  // the helmet: uniform, as wide as the cranium plus its shell; its crown just above the head's top — unless that would pull its brim
  // under the brow (a tall shell on a short head): then the brim sits at the brow and the crown rides higher
  const ht = template('helmet').size, hs = head.getSize(new THREE.Vector3()), hc = head.getCenter(new THREE.Vector3());
  const k = (hs.x * H.widthGain) / Math.max(1e-3, ht.x);
  const brim = Math.max(head.max.y + H.crownLift - ht.y * k, head.max.y - H.brimBelowTop * hs.y);
  const helmet = new THREE.Matrix4().compose(new THREE.Vector3(hc.x, brim, hc.z + H.back), new THREE.Quaternion(), new THREE.Vector3(k, k, k));
  // the plate carrier: its height from the whole torso (its top a little under the shoulders, covering the upper torso); its width,
  // depth and centre from the CHEST band only (a hood or collar bunched at the shoulders never makes it deeper)
  const ts = torso.getSize(new THREE.Vector3());
  const band = [torso.min.y + Pf.band[0] * ts.y, torso.max.y - Pf.band[1] * ts.y] as const;
  const chestBox = weightedBox(torsoMeshes, TORSO, band);
  const chest = chestBox.isEmpty() ? torso.clone() : chestBox;
  const pt = template('plate').size, cs = chest.getSize(new THREE.Vector3()), cc = chest.getCenter(new THREE.Vector3());
  const top = torso.max.y - Pf.topBelowChest, h = ts.y * Pf.heightOfTorso;
  const plate = new THREE.Matrix4().compose(new THREE.Vector3(cc.x, top - h, cc.z), new THREE.Quaternion(),
    new THREE.Vector3((cs.x * Pf.widthGain) / Math.max(1e-3, pt.x), h / Math.max(1e-3, pt.y), (cs.z * Pf.depthGain) / Math.max(1e-3, pt.z)));
  const fit: ArmorFit = {head, torso, chest, plate, helmet};
  fits.set(key, fit);
  return fit;
}

/** Forget the cached fits / templates (tests; a gear model that loaded after the first armored zombie was built). */
export function resetArmorFits(): void {
  fits.clear();
  templates.clear();
  drabbed.clear();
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
