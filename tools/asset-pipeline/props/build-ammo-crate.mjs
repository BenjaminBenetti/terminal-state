// Task studio-surface-military-base-meshy-auth-recovery-20261128-235333-01 (lane CRATE; task studio-surface-military-base-20261128-204709-01):
// THE WHEELED AMMO CRATE's body — the runtime derivative of the ONE accepted Meshy T2.5 image-to-3D master AMMO_CRATE (reservation R003),
// conditioned on a Codex INITIAL design image (route Codex -> Meshy; the model keeps Meshy's own PBR maps, re-encoded only). It replaces
// the earlier authored pressed-steel crate (user: "re-work any hand made items"); it stands on the existing hand truck (world/fuelCartModel.ts
// buildTruckBody: the approved p7 hand truck, unchanged) as the train-equipment kind 'ammo-crate' (craft/equipment.ts).
//
// Reads (never modifies) the accepted raw master + its records kept OUTSIDE Git in
//   reference/tasks/surface-military-base-20261128-204709/gen/{ACCEPTED-RAW-MANIFEST.json, raw/AMMO_CRATE-R003-<task>.glb, out/AMMO_CRATE-a1.png}
// (the raw GLB and the Codex conditioning image are verified against the manifest's sha256 / bytes: a mismatch stops the cook) and writes
// deterministically:
//   game/public/assets/models/train-ammo-crate.glb      (the 'train-' family: shared, no level-only rule — it loads with the car's models
//                                                        in every station that parks the train and with the district cargo: world/playerTrain.ts
//                                                        PLAYER_TRAIN_MODEL_FILES, world/surface/cargo.ts cargoModelKeys)
//   game/public/assets/derivatives/train-ammo-crate.json (provenance; hash-only: no generation text / URLs / private paths)
//   game/src/assets/ammoCrate.generated.ts               (key / url / bytes / tris / dims + the measured constants the runtime reads)
//   game/public/assets/CREDITS.md                        (the marked train-ammo-crate section)
//   tools/release/public-inputs.json                     (ONLY this script's paths + CREDITS.md added / updated; others untouched)
//
// The derivative (every frame is checked on the mesh, never assumed):
//  - Meshy's native frame kept: +Y up, the design's FRONT (two draw latches under the lid, the stencil plate) faces +Z — the dolly's
//    front, away from the handle. UNIFORM scale to the runtime overall width CRATE_W (side handles included), grounded (min y = 0),
//    centred on its bounds in x / z, baked into the vertices. No geometry simplification (Smart Topology made it at its target).
//  - Two nodes sharing the model's ONE material: 'ammo-crate-body' (identity) and 'ammo-crate-lid' (its origin on the lid's hinge line,
//    its vertices relative to it). The raw mesh is made of separate closed / open shells (the open-topped body, the lid's band and cap,
//    corner guards, latches, catches, rivets, side handles); they are CLASSIFIED, never cut: a shell goes with the lid when its centre
//    lies above the lid seam (midway between the body's rim and the lid band's lower edge). The draw latches (lever + hook) stay on the
//    body; their keepers on the lid go up with it. The body is open-topped as generated (nothing removed or added: the runtime draws
//    the plain dark cavity liner from `cavity`, as the train Lockbox does).
//  - The HINGE: along X at the lid's top-back edge (y = the lid's top, z = its back) — opening it (rotation.x negative) swings every part
//    of the lid up and forward, nothing of it behind the hinge plane into the hand truck's uprights.
//  - On the hand truck: the cook measures it against the truck's cooked model exactly as build-train-equipment.mjs measures the device
//    modules: `mountZ` (the origin's z in the dolly frame) keeps every sample of the crate — shut and at every lid angle up to LID_OPEN —
//    MOUNT.clear in front of the truck's frontmost geometry in its own and the neighbouring 4 mm (x, y) cells; `seatY` = the crate's lowest
//    point over the nose plate (its body's floor: the two bottom runners straddle the plate) stands ON the plate (`mountY` = plateTop -
//    seatY); `radius` = the mounted crate's largest plan distance from the dolly origin (<= the dolly's 0.36 m footprint circle).
//
// Usage: node tools/asset-pipeline/props/build-ammo-crate.mjs [--dry-run]
//   (the private records' root: TS_REFERENCE_ROOT, else the first ancestor of the repo holding the task folder)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {flatten, clearNodeTransform, getBounds, textureCompress, prune, dedup} from '@gltf-transform/functions';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

const root = path.resolve(import.meta.dirname, '../../..');
const TASK = 'studio-surface-military-base-meshy-auth-recovery-20261128-235333-01';
const PARENT_TASK = 'studio-surface-military-base-20261128-204709-01';
const TASK_DIR = 'reference/tasks/surface-military-base-20261128-204709';
const SCRIPT = 'tools/asset-pipeline/props/build-ammo-crate.mjs';
const GRANT = 'c7a87fae-7aca-461b-bf0b-21e29b956df7';
const RESERVATION = 'R003';
const ASSET = 'AMMO_CRATE';
const REF_ROOT = (() => {
  if (process.env.TS_REFERENCE_ROOT) return path.resolve(process.env.TS_REFERENCE_ROOT);
  for (let d = root; ; d = path.dirname(d)) { if (fs.existsSync(path.join(d, TASK_DIR))) return d; if (path.dirname(d) === d) return root; }
})();
const TDIR = path.join(REF_ROOT, TASK_DIR);
const ID = 'train-ammo-crate';
const OUT_REL = `assets/models/${ID}.glb`;
const PROV_REL = `assets/derivatives/${ID}.json`;
const PUB = path.join(root, 'game/public');
const REG = path.join(root, 'game/src/assets/ammoCrate.generated.ts');
const ALLOW = path.join(root, 'tools/release/public-inputs.json');
const CREDITS = path.join(PUB, 'assets/CREDITS.md');
const CREDITS_BEGIN = '<!-- BEGIN train-ammo-crate-20261129 (build-ammo-crate.mjs) -->';
const CREDITS_END = '<!-- END train-ammo-crate-20261129 -->';
const DRY = process.argv.includes('--dry-run');
/** Texture policy (px, JPEG quality): the train equipment modules' (build-train-equipment.mjs) — a hard-surface prop seen at arm's length. */
const TEX = {base: 1024, normal: 1024, mr: 512, quality: 85, normalQuality: 90};

/**
 * The runtime overall width (m, side handles included): a steel ammunition crate one person wheels on a hand truck — the body ~0.51 m
 * across, ~0.36 m tall, ~0.36 m deep — the largest that keeps the mounted crate inside the dolly's 0.36 m footprint circle.
 */
const CRATE_W = 0.56;
/** The dolly frame (world/fuelCartModel.ts CART_LOOK; tests/train-equipment-asset.test.ts and tests/ammo-crate-look.test.ts pin these
 *  against the sources): the hand truck's model origin z, its nose plate's top and plan rect (truck frame), the footprint circle. */
const DOLLY = {truckUrl: 'assets/models/p7-hand-truck-t25.glb', truckZ: -0.071268, plateTop: 0.073, radius: 0.36, plate: {x0: -0.174, x1: 0.173, z0: -0.066, z1: 0.232}};
/** Clearance kept in front of the truck's geometry (m); the lid's opening stroke checked (deg, every LID_STEP). */
const MOUNT = {clear: 0.004};
const LID_OPEN = 78, LID_STEP = 6;
/** The cavity liner's inset inside the body's rim (m) and the floor's height over the body's bottom (m). */
const CAVITY = {inset: 0.006, floor: 0.02};

const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const fail = m => { throw new Error(`build-ammo-crate: ${m}`); };
const r4 = v => +v.toFixed(4), r3 = v => +v.toFixed(3);
const lo = (a, f) => { let m = Infinity; for (const q of a) { const v = f(q); if (v < m) m = v; } return m; };
const hi = (a, f) => { let m = -Infinity; for (const q of a) { const v = f(q); if (v > m) m = v; } return m; };
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

function triangleList(d, pick) {
  const out = [];
  for (const n of d.getRoot().listNodes()) {
    const mesh = n.getMesh();
    if (!mesh || (pick && !pick(n.getName()))) continue;
    const M = n.getWorldMatrix();
    for (const p of mesh.listPrimitives()) {
      const P = p.getAttribute('POSITION').getArray(), I = p.getIndices()?.getArray() ?? Uint32Array.from({length: P.length / 3}, (_, i) => i);
      const at = i => { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; return [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]]; };
      for (let t = 0; t < I.length; t += 3) out.push([at(I[t]), at(I[t + 1]), at(I[t + 2])]);
    }
  }
  return out;
}
function* samples(T, step) {
  for (const [a, b, c] of T) {
    const L = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2])), n = Math.max(1, Math.ceil(L / step));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v; yield [a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v]; }
  }
}
const boundsOf = T => {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const t of T) for (const q of t) for (let k = 0; k < 3; k++) { if (q[k] < min[k]) min[k] = q[k]; if (q[k] > max[k]) max[k] = q[k]; }
  return {min, max};
};

// ---------------------------------------------------------------------------------------------
// Records: the accepted raw manifest is the authority

const manifest = JSON.parse(fs.readFileSync(path.join(TDIR, 'gen/ACCEPTED-RAW-MANIFEST.json'), 'utf8'));
const rec = manifest.models?.[RESERVATION];
if (!rec || rec.asset !== ASSET || rec.accepted !== true) fail(`the manifest has no accepted ${ASSET} under ${RESERVATION}`);
if (!/^[a-f0-9]{64}$/.test(rec.rawSha256) || !/^[a-f0-9]{64}$/.test(rec.inputSha256)) fail('manifest hashes malformed');
const relOf = abs => { const i = abs.indexOf(TASK_DIR); if (i < 0) fail(`record path outside the task folder: ${abs}`); return abs.slice(i); };
const rawRel = relOf(rec.raw), inputRel = relOf(rec.input);
const rawBytes = fs.readFileSync(path.join(REF_ROOT, rawRel));
if (sha(rawBytes) !== rec.rawSha256 || rawBytes.length !== rec.rawBytes) fail(`raw master sha256 / bytes mismatch (${rawRel})`);
const inputBytes = fs.readFileSync(path.join(REF_ROOT, inputRel));
if (sha(inputBytes) !== rec.inputSha256) fail(`Codex conditioning image sha256 mismatch (${inputRel})`);
const inputMeta = await sharp(inputBytes).metadata();

// ---------------------------------------------------------------------------------------------
// The raw: one mesh, one primitive, one material

const doc = await io.readBinary(new Uint8Array(rawBytes));
const R = doc.getRoot();
const rawTex = R.listTextures().map(t => ({size: t.getSize(), mime: t.getMimeType(), bytes: t.getImage().byteLength}));
await doc.transform(flatten());
for (const n of R.listNodes()) if (n.getMesh()) clearNodeTransform(n);
if (R.listMeshes().length !== 1 || R.listMeshes()[0].listPrimitives().length !== 1 || R.listMaterials().length !== 1) fail('expected one mesh, one primitive, one material in the raw');
const prim0 = R.listMeshes()[0].listPrimitives()[0];
const mat = prim0.getMaterial();
const scene = R.getDefaultScene() ?? R.listScenes()[0];
const b0 = getBounds(scene);
const ext = [0, 1, 2].map(k => b0.max[k] - b0.min[k]);
const S = CRATE_W / ext[0];
const origin = [(b0.min[0] + b0.max[0]) / 2, b0.min[1], (b0.min[2] + b0.max[2]) / 2];
const P0 = prim0.getAttribute('POSITION').getArray(), N0 = prim0.getAttribute('NORMAL').getArray(), U0 = prim0.getAttribute('TEXCOORD_0').getArray();
const I0 = prim0.getIndices().getArray();
const nV = P0.length / 3, nT = I0.length / 3;
// baked positions (runtime metres, model frame)
const PB = new Float32Array(P0.length);
for (let i = 0; i < nV; i++) for (let k = 0; k < 3; k++) PB[i * 3 + k] = (P0[i * 3 + k] - origin[k]) * S;

// shells: triangles connected through shared (welded) positions
const weld = new Int32Array(nV), keyOf = new Map();
for (let i = 0; i < nV; i++) { const k = `${Math.round(P0[i * 3] * 1e5)},${Math.round(P0[i * 3 + 1] * 1e5)},${Math.round(P0[i * 3 + 2] * 1e5)}`; if (!keyOf.has(k)) keyOf.set(k, i); weld[i] = keyOf.get(k); }
const par = Int32Array.from({length: nV}, (_, i) => i);
const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
for (let t = 0; t < nT; t++) { const a = find(weld[I0[t * 3]]), b = find(weld[I0[t * 3 + 1]]), c = find(weld[I0[t * 3 + 2]]); par[a] = b; par[find(b)] = find(c); }
const shellMap = new Map();
for (let t = 0; t < nT; t++) {
  const r = find(weld[I0[t * 3]]);
  let s = shellMap.get(r);
  if (!s) shellMap.set(r, (s = {tris: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity]}));
  s.tris.push(t);
  for (let j = 0; j < 3; j++) { const v = I0[t * 3 + j]; for (let k = 0; k < 3; k++) { const q = PB[v * 3 + k]; if (q < s.min[k]) s.min[k] = q; if (q > s.max[k]) s.max[k] = q; } }
}
const shells = [...shellMap.values()];
const span = (s, k) => s.max[k] - s.min[k];
// the body: the tallest shell spanning (nearly) the whole crate in plan; the lid band: the lowest other full-plan shell above its middle
const full = shells.filter(s => span(s, 0) > 0.75 * CRATE_W && span(s, 2) > 0.75 * ext[2] * S);
const body = full.reduce((m, s) => (span(s, 1) > span(m, 1) ? s : m));
const band = full.filter(s => s !== body && s.min[1] > body.min[1] + 0.5 * span(body, 1)).sort((a, b) => a.min[1] - b.min[1])[0];
if (!band) fail('no lid shell above the body');
const seam = (body.max[1] + band.min[1]) / 2;
const isLid = s => s !== body && (s.min[1] + s.max[1]) / 2 > seam;
const lidShells = shells.filter(isLid), bodyShells = shells.filter(s => !isLid(s));
const lidMin = [0, 1, 2].map(k => lo(lidShells, s => s.min[k])), lidMax = [0, 1, 2].map(k => hi(lidShells, s => s.max[k]));
const hinge = {y: r4(lidMax[1]), z: r4(lidMin[2])};
// orientation checks: +Y up (the body's floor is its broad lowest face; the lid on top); the front = +Z as the manifest records Meshy's
// native frame ("the Codex front faces +Z") — the design carries its draw latches and stencil plate on BOTH long faces (a crate that opens
// from either side), so the check is that the +Z face carries them (and the back mirrors it), never a count that would pick a side
if (!(span(body, 1) > 0.6 * ext[1] * S && band.min[1] > body.max[1] - 0.02)) fail(`not +Y up? body ${JSON.stringify(body.min)}..${JSON.stringify(body.max)}`);
const frontTris = bodyShells.filter(s => s !== body && s.min[2] > body.max[2] - 0.03).reduce((n, s) => n + s.tris.length, 0);
const backTris = bodyShells.filter(s => s !== body && s.max[2] < body.min[2] + 0.03).reduce((n, s) => n + s.tris.length, 0);
if (!/front faces \+Z/.test(manifest.about ?? '')) fail('the manifest no longer records the native front as +Z');
if (!(frontTris > 400 && backTris > 400 && Math.abs(frontTris - backTris) < 0.1 * frontTris)) fail(`latches / plate expected on both long faces: front ${frontTris} / back ${backTris} triangles`);
// the cavity: the body's rim (its vertices within 2 mm of its top) in plan, inset; its floor over the body's bottom
const rimV = [];
for (const t of body.tris) for (let j = 0; j < 3; j++) { const v = I0[t * 3 + j]; if (PB[v * 3 + 1] >= body.max[1] - 0.002) rimV.push([PB[v * 3], PB[v * 3 + 2]]); }
const rim = {x0: lo(rimV, q => q[0]), x1: hi(rimV, q => q[0]), z0: lo(rimV, q => q[1]), z1: hi(rimV, q => q[1])};
const cavity = {x0: r4(rim.x0 + CAVITY.inset), x1: r4(rim.x1 - CAVITY.inset), y0: r4(body.min[1] + CAVITY.floor), y1: r4(body.max[1]), z0: r4(rim.z0 + CAVITY.inset), z1: r4(rim.z1 - CAVITY.inset)};

// ---------------------------------------------------------------------------------------------
// Rebuild as two nodes (the raw's own vertices, normals and UVs; the lid's relative to its hinge)

const buffer = R.listBuffers()[0];
function part(name, list, off) {
  const remap = new Map(), P = [], N = [], U = [], I = [];
  for (const s of list) for (const t of s.tris) for (let j = 0; j < 3; j++) {
    const v = I0[t * 3 + j];
    let i = remap.get(v);
    if (i === undefined) {
      i = P.length / 3; remap.set(v, i);
      P.push(PB[v * 3] - off[0], PB[v * 3 + 1] - off[1], PB[v * 3 + 2] - off[2]);
      N.push(N0[v * 3], N0[v * 3 + 1], N0[v * 3 + 2]);
      U.push(U0[v * 2], U0[v * 2 + 1]);
    }
    I.push(i);
  }
  const p = doc.createPrimitive().setMaterial(mat);
  p.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(P)).setBuffer(buffer));
  p.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(N)).setBuffer(buffer));
  p.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(U)).setBuffer(buffer));
  p.setIndices(doc.createAccessor().setType('SCALAR').setArray(P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I)).setBuffer(buffer));
  const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)).setTranslation([off[0], off[1], off[2]]);
  return node;
}
const bodyNode = part('ammo-crate-body', bodyShells, [0, 0, 0]);
const lidNode = part('ammo-crate-lid', lidShells, [0, hinge.y, hinge.z]);
for (const n of [...R.listNodes()]) if (n !== bodyNode && n !== lidNode) n.dispose();
for (const m of [...R.listMeshes()]) if (m !== bodyNode.getMesh() && m !== lidNode.getMesh()) m.dispose();
for (const s of R.listScenes()) for (const c of s.listChildren()) s.removeChild(c);
scene.addChild(bodyNode).addChild(lidNode);
mat.setName(ID);

await doc.transform(dedup(), prune(),
  textureCompress({encoder: sharp, targetFormat: 'jpeg', resize: [TEX.base, TEX.base], quality: TEX.quality, slots: /^baseColor/}),
  textureCompress({encoder: sharp, targetFormat: 'jpeg', resize: [TEX.mr, TEX.mr], quality: TEX.quality, slots: /^metallicRoughness/}),
  textureCompress({encoder: sharp, targetFormat: 'jpeg', resize: [TEX.normal, TEX.normal], quality: TEX.normalQuality, slots: /^normal/}));
R.getAsset().generator = `Terminal State ${SCRIPT} (glTF-Transform)`;
const glb = Buffer.from(await io.writeBinary(doc));
{ const json = glb.subarray(20, 20 + glb.readUInt32LE(12)).toString(); if (/https?:|Signature|X-Amz|token/i.test(json)) fail('URL / token-like string inside the glTF JSON'); }

// ---------------------------------------------------------------------------------------------
// Re-read and measure the written file (never the in-memory one)

const chk = await io.readBinary(new Uint8Array(glb));
const CR = chk.getRoot();
const mats = CR.listMaterials();
if (mats.length !== 1 || !mats[0].getBaseColorTexture() || !mats[0].getMetallicRoughnessTexture() || !mats[0].getNormalTexture()) fail('expected one material with base colour, metallic-roughness and normal maps');
const textures = CR.listTextures().map(t => {
  const slot = mats.flatMap(q => [['baseColor', q.getBaseColorTexture()], ['metallicRoughness', q.getMetallicRoughnessTexture()], ['normal', q.getNormalTexture()]]).find(([, tt]) => tt === t)?.[0] ?? 'unused';
  return {slot, size: t.getSize(), mime: t.getMimeType(), bytes: t.getImage().byteLength, sha256: sha(t.getImage())};
});
if (textures.length !== 3 || textures.some(t => t.slot === 'unused' || t.mime !== 'image/jpeg')) fail(`expected exactly the three JPEG maps, got ${JSON.stringify(textures.map(t => [t.slot, t.mime]))}`);
const names = CR.listNodes().map(n => n.getName()).sort();
if (names.join() !== 'ammo-crate-body,ammo-crate-lid') fail(`nodes ${names}`);
const TB = triangleList(chk, n => n === 'ammo-crate-body'), TL = triangleList(chk, n => n === 'ammo-crate-lid'), TA = [...TB, ...TL];
const outTris = TA.length;
if (outTris !== nT) fail(`triangles ${outTris} != raw ${nT} (nothing may be dropped or added)`);
const b = boundsOf(TA);
const dims = [0, 1, 2].map(k => r4(b.max[k] - b.min[k]));
if (Math.abs(b.min[1]) > 1e-4 || Math.abs(b.min[0] + b.max[0]) > 2e-3 || Math.abs(b.min[2] + b.max[2]) > 2e-3) fail(`not grounded / centred ${JSON.stringify(b)}`);
if (Math.abs(dims[0] - CRATE_W) > 1e-3) fail(`width ${dims[0]} != ${CRATE_W}`);
const lidNodeChk = CR.listNodes().find(n => n.getName() === 'ammo-crate-lid');
const ht = lidNodeChk.getTranslation();
if (Math.abs(ht[1] - hinge.y) > 1e-6 || Math.abs(ht[2] - hinge.z) > 1e-6) fail('lid node not on the hinge');
const lidB = boundsOf(TL);
if (lidB.max[1] > hinge.y + 1e-4 || lidB.min[2] < hinge.z - 1e-4) fail('lid geometry above / behind its hinge edge');

// ---------------------------------------------------------------------------------------------
// On the hand truck (the truck's cooked model, unchanged): mountZ, seat, radius, the lid's stroke

const truckBytes = fs.readFileSync(path.join(PUB, DOLLY.truckUrl));
const truckDoc = await io.readBinary(new Uint8Array(truckBytes));
const truckT = triangleList(truckDoc).map(t => t.map(q => [q[0], q[1], q[2] + DOLLY.truckZ]));
const CELL = 0.004, front = new Map();
let truckRadius = 0;
for (const q of samples(truckT, CELL / 2)) {
  truckRadius = Math.max(truckRadius, Math.hypot(q[0], q[2]));
  if (q[1] <= DOLLY.plateTop + 0.003) continue;
  const k = `${Math.floor(q[0] / CELL)},${Math.floor(q[1] / CELL)}`;
  if (!front.has(k) || q[2] > front.get(k)) front.set(k, q[2]);
}
// the seat: the lowest point of the crate over the nose plate's plan rect (dolly frame; mountZ depends on the seat only through y, so the
// plate rect is tested in x and over the crate's whole depth — the plate reaches under its back half)
const bodyPts = [...samples(TB, CELL / 2)], lidPts0 = [...samples(TL, CELL / 2)];
const plateX = [DOLLY.plate.x0, DOLLY.plate.x1];
const overPlate = bodyPts.filter(q => q[0] >= plateX[0] && q[0] <= plateX[1]);
const seatY = r4(lo(overPlate, q => q[1]));
const mountY = r4(DOLLY.plateTop - seatY);
const lidAt = deg => {
  const a = (-deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  // rotation.x = a about the hinge (three.js): y' = y c - z s, z' = y s + z c (hinge frame)
  return lidPts0.map(q => { const y = q[1] - hinge.y, z = q[2] - hinge.z; return [q[0], y * c - z * s + hinge.y, y * s + z * c + hinge.z]; });
};
const angles = [];
for (let d = 0; d < LID_OPEN; d += LID_STEP) angles.push(d);
angles.push(LID_OPEN);
let need = -Infinity, tight = null;
const test = (pts, label) => {
  for (const q of pts) {
    const ci = Math.floor(q[0] / CELL), cj = Math.floor((q[1] + mountY) / CELL);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const fz = front.get(`${ci + di},${cj + dj}`);
      if (fz !== undefined && fz - q[2] > need) { need = fz - q[2]; tight = {at: label, x: r3(q[0]), y: r3(q[1] + mountY), truckZ: r3(fz)}; }
    }
  }
};
test(bodyPts, 'body');
for (const d of angles) test(lidAt(d), `lid ${d} deg`);
const mountZ = Math.ceil((need + MOUNT.clear) * 1000 - 1e-6) / 1000;
let radius = 0;
for (const q of bodyPts) radius = Math.max(radius, Math.hypot(q[0], q[2] + mountZ));
for (const q of lidPts0) radius = Math.max(radius, Math.hypot(q[0], q[2] + mountZ));
if (radius > DOLLY.radius + 1e-9) fail(`the mounted crate leaves the dolly's footprint circle: radius ${radius.toFixed(4)}`);
let openReach = -Infinity, openBack = Infinity;
for (const q of lidAt(LID_OPEN)) { openReach = Math.max(openReach, q[1] + mountY); openBack = Math.min(openBack, q[2]); }
if (openBack < hinge.z - 1e-4) fail('the open lid swings behind its hinge plane');
const plateFront = DOLLY.plate.z1 + DOLLY.truckZ;
const measured = {
  size: {w: dims[0], h: dims[1], d: dims[2]},
  bounds: {x0: r4(b.min[0]), x1: r4(b.max[0]), y0: r4(b.min[1]), y1: r4(b.max[1]), z0: r4(b.min[2]), z1: r4(b.max[2])},
  body: {x0: r4(body.min[0]), x1: r4(body.max[0]), y0: r4(body.min[1]), y1: r4(body.max[1]), z0: r4(body.min[2]), z1: r4(body.max[2])},
  seam: r4(seam), hinge, lidOpenDeg: LID_OPEN, cavity, seatY, mountY, mountZ, radius: r3(radius),
};
const onTruck = {
  clearance: r4(mountZ - need), tightestAt: tight, truckRadius: r3(truckRadius), topAboveFloor: r3(mountY + dims[1]),
  openLidTopAboveFloor: r3(openReach), frontPastPlate: r3(Math.max(0, mountZ + b.max[2] - plateFront)),
  overhang: {x: r3(Math.max(0, b.max[0] - DOLLY.plate.x1)), note: 'the bottom runners straddle the nose plate; the body floor sits on it'},
};
const shellStats = {shells: shells.length, body: bodyShells.length, lid: lidShells.length, lidTris: TL.length, bodyTris: TB.length};
console.log(JSON.stringify({dims, tris: outTris, bytes: glb.length, scale: +S.toFixed(6), measured, onTruck, shells: shellStats, textures: textures.map(t => [t.slot, t.size, t.bytes])}, null, 1));
if (DRY) process.exit(0);

// ---------------------------------------------------------------------------------------------
// Write: model, provenance, generated module, CREDITS section, allowlist

fs.writeFileSync(path.join(PUB, OUT_REL), glb);
const prov = {
  schema: 'terminal-state-derivative-v1',
  id: ID,
  what: 'the wheeled ammo crate\'s body: an olive-drab steel ammunition crate (two front draw latches, side handles, corner guards, ribs) on the existing hand truck; train-equipment kind \'ammo-crate\'',
  task: TASK, parentTask: PARENT_TASK,
  approval: {grant: GRANT, reservation: RESERVATION, note: 'the user\'s Military Base Meshy grant; the lead made and accepted the one generation (this lane made no generation call)'},
  accepted: true,
  route: 'Codex native image_gen INITIAL design -> Meshy T2.5 image-to-3D (smart topology, 2K PBR), own PBR maps kept',
  conditioningImage: {sha256: rec.inputSha256, bytes: inputBytes.length, size: [inputMeta.width, inputMeta.height], file: `${inputRel} (raw original, outside Git)`},
  meshy: {task: rec.meshyTaskId, recipe: manifest.recipe, polycount: rec.polycount},
  source: {file: `${rawRel} (raw original, outside Git)`, sha256: rec.rawSha256, bytes: rec.rawBytes, triangles: nT, extent: ext.map(r4), textures: rawTex},
  output: {file: `game/public/${OUT_REL}`, url: OUT_REL, sha256: sha(glb), bytes: glb.length, triangles: outTris, dims},
  scale: +S.toFixed(6),
  orientation: 'Meshy native frame kept (no rotation): +Y up, the front (two draw latches, the stencil plate) = +Z',
  transform: `uniform scale to the runtime overall width ${CRATE_W} m (side handles included), grounded (min y = 0), centred on x / z, baked into the vertices; no geometry simplification`,
  split: 'the raw shells classified (never cut; no triangle added or removed): a shell whose centre lies above the lid seam (midway between the body rim and the lid band\'s lower edge) is the lid\'s; the open-topped body as generated',
  shells: shellStats,
  convention: 'metres at runtime size, +Y up, origin at the bottom centre of the bounds; +Z = the front. Nodes: ammo-crate-body (identity), ammo-crate-lid (origin on the hinge line along X at the lid\'s top-back edge; rotation.x negative opens it). On the hand truck the origin sits at (0, mountY, mountZ) in the dolly frame',
  measured, onTruck,
  measureMethod: {
    mountZ: `the truck's cooked model (${DOLLY.truckUrl}, at z ${DOLLY.truckZ} in the dolly frame) sampled every 2 mm above its nose plate (top ${DOLLY.plateTop} m): frontmost z per 4 mm (x, y) cell; every sample of the crate — shut and the lid at every ${LID_STEP} deg up to ${LID_OPEN} deg — stays ${MOUNT.clear * 1000} mm in front of it in its own and the neighbouring cells; rounded up to a millimetre`,
    seatY: `the lowest crate sample over the nose plate's width (x ${DOLLY.plate.x0} .. ${DOLLY.plate.x1}): the body's floor stands on the plate (mountY = plate top - seatY); the bottom runners hang beside it`,
    radius: `largest plan distance from the dolly origin of the mounted crate's samples (limit ${DOLLY.radius} m)`,
    cavity: `the body rim's plan extent inset ${CAVITY.inset * 1000} mm; floor ${CAVITY.floor * 1000} mm over the body's bottom; top = the rim (the runtime's plain dark liner)`,
  },
  texturePolicy: `Meshy maps kept channel for channel (base colour, packed metallic-roughness, normal), Lanczos downsize + JPEG: base ${TEX.base} px q${TEX.quality}, metallic-roughness ${TEX.mr} px q${TEX.quality}, normal ${TEX.normal} px q${TEX.normalQuality}; no reprojection / retexture / repaint`,
  textures,
  handTruck: {url: DOLLY.truckUrl, sha256: sha(truckBytes), bytes: truckBytes.length, dollyFrame: {truckZ: DOLLY.truckZ, plateTop: DOLLY.plateTop, footprintRadius: DOLLY.radius}, note: 'the existing approved hand truck the crate stands on (not changed by this cook)'},
  licence: 'AI-generated for this project under the existing provider accounts; prototype licensing status as the other Meshy assets — no blanket licence or commercial clearance implied (assets/CREDITS.md)',
  rebuild: `node ${SCRIPT}`,
};
const provBuf = Buffer.from(JSON.stringify(prov, null, 1) + '\n');
{ const hit = provBuf.toString().match(/.{0,60}(https?:|Signature=|X-Amz|Key-Pair-Id|token=|\/workspaces\/|\/home\/|prompt).{0,20}/i); if (hit) fail(`URL / token / local path / generation text in public provenance: ...${hit[0]}...`); }
fs.writeFileSync(path.join(PUB, PROV_REL), provBuf);

const lit = o => JSON.stringify(o).replace(/"([A-Za-z_][A-Za-z0-9_]*)":/g, '$1: ').replace(/,/g, ', ').replace(/"/g, '\'');
const tex = Object.fromEntries(textures.map(t => [t.slot, t.size]));
const M = measured;
const reg = `// GENERATED by ${SCRIPT} — do not edit (task ${TASK}, lane CRATE).
// The wheeled ammo crate's body (train-equipment kind 'ammo-crate'): the Meshy T2.5 image-to-3D derivative of one Codex design image, its
// own PBR maps kept (provenance ${PROV_REL}). world/ammoCrateLook.ts and world/trainEquipmentModel.ts read this.
// Model frame (metres at runtime size, +Y up, grounded: min y = 0, centred on its bounds in x / z; +Z = the front: the two draw latches):
// nodes 'ammo-crate-body' (identity) and 'ammo-crate-lid' (its origin on the hinge line along X at the lid's top-back edge, its vertices
// relative to it; rotation.x NEGATIVE opens it up and forward). One material shared by both.
export const AMMO_CRATE_MODEL = {key: '${ID}', url: '${OUT_REL}', bytes: ${glb.length}, tris: ${outTris}, dims: [${dims.join(', ')}] as const, textures: {baseColor: [${tex.baseColor.join(', ')}] as const, metallicRoughness: [${tex.metallicRoughness.join(', ')}] as const, normal: [${tex.normal.join(', ')}] as const}} as const;

/**
 * The crate as measured by the cook (model frame unless noted): overall \`size\` (w along X incl. the side handles, h, d along Z incl. the
 * latches) and \`bounds\`; the open-topped \`body\` shell; the lid \`seam\` (y) and its \`hinge\` (y, z of the lid node's origin); the lid's
 * checked stroke (\`lidOpenDeg\`); the \`cavity\` box the runtime's dark liner lines; on the hand truck (dolly frame: world/fuelCartModel.ts
 * CART_LOOK): \`seatY\` = the lowest point over the nose plate (the body's floor), the origin at (0, \`mountY\`, \`mountZ\`) — every sample
 * ${MOUNT.clear * 1000} mm in front of the truck's cooked geometry, shut and through the lid's stroke — and \`radius\` = the mounted crate's
 * largest plan distance from the dolly origin (inside the dolly's ${DOLLY.radius} m footprint circle).
 */
export const AMMO_CRATE_MEASURED = {
  size: ${lit(M.size)},
  bounds: ${lit(M.bounds)},
  body: ${lit(M.body)},
  seam: ${M.seam}, hinge: ${lit(M.hinge)}, lidOpenDeg: ${M.lidOpenDeg},
  cavity: ${lit(M.cavity)},
  seatY: ${M.seatY}, mountY: ${M.mountY}, mountZ: ${M.mountZ}, radius: ${M.radius},
} as const;
`;
fs.writeFileSync(REG, reg);

const credSrc = fs.readFileSync(CREDITS, 'utf8');
const credSection = [CREDITS_BEGIN, '## The wheeled ammo crate (Military Base)', '',
  `Generated for this project from one Codex INITIAL design image (the owned Codex CLI's built-in image_gen tool) turned into a model with Meshy T2.5 image-to-3D (smart topology, 2K PBR) through the Meshy MCP under the user's Military Base Meshy grant (reservation ${RESERVATION}, Meshy task ${rec.meshyTaskId}); task ${PARENT_TASK}. The model keeps Meshy's own PBR maps (re-encoded only); runtime derivative by \`${SCRIPT}\` (uniform scale, grounded, the lid's own shells on a hinge node; provenance: \`${PROV_REL}\`). It stands on the existing hand truck. AI-generated asset: prototype licensing status as the other Meshy assets — an unapproved prototype, no licence or commercial clearance implied. The raw master, the design image and the job records are kept outside Git.`, '',
  `- \`${OUT_REL}\` — the wheeled ammo crate's body: an olive-drab steel ammunition crate with two front draw latches, side handles and corner guards (Meshy task ${rec.meshyTaskId})`,
  CREDITS_END].join('\n');
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const credRe = new RegExp(`${esc(CREDITS_BEGIN)}[\\s\\S]*?${esc(CREDITS_END)}`);
fs.writeFileSync(CREDITS, credRe.test(credSrc) ? credSrc.replace(credRe, credSection) : `${credSrc.replace(/\n*$/, '\n')}\n${credSection}\n`);

const allow = JSON.parse(fs.readFileSync(ALLOW, 'utf8'));
const mine = new Set([OUT_REL, PROV_REL, 'assets/CREDITS.md']);
const add = [...mine].map(p => { const buf = fs.readFileSync(path.join(PUB, p)); return {path: p, bytes: buf.length, sha256: sha(buf)}; });
allow.files = [...allow.files.filter(f => !mine.has(f.path)), ...add].sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
fs.writeFileSync(ALLOW, JSON.stringify(allow, null, 2) + '\n');
console.log('wrote', OUT_REL, PROV_REL, path.relative(root, REG), 'CREDITS.md public-inputs.json');
