// Task studio-station-city-meshy-auth-recovery-20261128-235333-01: the runtime derivatives of the GRAND TERMINAL's hero props — the
// Meshy T2.5 models that replace the code-drawn box parts of gen/terminal/kinds.ts (the user: "re-work any hand made items"). Route:
// Codex native image_gen INITIAL conditioning image (one per piece, this level's own) -> Meshy T2.5 image-to-3D (smart topology, 2K
// PBR); the model KEEPS Meshy's own PBR maps (base colour, metallic-roughness, normal), re-encoded / downsized only — never a Codex
// re-texture, projection or hand-painted replacement. The dynamic overlays (clock hands, LED rows, chalk notes, water, the crest) stay
// code and are placed on the anchors this script MEASURES on the shipped mesh.
//
// Reads (never modifies) the task's private records OUTSIDE Git (reference/tasks/station-city-level-20261128-205735/):
//   finance/ledger.jsonl            the grant's single append-only ledger: reserve (input sha256, params) / posted (task id) / settle
//                                   (billed) / raw (file sha256) / accept / reject rows, written by gen/broker.py before / after each POST
//   gen/codex/codex.jsonl           the Codex conditioning images' intent / result rows (session, prompt sha256, output sha256)
//   assets-raw/meshy/<asset>-<res>-<taskId>.glb   the immutable raw originals (read-only; sha256 / bytes checked against the raw row)
// and writes deterministically:
//   game/public/assets/models/terminal-<id>.glb              plain glTF binary (no Draco / meshopt / KTX2); one material; one mesh per part
//   game/public/assets/derivatives/terminal-props-20261129.json   provenance of the kit (unreferenced by the game: not shipped)
//   game/src/assets/terminalProps.generated.ts               TERMINAL_PROP_MODELS (dims, tris, bytes, measured anchors)
//   game/public/assets/CREDITS.md                            the marked terminal-props-20261129 section
//   tools/release/public-inputs.json                         ONLY this script's paths (+ CREDITS.md)
//
// Per piece: exact-attribute weld (+ degenerate triangles dropped; lossless); meshoptimizer seam-preserving simplification ONLY over the
// piece's budget; a FIT inside the kind's authored collider box (gen/terminal/kinds.ts TERMINAL_KIND_SIZE: the floor plan and the
// puzzle fits are the level's, the model goes into them) — uniform by one axis, or per axis where a lead decision says so (the rock, the
// bed), plus an optional depth squash; grounded (min y = 0) and centred on x / z, baked into the vertices (identity nodes). Maps by tier
// [base, metallicRoughness, normal] px: hero 2048 / 1024 / 1024, fixture 1024 / 512 / 512, small 512 / 512 / 512. Anchors (prop frame,
// metres, front +Z) come from orthographic depth / albedo maps of the shipped mesh (1 cm), never from hand-placed numbers.
//
// A piece is built when its ledger reservation has an `accept` row and no later `reject`.
//
//   node tools/asset-pipeline/props/build-terminal-props.mjs [--reference <dir>] [--check] [--dry-run <dir>]
//   (--reference = the dir holding tasks/station-city-level-20261128-205735; default: the first reference/ found from the repo upwards;
//    --check: fail when the public files differ from a fresh build; --dry-run: GLBs + anchor maps into <dir> only)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {getBounds, prune, dedup} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';

const root = path.resolve(import.meta.dirname, '../../..');
const arg = n => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
const TASK = 'studio-station-city-meshy-auth-recovery-20261128-235333-01';
const LEVEL_TASK = 'studio-station-city-level-20261128-205735-01';
const TASK_REL = 'tasks/station-city-level-20261128-205735';
const findRef = () => { for (let d = root; ; d = path.dirname(d)) { if (fs.existsSync(path.join(d, 'reference', TASK_REL))) return path.join(d, 'reference'); if (d === path.dirname(d)) return path.join(root, 'reference'); } };
const REF = path.resolve(arg('--reference') ?? findRef());
const TDIR = path.join(REF, TASK_REL);
const DRY = arg('--dry-run'), CHECK = process.argv.includes('--check');
const PUB = path.join(root, 'game/public');
const REG_REL = 'game/src/assets/terminalProps.generated.ts';
const PROV_REL = 'assets/derivatives/terminal-props-20261129.json';
const CREDITS_REL = 'assets/CREDITS.md';
const CREDITS_BEGIN = '<!-- BEGIN terminal-props-20261129 (build-terminal-props.mjs) -->';
const CREDITS_END = '<!-- END terminal-props-20261129 -->';
const ALLOW = path.join(root, 'tools/release/public-inputs.json');
const SELF = 'tools/asset-pipeline/props/build-terminal-props.mjs';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const r3 = v => Math.round(v * 1000) / 1000, r4 = v => +v.toFixed(4), r6 = v => +v.toFixed(6);
const fail = m => { throw new Error(`build-terminal-props: ${m}`); };
const sharp = (await import('sharp')).default;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

/** Map sizes [base colour, metallicRoughness, normal] px by tier. */
const TEX = {hero: [2048, 1024, 1024], fixture: [1024, 512, 512], small: [512, 512, 512]};
const JPEG = {baseColor: {quality: 86, chromaSubsampling: '4:2:0'}, metallicRoughness: {quality: 88, chromaSubsampling: '4:4:4'}, normal: {quality: 90, chromaSubsampling: '4:4:4'}};
const SIMPLIFY = {normalWeight: 0.5, uvWeight: 1, targetError: 1, tool: 'meshoptimizer simplifyWithAttributes (normals x0.5 + UV x1 attribute weights; UV seams preserved; source UVs / normals kept)'};
const MAX_KEEP_ERROR = 0.05;
const LEAD = 'lead decision (auth-recovery lead, recorded in the ledger accept row)';

/**
 * The pieces: the broker's asset id, the kind (and variants) it draws, the authored collider box it fits into ([w, h, d] =
 * TERMINAL_KIND_SIZE, checked by tests/terminal-models.test.ts), the fit, budget, tier, what it shows and the anchors to measure.
 * fit: {mode: 'h' | 'w' | 'd'} uniform by that axis; {mode: 'inside'} uniform k = min(w / x, d / z, h / y); {mode: 'axes', y: 'z'}
 * per-axis x -> w, z -> d and y by z's scale (lead decision: a box-like bed / a rock read the same stretched).
 */
const ROWS = [
  {id: 'clock-pewter', asset: 'terminalClockPewter', kind: 'tmMeetingClock', variants: [1], box: [1.6, 5.4, 1.6], fit: {mode: 'h'}, tris: 20000, tier: 'hero',
    role: 'the pewter "west" Meeting Clock: lattice obelisk, four-faced square clock box (handless: the stopped hands are code)', measure: ['dials4'],
    front: 'front +Z = a clock face (faces on all four sides)'},
  {id: 'water-clock', asset: 'terminalWaterClock', kind: 'tmWaterClock', variants: null, box: [3.2, 4.6, 1.2], fit: {mode: 'h'}, squash: {z: 1.2, why: `${LEAD}: fitted by its 4.6 m height the basin stood 1.45 m deep; squashed to the authored 1.2 m depth so the clock keeps its spot against the court wall`},
    tris: 20000, tier: 'hero', role: 'the Hill Court water clock: carved granite clock wall, bronze dial disc, three vessel niches with spouts, long basin (water, vessels, hands and crest are code)',
    measure: ['waterClock'], front: 'front +Z = the dial and the niches (the wall is at -Z)'},
  {id: 'bell-frame', asset: 'terminalBellFrame', kind: 'tmBellFrame', variants: null, box: [4.3, 4.2, 1.3], fit: {mode: 'h'}, tris: 21000, tier: 'hero',
    role: 'the Bell Court bell frame: timber gantry with iron straps, five graded bronze bells, a pull lever on the right post', measure: ['bellFrame'], split: 'bellFrame',
    front: 'front +Z = the lever side (the lever on the +X post)'},
  {id: 'stone-lantern', asset: 'terminalStoneLanternTall', kind: 'tmStoneLantern', variants: null, box: [0.8, 1.85, 0.8], fit: {mode: 'h'}, tris: 9000, tier: 'fixture',
    role: 'tall granite pedestal lantern (lattice light box, curled roof)', front: 'front +Z = the concept view (square, the same all round)'},
  {id: 'garden-rock', asset: 'terminalGardenRock', kind: 'tmGardenRock', variants: null, box: [1.4, 0.8, 1.0], fit: {mode: 'axes', y: 'h', why: `${LEAD}: a rock reads the same stretched; per-axis into the authored 1.4 x 0.8 x 1.0 m rock box so the collider is the rock`},
    tris: 9000, tier: 'fixture', role: 'weathered upright feature stone with moss at its foot (the variants are turns of it)', front: 'front +Z = the concept view'},
  {id: 'stone-basin', asset: 'terminalStoneBasin', kind: 'tmTsukubai', variants: null, box: [0.9, 0.62, 0.9], fit: {mode: 'inside'}, tris: 9000, tier: 'fixture',
    role: 'rough round stone water basin with a bamboo spout and river stones', front: 'front +Z = the concept view (the spout at the back)'},
  {id: 'bamboo-screen', asset: 'terminalBambooScreen', kind: 'tmBambooScreen', variants: null, box: [2.0, 1.8, 0.14], fit: {mode: 'w'}, tris: 8000, tier: 'fixture',
    role: 'lashed split-bamboo fence panel on two timber posts', front: 'front +Z = the concept view'},
  {id: 'raised-bed', asset: 'terminalRaisedBed', kind: 'tmRaisedBed', variants: null, box: [2.4, 0.55, 1.0], fit: {mode: 'axes', y: 'z', why: `${LEAD}: the bed's planks run along x; per-axis into the authored 2.4 x 1.0 m footprint, the height by the depth's scale`},
    tris: 6000, tier: 'fixture', role: 'timber raised farm bed of soil with leafy vegetables', front: 'front +Z = a long side'},
  {id: 'trellis', asset: 'terminalTrellis', kind: 'tmTrellis', variants: null, box: [2.0, 2.2, 0.3], fit: {mode: 'h'}, tris: 9000, tier: 'fixture',
    role: 'timber grape trellis on a planter footing, grown through with a vine', front: 'front +Z = the concept view'},
  {id: 'wind-turbine', asset: 'terminalWindTurbine', kind: 'tmWindTurbine', variants: null, box: [1.7, 5.6, 1.0], over: 'x: the rotor (1.6 m) spans past the 1.0 m mast footprint over head height, as the code version (1.7 m)', fit: {mode: 'h'}, tris: 8000, tier: 'fixture',
    role: 'small three-blade wind turbine on a tapered steel mast and concrete footing (the rotor is over head height)', front: 'front +Z = the rotor face'},
  {id: 'roof-shrine', asset: 'terminalRoofShrine', kind: 'tmRoofShrine', variants: null, box: [2.4, 2.45, 2.4], fit: {mode: 'inside'}, tris: 15000, tier: 'hero',
    role: 'small roof shrine: vermilion gate before a timber shrine house with a shingle roof on a paved stone base', front: 'front +Z = the gate'},
  {id: 'departure-board', asset: 'terminalDepartureBoard', kind: 'tmDepartureBoard', variants: null, box: [2.6, 2.2, 0.3], fit: {mode: 'w'}, tris: 6000, tier: 'fixture',
    role: 'freestanding steel departure-board cabinet on two legs (the LED rows are code)', measure: ['display'], front: 'front +Z = the screen (the LED rows are drawn on both faces)'},
  {id: 'message-board', asset: 'terminalMessageBoard', kind: 'tmMessageBoard', variants: null, box: [2.2, 2.05, 1.35], fit: {mode: 'w'}, tris: 8000, tier: 'fixture',
    role: 'roofed timber message board on two posts (the chalk notes are code)', measure: ['board'], front: 'front +Z = the board'},
  {id: 'paper-lantern', asset: 'terminalPaperLantern', kind: 'tmPaperLantern', variants: null, box: [0.4, 0.72, 0.4], fit: {mode: 'h'}, tris: 2500, tier: 'small',
    role: 'red paper lantern with black rims and a hook (both lantern variants)', front: 'front +Z = the concept view (round)'},
];

// ---------- records ----------
const LEDGER = path.join(TDIR, 'finance/ledger.jsonl'), CODEX = path.join(TDIR, 'gen/codex/codex.jsonl');
const ledgerBuf = fs.readFileSync(LEDGER);
const ledger = ledgerBuf.toString().split('\n').filter(Boolean).map(l => JSON.parse(l));
const grant = ledger.find(r => r.event === 'AUTHORIZE_FRESH_GRANT');
if (!grant || grant.credits !== 1500) fail('ledger grant row missing');
const codex = fs.readFileSync(CODEX, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));

function records(asset) {
  const res = ledger.filter(r => r.event === 'reserve' && r.asset === asset);
  for (const rv of [...res].reverse()) {
    const of = ev => ledger.filter(r => r.event === ev && r.res === rv.res);
    const accept = of('accept').at(-1), reject = of('reject').at(-1);
    if (!accept || (reject && reject.at >= accept.at)) continue;
    const posted = of('posted').at(-1), settle = of('settle').at(-1), raw = of('raw').at(-1);
    if (!posted || !settle || !raw || settle.status !== 'SUCCEEDED') fail(`${asset} ${rv.res}: accepted but not posted / settled / raw`);
    const bytes = fs.readFileSync(raw.file);
    if (sha(bytes) !== raw.sha256 || bytes.length !== raw.bytes) fail(`${asset} ${rv.res}: raw sha256 / bytes differ from the ledger`);
    const cx = codex.find(r => r.phase === 'result' && r.status === 'ok' && r.sha256 === rv.inputSha256);
    const ci = cx && codex.find(r => r.phase === 'intent' && r.id === cx.id && r.attempt === cx.attempt);
    if (!cx) fail(`${asset} ${rv.res}: the conditioning image is not a recorded Codex result`);
    return {rv, posted, settle, raw, accept, bytes, codex: cx, codexIntent: ci, rejected: res.filter(x => x !== rv).map(x => x.res)};
  }
  return null;
}

// ---------- mesh helpers (as build-skyways-dest-props.mjs) ----------
async function readSource(rec) {
  const doc = await io.readBinary(new Uint8Array(rec.bytes));
  const r = doc.getRoot();
  if (r.listNodes().length !== 1 || r.listMeshes().length !== 1 || r.listMaterials().length !== 1) fail(`${rec.rv.asset}: expected one node / mesh / material`);
  const prims = r.listMeshes()[0].listPrimitives();
  if (prims.length !== 1 || prims[0].getMode() !== 4 || prims[0].listSemantics().join() !== 'POSITION,NORMAL,TEXCOORD_0') fail(`${rec.rv.asset}: expected one POSITION / NORMAL / TEXCOORD_0 primitive`);
  const p = prims[0], mat = r.listMaterials()[0];
  if (mat.getAlphaMode() !== 'OPAQUE' || mat.getOcclusionTexture() || mat.getEmissiveTexture()) fail(`${rec.rv.asset}: unexpected material`);
  for (const info of [mat.getBaseColorTextureInfo(), mat.getMetallicRoughnessTextureInfo(), mat.getNormalTextureInfo()]) if (!info || info.getTexCoord() !== 0) fail(`${rec.rv.asset}: a map is missing`);
  const m = {P: Float32Array.from(p.getAttribute('POSITION').getArray()), N: Float32Array.from(p.getAttribute('NORMAL').getArray()),
    UV: Float32Array.from(p.getAttribute('TEXCOORD_0').getArray()), I: Uint32Array.from(p.getIndices().getArray())};
  const maps = [['baseColor', mat.getBaseColorTexture()], ['metallicRoughness', mat.getMetallicRoughnessTexture()], ['normal', mat.getNormalTexture()]]
    .map(([slot, t]) => ({slot, size: t.getSize(), mime: t.getMimeType(), bytes: t.getImage().byteLength, sha256: sha(t.getImage())}));
  const {data, info} = await sharp(Buffer.from(mat.getBaseColorTexture().getImage())).removeAlpha().raw().toBuffer({resolveWithObject: true});
  return {doc, prim: p, mat, m, maps, albedo: {data, w: info.width, h: info.height},
    material: {baseColorFactor: mat.getBaseColorFactor(), metallicFactor: mat.getMetallicFactor(), roughnessFactor: mat.getRoughnessFactor(), doubleSided: mat.getDoubleSided()}};
}

function weld(m) {
  const nv = m.P.length / 3, stride = 8, A = new Float32Array(nv * stride);
  for (let v = 0; v < nv; v++) { A.set(m.P.subarray(3 * v, 3 * v + 3), v * stride); A.set(m.N.subarray(3 * v, 3 * v + 3), v * stride + 3); A.set(m.UV.subarray(2 * v, 2 * v + 2), v * stride + 6); }
  const U = new Uint32Array(A.buffer);
  let cap = 1; while (cap < nv * 2) cap <<= 1;
  const table = new Int32Array(cap).fill(-1), remap = new Uint32Array(nv), first = [];
  for (let v = 0; v < nv; v++) {
    let h = 2166136261;
    for (let k = 0; k < stride; k++) { h ^= U[v * stride + k]; h = Math.imul(h, 16777619); }
    for (let s = (h >>> 0) & (cap - 1); ; s = (s + 1) & (cap - 1)) {
      const w = table[s];
      if (w < 0) { table[s] = first.length; remap[v] = first.length; first.push(v); break; }
      let eq = true;
      for (let k = 0; k < stride; k++) if (U[first[w] * stride + k] !== U[v * stride + k]) { eq = false; break; }
      if (eq) { remap[v] = w; break; }
    }
  }
  const n = first.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), UV = new Float32Array(n * 2);
  first.forEach((v, i) => { P.set(m.P.subarray(3 * v, 3 * v + 3), 3 * i); N.set(m.N.subarray(3 * v, 3 * v + 3), 3 * i); UV.set(m.UV.subarray(2 * v, 2 * v + 2), 2 * i); });
  const I = [];
  let degenerate = 0;
  for (let f = 0; f < m.I.length; f += 3) {
    const a = remap[m.I[f]], b = remap[m.I[f + 1]], c = remap[m.I[f + 2]];
    if (a === b || b === c || a === c) { degenerate++; continue; }
    I.push(a, b, c);
  }
  return {P, N, UV, I: Uint32Array.from(I), weld: {verticesBefore: nv, verticesAfter: n, degenerateTrianglesDropped: degenerate}};
}

async function simplify(m, budget) {
  const tris0 = m.I.length / 3;
  if (tris0 <= budget) return {m, info: {applied: false, reason: `already within the ${budget} budget`, triangles: tris0, budget}};
  await MeshoptSimplifier.ready;
  const nv = m.P.length / 3, attrs = new Float32Array(nv * 5);
  for (let v = 0; v < nv; v++) {
    for (let k = 0; k < 3; k++) attrs[5 * v + k] = m.N[3 * v + k] * SIMPLIFY.normalWeight;
    attrs[5 * v + 3] = m.UV[2 * v] * SIMPLIFY.uvWeight; attrs[5 * v + 4] = m.UV[2 * v + 1] * SIMPLIFY.uvWeight;
  }
  let out, err, ask = budget, passes = 0, prev = Infinity;
  for (; passes < 10; passes++) {
    [out, err] = MeshoptSimplifier.simplifyWithAttributes(m.I, m.P, 3, attrs, 5, [1, 1, 1, 1, 1], null, ask * 3, SIMPLIFY.targetError, []);
    if (out.length / 3 <= budget || out.length / 3 >= prev) break;
    prev = out.length / 3;
    ask = Math.floor(ask * Math.min(0.97, budget / (out.length / 3)));
  }
  const attempt = {fromTriangles: tris0, triangles: out.length / 3, budget, passes: passes + 1, errorRelative: r6(err)};
  if (out.length / 3 > budget) return {m, info: {applied: false, reason: `UV seams stall the collapse at ${out.length / 3} triangles: source kept`, triangles: tris0, budget, attempt}};
  if (err > MAX_KEEP_ERROR) return {m, info: {applied: false, reason: `the result is crumpled (relative error ${r6(err)}): source kept`, triangles: tris0, budget, attempt}};
  const map = new Int32Array(nv).fill(-1), P = [], N = [], UV = [], I = new Uint32Array(out.length);
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    if (map[v] < 0) { map[v] = P.length / 3; P.push(m.P[3 * v], m.P[3 * v + 1], m.P[3 * v + 2]); N.push(m.N[3 * v], m.N[3 * v + 1], m.N[3 * v + 2]); UV.push(m.UV[2 * v], m.UV[2 * v + 1]); }
    I[i] = map[v];
  }
  return {m: {P: Float32Array.from(P), N: Float32Array.from(N), UV: Float32Array.from(UV), I}, info: {applied: true, tool: SIMPLIFY.tool, ...attempt}};
}

function boundsOf(P) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], P[i + k]); max[k] = Math.max(max[k], P[i + k]); }
  return {min, max};
}

/** The fit's per-axis scale [sx, sy, sz] of a source extent `ext` into the row's box. */
function fitScale(row, ext) {
  const [W, H, D] = row.box, f = row.fit;
  if (f.mode === 'h') return Array(3).fill(H / ext[1]);
  if (f.mode === 'w') return Array(3).fill(W / ext[0]);
  if (f.mode === 'd') return Array(3).fill(D / ext[2]);
  if (f.mode === 'inside') return Array(3).fill(Math.min(W / ext[0], H / ext[1], D / ext[2]));
  if (f.mode === 'axes') { const sx = W / ext[0], sz = D / ext[2]; return [sx, f.y === 'z' ? sz : H / ext[1], sz]; }
  fail(`${row.id}: unknown fit`);
}

// ---------- orthographic maps of the shipped mesh (anchors) ----------
/**
 * Depth / albedo map of the triangles seen from +Z after turning the mesh by `q` quarter turns about +Y (q 0 = the front, 2 = the back):
 * 1 px = 1 cm, x from the mesh's min x, y from 0 up. z = the nearest surface towards the viewer, rgb = the base colour there (0..1).
 */
function orthoMap(m, albedo, q = 0, cap = Infinity) {
  const cm = 0.01, P = m.P, UV = m.UV, I = m.I, n = P.length / 3;
  const X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n);
  let zMin = Infinity;
  for (let v = 0; v < n; v++) zMin = Math.min(zMin, P[3 * v + 2]);
  for (let v = 0; v < n; v++) {
    const x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2];
    // q 'top': seen from above (map x right, map y = z - min z, depth = height)
    if (q === 'top') { X[v] = x; Y[v] = z - zMin; Z[v] = y; continue; }
    X[v] = q === 0 ? x : q === 1 ? z : q === 2 ? -x : -z; Z[v] = q === 0 ? z : q === 1 ? -x : q === 2 ? -z : x; Y[v] = y;
  }
  let x0 = Infinity, x1 = -Infinity, y1 = 0;
  for (let v = 0; v < n; v++) { x0 = Math.min(x0, X[v]); x1 = Math.max(x1, X[v]); y1 = Math.max(y1, Y[v]); }
  const W = Math.ceil((x1 - x0) / cm) + 1, H = Math.ceil(y1 / cm) + 1;
  const zb = new Float32Array(W * H).fill(-Infinity), rgb = new Float32Array(W * H * 3);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (Math.max(P[3 * a + 1], P[3 * b + 1], P[3 * c + 1]) > cap) continue; // (a top-down map under a height: no overhang hides the floor)
    const ax = (X[a] - x0) / cm, ay = Y[a] / cm, bx = (X[b] - x0) / cm, by = Y[b] / cm, cx = (X[c] - x0) / cm, cy = Y[c] / cm;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-12) continue;
    for (let py = Math.max(0, Math.floor(Math.min(ay, by, cy))); py <= Math.min(H - 1, Math.ceil(Math.max(ay, by, cy))); py++)
      for (let px = Math.max(0, Math.floor(Math.min(ax, bx, cx))); px <= Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))); px++) {
        const l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den, l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den, l3 = 1 - l1 - l2;
        if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        const z = l1 * Z[a] + l2 * Z[b] + l3 * Z[c], o = py * W + px;
        if (z <= zb[o]) continue;
        zb[o] = z;
        const u = l1 * UV[2 * a] + l2 * UV[2 * b] + l3 * UV[2 * c], w = l1 * UV[2 * a + 1] + l2 * UV[2 * b + 1] + l3 * UV[2 * c + 1];
        const tx = Math.min(albedo.w - 1, Math.max(0, Math.floor(u * albedo.w))), ty = Math.min(albedo.h - 1, Math.max(0, Math.floor(w * albedo.h)));
        for (let k = 0; k < 3; k++) rgb[3 * o + k] = albedo.data[3 * (ty * albedo.w + tx) + k] / 255;
      }
  }
  const at = (px, py) => (px < 0 || py < 0 || px >= W || py >= H ? -Infinity : zb[py * W + px]);
  return {W, H, x0, cm, zb, rgb, at, X: px => x0 + px * cm, Yof: py => py * cm, px: x => Math.round((x - x0) / cm), py: y => Math.round(y / cm), zMin,
    lum: o => 0.2126 * rgb[3 * o] + 0.7152 * rgb[3 * o + 1] + 0.0722 * rgb[3 * o + 2]};
}

/** Connected blobs (4-neighbour) of the mask's set pixels: {n, x0, x1, y0, y1} in px. */
function blobs(W, H, mask) {
  const seen = new Uint8Array(W * H), out = [];
  for (let s = 0; s < W * H; s++) {
    if (!mask[s] || seen[s]) continue;
    const st = [s]; seen[s] = 1;
    const b = {n: 0, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, sx: 0, sy: 0};
    while (st.length) {
      const o = st.pop(), x = o % W, y = (o / W) | 0;
      b.n++; b.sx += x; b.sy += y; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
      for (const q of [o - 1, o + 1, o - W, o + W]) if (q >= 0 && q < W * H && !seen[q] && mask[q] && Math.abs((q % W) - x) <= 1) { seen[q] = 1; st.push(q); }
    }
    out.push(b);
  }
  return out.sort((a, b) => b.n - a.n);
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

/** The four dials of the pewter clock: per face (psi turns the front +Z to it) the dial centre height, its plane offset and size. */
function measureDials4(m, albedo) {
  const H = boundsOf(m.P).max[1], out = [];
  // (q 1 looks at the -X face: psi -pi / 2 turns +Z to it; q 3 the +X face)
  for (const [q, psi] of [[0, 0], [1, -Math.PI / 2], [2, Math.PI], [3, Math.PI / 2]]) {
    const M = orthoMap(m, albedo, q), cx = M.px(0);
    // the clock box face: the light dial region (luminance > 0.55) in the top 30 % of the height, around the axis
    const mask = new Uint8Array(M.W * M.H);
    for (let py = M.py(H * 0.7); py < M.H; py++) for (let px = 0; px < M.W; px++) { const o = py * M.W + px; if (M.zb[o] > -Infinity && M.lum(o) > 0.55) mask[o] = 1; }
    const b = blobs(M.W, M.H, mask).find(x => x.x0 <= cx && x.x1 >= cx);
    if (!b) fail('clock-pewter: no dial found on a face');
    const zs = [];
    for (let py = b.y0; py <= b.y1; py++) for (let px = b.x0; px <= b.x1; px++) { const o = py * M.W + px; if (mask[o]) zs.push(M.zb[o]); }
    const size = Math.min(b.x1 - b.x0, b.y1 - b.y0) * M.cm, y = ((b.y0 + b.y1) / 2) * M.cm, xc = M.X((b.x0 + b.x1) / 2);
    out.push({psi: r4(psi), x: r3(xc), y: r3(y), off: r3(median(zs)), size: r3(size)});
  }
  return {dials: out, method: 'per face (quarter turns of the shipped mesh, 1 cm orthographic map): the light dial blob (base-colour luminance > 0.55) on the axis in the top 30 %; centre = its box centre, size = its smaller side, off = the median surface depth inside it'};
}

/** The water clock: the dial disc, the three flat niche panels (the vessels stand in front of them), the spouts, the wall and the basin. */
function measureWaterClock(m, albedo) {
  const M = orthoMap(m, albedo, 0), W = M.W, Hh = M.H;
  // the wall face: the most common surface depth over the upper half (cm bins)
  const hist = new Map();
  for (let py = Math.floor(Hh / 2); py < Hh; py++) for (let px = 0; px < W; px++) { const z = M.zb[py * W + px]; if (z > -Infinity) { const k = Math.round(z * 100); hist.set(k, (hist.get(k) ?? 0) + 1); } }
  const wallZ = [...hist].sort((a, b) => b[1] - a[1])[0][0] / 100;
  // the dial: the large dark (luminance < 0.35) blob above 2.5 m
  const dark = new Uint8Array(W * Hh);
  for (let py = M.py(2.5); py < Hh; py++) for (let px = 0; px < W; px++) { const o = py * W + px; if (M.zb[o] > -Infinity && M.lum(o) < 0.35) dark[o] = 1; }
  const db = blobs(W, Hh, dark)[0];
  const dial = {x: r3(M.X((db.x0 + db.x1) / 2)), y: r3(((db.y0 + db.y1) / 2) * M.cm), z: 0, size: r3(Math.min(db.x1 - db.x0, db.y1 - db.y0) * M.cm)};
  { const zs = []; for (let py = db.y0; py <= db.y1; py++) for (let px = db.x0; px <= db.x1; px++) if (dark[py * W + px]) zs.push(M.zb[py * W + px]); dial.z = r3(Math.max(...zs)); }
  // the spouts: blobs standing >= 0.15 m proud of the wall between 0.7 m and the dial's bottom
  const proud = new Uint8Array(W * Hh), basinTop = basinTopOf(M, wallZ);
  for (let py = M.py(basinTop + 0.15); py < db.y0; py++) for (let px = 0; px < W; px++) { const o = py * W + px; if (M.zb[o] > wallZ + 0.15) proud[o] = 1; }
  const spouts = blobs(W, Hh, proud).filter(b => b.n > 20).slice(0, 3).map(b => {
    let zt = -Infinity; for (let py = b.y0; py <= b.y1; py++) for (let px = b.x0; px <= b.x1; px++) if (proud[py * W + px]) zt = Math.max(zt, M.zb[py * W + px]);
    return {x: r3(M.X((b.x0 + b.x1) / 2)), yTop: r3(b.y1 * M.cm), yBot: r3(b.y0 * M.cm), z: r3(zt)};
  }).sort((a, b) => b.yTop - a.yTop);
  if (spouts.length !== 3) fail(`water-clock: ${spouts.length} spouts found (3 expected)`);
  // the niche panels: smooth (local base-colour std < 0.03 over 7 x 7 px) wall-face regions above each spout
  const smooth = new Uint8Array(W * Hh);
  for (let py = 3; py < Hh - 3; py++) for (let px = 3; px < W - 3; px++) {
    const o = py * W + px;
    if (!(Math.abs(M.zb[o] - wallZ) < 0.012)) continue;
    let s = 0, s2 = 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const l = M.lum(o + dy * W + dx); s += l; s2 += l * l; }
    const mu = s / 49; if (Math.sqrt(Math.max(0, s2 / 49 - mu * mu)) < 0.03 && mu > 0.45) smooth[o] = 1;
  }
  const panels = spouts.map(sp => {
    const b = blobs(W, Hh, smooth).filter(x => x.n > 400).find(x => M.X(x.x0) <= sp.x + 0.12 && M.X(x.x1) >= sp.x - 0.12 && x.y0 * M.cm >= sp.yTop - 0.1 && x.y0 * M.cm <= sp.yTop + 0.25);
    if (!b) fail(`water-clock: no niche panel above the spout at x ${sp.x}`);
    return {x: r3(M.X((b.x0 + b.x1) / 2)), y: r3(((b.y0 + b.y1) / 2) * M.cm), w: r3((b.x1 - b.x0) * M.cm), h: r3((b.y1 - b.y0) * M.cm)};
  });
  // the basin: its rim top and the water box inside its front kerb (the rim's inside from a top-down scan at the centre line)
  const basin = basinOf(m, basinTop, wallZ);
  return {wallZ: r3(wallZ), dial, spouts, panels, basin,
    method: '1 cm front orthographic map of the shipped mesh: wall = the modal surface depth of the upper half; dial = the largest dark (luminance < 0.35) blob above 2.5 m; spouts = blobs >= 0.15 m proud of the wall; niche panels = smooth (7 x 7 base-colour std < 0.03) wall-face blobs just above each spout; basin = on a 1 cm top-down height map of the geometry under rim + 0.3 m (no cornice / spout overhang) the hollow (cells > 0.15 m under the rim, connected round the point midway between the wall and the front), the water from its median floor to 6 cm under the median rim, inset 1 cm'};
}
function basinTopOf(M, wallZ) {
  // scanning up the centre column: the first height where the surface seen from the front is the wall plane (above the basin's front)
  const px = M.px(0);
  for (let py = 1; py < M.H; py++) if (Math.abs(M.at(px, py) - wallZ) < 0.03 && Math.abs(M.at(px, py + 3) - wallZ) < 0.03) return py * M.cm;
  fail('water-clock: no basin top');
}
/**
 * The basin's water box: on a top-down height map (geometry under the rim + 0.3 m only), the hollow = the connected cells lower than the rim by > 0.15 m around the point
 * midway between the wall and the front; its floor = their median height; the rim = the median height of the cells just outside it; the
 * water (full) from the floor to 6 cm under the rim, inset 1 cm from the hollow's bounds.
 */
function basinOf(m, top, wallZ) {
  const T = orthoMap(m, {data: new Uint8Array(3), w: 1, h: 1}, 'top', top + 0.3), W = T.W, H = T.H;
  const zFront = boundsOf(m.P).max[2], seed = T.py((wallZ + zFront) / 2 - T.zMin) * W + T.px(0);
  const low = o => T.zb[o] > -Infinity && T.zb[o] < top - 0.15;
  if (!low(seed)) fail('water-clock: the basin is not hollow at its centre');
  const inS = new Uint8Array(W * H), st = [seed]; inS[seed] = 1;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const floor = [];
  while (st.length) {
    const o = st.pop(), x = o % W, y = (o / W) | 0;
    floor.push(T.zb[o]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    for (const q of [o - 1, o + 1, o - W, o + W]) if (q >= 0 && q < W * H && !inS[q] && Math.abs((q % W) - x) <= 1 && low(q)) { inS[q] = 1; st.push(q); }
  }
  const ring = [];
  for (let y = Math.max(0, y0 - 3); y <= Math.min(H - 1, y1 + 3); y++) for (let x = Math.max(0, x0 - 3); x <= Math.min(W - 1, x1 + 3); x++) {
    const o = y * W + x;
    if (inS[o] || !(T.zb[o] > -Infinity) || T.zb[o] > top + 0.3) continue;
    let near = false;
    for (let dy = -3; dy <= 3 && !near; dy++) for (let dx = -3; dx <= 3; dx++) { const q = (y + dy) * W + x + dx; if (q >= 0 && q < W * H && inS[q]) { near = true; break; } }
    if (near) ring.push(T.zb[o]);
  }
  const fl = median(floor), rim = median(ring), wt = rim - 0.06, inset = 0.01;
  const bx0 = T.X(x0) + inset, bx1 = T.X(x1) - inset, bz0 = T.zMin + y0 * T.cm + inset, bz1 = T.zMin + y1 * T.cm - inset;
  return {x: r3((bx0 + bx1) / 2), y: r3(fl), h: r3(wt - fl), w: r3(bx1 - bx0), d: r3(bz1 - bz0), z: r3((bz0 + bz1) / 2), rim: r3(rim), cells: floor.length};
}

/** The departure board's display rect (front and back): the recessed screen panel (the modal surface depth of the cabinet) seen from each side. */
function measureDisplay(m, albedo) {
  const top = boundsOf(m.P).max[1], faces = [];
  for (const q of [0, 2]) {
    const M = orthoMap(m, albedo, q), hist = new Map(), mask = new Uint8Array(M.W * M.H);
    for (let py = M.py(top * 0.5); py < M.H; py++) for (let px = 0; px < M.W; px++) { const z = M.zb[py * M.W + px]; if (z > -Infinity) { const k = Math.round(z * 1000); hist.set(k, (hist.get(k) ?? 0) + 1); } }
    const mode = [...hist].sort((a, b) => b[1] - a[1])[0][0] / 1000;
    for (let py = M.py(top * 0.5); py < M.H; py++) for (let px = 0; px < M.W; px++) { const o = py * M.W + px; if (Math.abs(M.zb[o] - mode) < 0.004) mask[o] = 1; }
    const b = blobs(M.W, M.H, mask)[0];
    faces.push({b, M, z: mode, rect: {x: (q === 0 ? 1 : -1) * M.X((b.x0 + b.x1) / 2), y: ((b.y0 + b.y1) / 2) * M.cm, w: (b.x1 - b.x0) * M.cm, h: (b.y1 - b.y0) * M.cm}});
  }
  const [f, k] = faces, inset = 0.01;
  // one rect for both faces: the overlap of the two screens (the LED rows are drawn on both)
  const x0 = Math.max(f.rect.x - f.rect.w / 2, k.rect.x - k.rect.w / 2), x1 = Math.min(f.rect.x + f.rect.w / 2, k.rect.x + k.rect.w / 2);
  const y0 = Math.max(f.rect.y - f.rect.h / 2, k.rect.y - k.rect.h / 2), y1 = Math.min(f.rect.y + f.rect.h / 2, k.rect.y + k.rect.h / 2);
  return {display: {x: r3((x0 + x1) / 2), y: r3((y0 + y1) / 2), w: r3(x1 - x0 - 2 * inset), h: r3(y1 - y0 - 2 * inset), front: r3(f.z + 0.004), back: r3(k.z + 0.004)},
    screens: {front: Object.fromEntries(Object.entries(f.rect).map(([a, v]) => [a, r3(v)])), back: Object.fromEntries(Object.entries(k.rect).map(([a, v]) => [a, r3(v)]))},
    method: '1 cm orthographic maps of the shipped mesh from the front and the back: the screen = the largest blob at the modal surface depth (+-4 mm) of the upper half (the recessed panel inside the cabinet frame); rect = the overlap of the two screens inset 1 cm; front / back = the screen planes + 4 mm (back as a distance behind the centre: z = -back)'};
}

/** The message board's board rect: the green blob seen from the front. */
function measureBoard(m, albedo) {
  const M = orthoMap(m, albedo, 0), mask = new Uint8Array(M.W * M.H);
  for (let o = 0; o < M.W * M.H; o++) { if (!(M.zb[o] > -Infinity)) continue; const r = M.rgb[3 * o], g = M.rgb[3 * o + 1], b = M.rgb[3 * o + 2]; if (g > r + 0.04 && g > b - 0.02 && g < 0.6) mask[o] = 1; }
  const b = blobs(M.W, M.H, mask)[0], zs = [];
  for (let py = b.y0; py <= b.y1; py++) for (let px = b.x0; px <= b.x1; px++) if (mask[py * M.W + px]) zs.push(M.zb[py * M.W + px]);
  const inset = 0.02;
  return {board: {x: r3(M.X((b.x0 + b.x1) / 2)), y: r3(((b.y0 + b.y1) / 2) * M.cm), w: r3((b.x1 - b.x0) * M.cm - 2 * inset), h: r3((b.y1 - b.y0) * M.cm - 2 * inset), z: r3(median(zs) + 0.004)},
    method: '1 cm front orthographic map of the shipped mesh: the green board blob (g > r + 0.04); rect = the blob inset 2 cm; z = the median surface depth + 4 mm'};
}

// ---------- the bell frame's parts ----------
/** Position-connected components of the mesh (exact positions welded), as triangle index lists with bounds. */
function components(m) {
  const nv = m.P.length / 3, key = new Map(), id = new Int32Array(nv);
  for (let v = 0; v < nv; v++) { const k = `${m.P[3 * v]},${m.P[3 * v + 1]},${m.P[3 * v + 2]}`; let j = key.get(k); if (j === undefined) key.set(k, (j = key.size)); id[v] = j; }
  const par = Int32Array.from({length: key.size}, (_, i) => i), find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < m.I.length; t += 3) { const a = find(id[m.I[t]]), b = find(id[m.I[t + 1]]); if (a !== b) par[a] = b; const c = find(id[m.I[t + 2]]), d = find(id[m.I[t]]); if (c !== d) par[c] = d; }
  const by = new Map();
  for (let t = 0; t < m.I.length; t += 3) {
    const r = find(id[m.I[t]]);
    let c = by.get(r);
    if (!c) by.set(r, (c = {tris: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity]}));
    c.tris.push(t);
    for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) { const v = m.P[3 * m.I[t + k] + q]; c.min[q] = Math.min(c.min[q], v); c.max[q] = Math.max(c.max[q], v); }
  }
  return [...by.values()];
}
/**
 * The bell frame split into its runtime parts: `bells` (the five bells, their straps and clappers: every part hanging below the beam
 * between the posts) swing together about the beam's axis; `lever` (the long handle on the +X post, in front of it) turns about its hub;
 * `frame` is the rest (static). Measured on the shipped mesh: the beam (the widest part high up), the posts, the hub.
 */
function splitBellFrame(m) {
  const comps = components(m), H = boundsOf(m.P).max[1];
  const beam = comps.filter(c => c.max[0] - c.min[0] > 2.5 && c.min[1] > H * 0.6).sort((a, b) => b.tris.length - a.tris.length)[0];
  if (!beam) fail('bell-frame: no beam');
  const posts = comps.filter(c => c.max[1] - c.min[1] > H * 0.7);
  const postL = Math.max(...posts.filter(c => c.max[0] < 0).map(c => c.max[0])), postR = Math.min(...posts.filter(c => c.min[0] > 0).map(c => c.min[0]));
  const isBell = c => c !== beam && c.max[1] <= beam.max[1] + 0.01 && c.min[1] > H * 0.4 && c.min[0] > postL + 0.02 && c.max[0] < postR - 0.02;
  // the lever: front of the +X post (z > the post's middle), below the beam; the long handle is its tallest such part; its hub the part
  // the handle's foot rests in (the widest part touching the handle's bottom)
  const front = comps.filter(c => c.min[0] > postR - 0.15 && c.min[2] > 0.05 && c.max[1] < beam.min[1]);
  const handle = front.sort((a, b) => (b.max[1] - b.min[1]) - (a.max[1] - a.min[1]))[0];
  if (!handle) fail('bell-frame: no lever handle');
  const hub = front.filter(c => c !== handle && c.max[1] >= handle.min[1] - 0.02 && c.min[1] <= handle.min[1] + 0.1).sort((a, b) => b.tris.length - a.tris.length)[0];
  const bellsC = comps.filter(isBell), lever = [handle];
  const part = new Uint8Array(m.I.length / 3); // 0 frame, 1 bells, 2 lever
  for (const c of bellsC) for (const t of c.tris) part[t / 3] = 1;
  for (const c of lever) for (const t of c.tris) part[t / 3] = 2;
  const bb = list => { const b = {min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity]}; for (const c of list) for (let q = 0; q < 3; q++) { b.min[q] = Math.min(b.min[q], c.min[q]); b.max[q] = Math.max(b.max[q], c.max[q]); } return b; };
  const B = bb(bellsC), hb = hub ? bb([hub]) : bb([handle]);
  const anchors = {
    bellPivot: [r3((B.min[0] + B.max[0]) / 2), r3((beam.min[1] + beam.max[1]) / 2), r3((beam.min[2] + beam.max[2]) / 2)],
    bell: [r3((B.min[0] + B.max[0]) / 2), r3((B.min[1] + B.max[1]) / 2), 0],
    bellLip: r3(B.min[1]),
    leverPivot: [r3((hb.min[0] + hb.max[0]) / 2), r3((hb.min[1] + hb.max[1]) / 2), r3((hb.min[2] + hb.max[2]) / 2)],
    lever: [r3((handle.min[0] + handle.max[0]) / 2), r3(handle.min[1] + 0.75 * (handle.max[1] - handle.min[1])), r3(handle.max[2])],
    method: 'position-connected parts of the shipped mesh: beam = the widest part (> 2.5 m) above 60 % of the height; bells = every part hanging below the beam top, above 40 % of the height, between the posts (bellPivot = the beam axis over them); lever = the tallest part in front of the +X post below the beam (leverPivot = the hub part at its foot; lever = the grip point three quarters up it)',
  };
  return {part, anchors, counts: {components: comps.length, bells: bellsC.length, bellTriangles: bellsC.reduce((n, c) => n + c.tris.length, 0), leverTriangles: handle.tris.length}};
}

// ---------- build ----------
const outRows = [];
for (const row of ROWS) {
  const rec = records(row.asset);
  if (!rec) { console.log(`${row.id}: no accepted Meshy model yet (not built)`); continue; }
  const id = `terminal-${row.id}`, key = id, url = `assets/models/${id}.glb`;
  const src = await readSource(rec);
  const srcB = boundsOf(src.m.P), extent = [0, 1, 2].map(k => r4(srcB.max[k] - srcB.min[k]));
  const welded = weld(src.m);
  const {m: low, info: simp} = await simplify(welded, row.tris);
  const b = boundsOf(low.P), ext = [0, 1, 2].map(k => b.max[k] - b.min[k]);
  const S = fitScale(row, ext);
  if (row.squash) S[2] = row.squash.z / ext[2];
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const P = new Float32Array(low.P.length), N = new Float32Array(low.N.length);
  const nonUniform = !(Math.abs(S[0] - S[1]) < 1e-9 && Math.abs(S[1] - S[2]) < 1e-9);
  for (let i = 0; i < P.length; i += 3) {
    for (let k = 0; k < 3; k++) P[i + k] = S[k] * (low.P[i + k] - c[k]);
    const nx = low.N[i] / S[0], ny = low.N[i + 1] / S[1], nz = low.N[i + 2] / S[2], l = Math.hypot(nx, ny, nz) || 1;
    N[i] = nx / l; N[i + 1] = ny / l; N[i + 2] = nz / l;
  }
  const dims0 = [0, 1, 2].map(k => ext[k] * S[k]);
  for (let k = 0; k < 3; k++) if (dims0[k] > row.box[k] + 5e-3) fail(`${row.id}: ${'xyz'[k]} ${dims0[k].toFixed(3)} exceeds the box ${row.box[k]}`);
  const shipped = {P, N, UV: low.UV, I: low.I};
  const fit = {mode: row.fit.mode, box: row.box, ...(row.over ? {over: row.over} : {}), scale: S.map(r6), nonUniform, ...(row.fit.why ? {why: row.fit.why} : {}), ...(row.squash ? {squash: {axis: 'z', to: row.squash.z, factor: r6(S[2] / S[0]), why: row.squash.why}} : {}),
    normals: nonUniform || row.squash ? 'inverse-transpose of the per-axis scale, renormalised' : 'unchanged (uniform scale)', translate: c.map((v, k) => r6(-S[k] * v)), rotation: 'none (Meshy native front +Z kept)'};
  // ---- anchors
  const measures = {};
  for (const ms of row.measure ?? []) {
    if (ms === 'dials4') Object.assign(measures, measureDials4(shipped, src.albedo));
    else if (ms === 'waterClock') Object.assign(measures, measureWaterClock(shipped, src.albedo));
    else if (ms === 'display') Object.assign(measures, measureDisplay(shipped, src.albedo));
    else if (ms === 'board') Object.assign(measures, measureBoard(shipped, src.albedo));
    else if (ms === 'bellFrame') { /* below, with the split */ } else fail(`${row.id}: unknown measure ${ms}`);
  }
  const split = row.split === 'bellFrame' ? splitBellFrame(shipped) : null;
  if (split) Object.assign(measures, split.anchors);
  // ---- write into the source document (its material + PBR maps kept; maps re-encoded / downsized only)
  const {doc, prim, mat} = src;
  const r = doc.getRoot();
  const nv = P.length / 3, idx = a => (nv < 65536 ? Uint16Array.from(a) : Uint32Array.from(a));
  prim.getAttribute('POSITION').setArray(P);
  prim.getAttribute('NORMAL').setArray(N);
  prim.getAttribute('TEXCOORD_0').setArray(Float32Array.from(low.UV));
  const parts = split ? ['frame', 'bells', 'lever'] : [null];
  if (split) {
    const lists = [[], [], []];
    for (let t = 0; t < low.I.length; t += 3) lists[split.part[t / 3]].push(low.I[t], low.I[t + 1], low.I[t + 2]);
    prim.getIndices().setArray(idx(lists[0]));
    const node0 = r.listNodes()[0], mesh0 = r.listMeshes()[0], scene = r.listScenes()[0];
    node0.setName(`${id}-frame`); mesh0.setName(`${id}-frame`);
    for (const [k, nm] of [[1, 'bells'], [2, 'lever']]) {
      const p2 = doc.createPrimitive().setMode(4).setMaterial(mat)
        .setAttribute('POSITION', prim.getAttribute('POSITION')).setAttribute('NORMAL', prim.getAttribute('NORMAL')).setAttribute('TEXCOORD_0', prim.getAttribute('TEXCOORD_0'))
        .setIndices(doc.createAccessor(`${id}-${nm}-indices`).setType('SCALAR').setArray(idx(lists[k])).setBuffer(prim.getIndices().getBuffer()));
      const mesh = doc.createMesh(`${id}-${nm}`).addPrimitive(p2);
      scene.addChild(doc.createNode(`${id}-${nm}`).setMesh(mesh));
    }
  } else {
    prim.getIndices().setArray(idx(low.I));
    r.listMeshes()[0].setName(id); r.listNodes()[0].setName(id);
  }
  const tex = TEX[row.tier];
  for (const [slot, t, px] of [['baseColor', mat.getBaseColorTexture(), tex[0]], ['metallicRoughness', mat.getMetallicRoughnessTexture(), tex[1]], ['normal', mat.getNormalTexture(), tex[2]]]) {
    const img = await sharp(Buffer.from(t.getImage())).removeAlpha().resize(px, px, {fit: 'fill', kernel: 'lanczos3'}).jpeg(JPEG[slot]).toBuffer();
    t.setImage(new Uint8Array(img)).setMimeType('image/jpeg').setURI(`${id}-${slot}.jpg`).setName(`${id}-${slot}`);
  }
  mat.setName(id);
  r.listScenes().forEach(sc => sc.setName(id));
  await doc.transform(dedup(), prune());
  r.getAsset().generator = `Terminal State ${SELF} (glTF-Transform)`;
  const glb = Buffer.from(await io.writeBinary(doc));
  const jsonChunk = glb.subarray(20, 20 + glb.readUInt32LE(12)).toString();
  if (/https?:|Signature|X-Amz|token/i.test(jsonChunk)) fail(`${id}: URL / token-like string inside the glTF JSON`);
  // ---- verify the written bytes
  const chk = await io.readBinary(new Uint8Array(glb));
  const cr = chk.getRoot();
  const bb = getBounds(cr.getDefaultScene() ?? cr.listScenes()[0]);
  const dims = [0, 1, 2].map(q => r4(bb.max[q] - bb.min[q]));
  if (Math.abs(bb.min[1]) > 1e-4 || Math.abs(bb.min[0] + bb.max[0]) > 2e-3 || Math.abs(bb.min[2] + bb.max[2]) > 2e-3) fail(`${id}: not grounded / centred`);
  const tris = cr.listMeshes().reduce((n, me) => n + me.listPrimitives().reduce((q, p) => q + p.getIndices().getCount() / 3, 0), 0);
  if (cr.listMaterials().length !== 1 || cr.listTextures().length !== 3) fail(`${id}: expected one material, three maps`);
  const m0 = cr.listMaterials()[0];
  const textures = cr.listTextures().map(t => ({slot: [['baseColor', m0.getBaseColorTexture()], ['metallicRoughness', m0.getMetallicRoughnessTexture()], ['normal', m0.getNormalTexture()]].find(([, x]) => x === t)?.[0] ?? 'unused',
    size: t.getSize(), mime: t.getMimeType(), bytes: t.getImage().byteLength, sha256: sha(t.getImage())}));
  outRows.push({row, id, key, url, rec, src, extent, welded, simp, fit, glb, dims, tris, measures, textures, parts: parts.filter(Boolean), split});
  console.log(`${id}: ${rec.bytes.length} B ${src.m.I.length / 3} tris -> ${glb.length} B ${tris} tris (${simp.applied ? `simplified, err ${simp.errorRelative}` : simp.reason}), dims ${dims.join(' x ')} m, scale ${fit.scale.map(v => v.toFixed(4)).join('/')}` +
    `${split ? `; split ${JSON.stringify(split.counts)}` : ''}; anchors ${JSON.stringify(Object.fromEntries(Object.entries(measures).filter(([k]) => k !== 'method')))}`);
}

if (DRY) {
  fs.mkdirSync(DRY, {recursive: true});
  for (const o of outRows) fs.writeFileSync(path.join(DRY, `${o.id}.glb`), o.glb);
  console.log('dry run: GLBs written to', DRY);
  process.exit(0);
}

// ---------- outputs ----------
const outputs = [];
for (const o of outRows) outputs.push({path: o.url, buf: o.glb});
const prov = {
  schema: 'terminal-state-derivative-v1',
  id: 'terminal-props-20261129',
  task: `${TASK} (the Grand Terminal level, ${LEVEL_TASK}: the hero-prop rework)`,
  grant: {id: grant.grantId, credits: grant.credits, summary: 'the user\'s 1,500-credit Meshy grant for the Grand Terminal level (one ledger, one paid writer; continued across the pause, the Meshy-permission and the credential repair)'},
  route: 'Codex native image_gen INITIAL conditioning image (straight-on, handless, no text) -> Meshy T2.5 image-to-3D (smart topology, 2K PBR texture); the model keeps its own PBR maps (re-encoded / downsized only; no re-texture, projection or hand-painted replacement)',
  heldUncertain: ledger.filter(r => r.event === 'uncertain').map(r => ({res: r.res, asset: r.asset, at: r.at, note: 'the create call returned 401 (authentication) with no task id; kept counted, never re-POSTed: that piece (the brass Meeting Clock) still draws its code version'})),
  pieces: outRows.map(o => ({
    id: o.id, kind: o.row.kind, variants: o.row.variants, role: o.row.role, tier: o.row.tier, budget: o.row.tris, accepted: true,
    conditioningImage: {codexSession: o.rec.codex.session, codexAttempt: o.rec.codex.attempt, sha256: o.rec.codex.sha256, bytes: o.rec.codex.bytes, size: o.rec.codex.size,
      promptSha256: o.rec.codexIntent?.promptSha256 ?? null, generator: 'OpenAI Codex CLI built-in image_gen (image model id not reported)', file: `${TASK_REL}/assets-raw/codex/${path.basename(o.rec.codex.output)} (raw original, outside Git)`},
    meshy: {tool: o.rec.rv.tool, request: Object.fromEntries(Object.entries(o.rec.rv.params).filter(([k]) => k !== 'file_path')), reservation: o.rec.rv.res, task: o.rec.posted.taskId,
      status: o.rec.settle.status, consumedCredits: o.rec.settle.billed, priceEvidence: {sha256: o.rec.rv.priceEvidence.sha256, source: 'https://docs.meshy.ai/en/api/pricing (saved page)'},
      ledger: {file: `${TASK_REL}/finance/ledger.jsonl (outside Git)`, reserve: o.rec.rv.at, posted: o.rec.posted.at, settle: o.rec.settle.at, raw: o.rec.raw.at, accept: o.rec.accept.at},
      acceptNote: o.rec.accept.note},
    source: {file: `${TASK_REL}/assets-raw/meshy/${path.basename(o.rec.raw.file)} (raw original, read-only, outside Git; never shipped)`, sha256: o.rec.raw.sha256, bytes: o.rec.raw.bytes,
      triangles: o.src.m.I.length / 3, vertices: o.src.m.P.length / 3, extent: o.extent, material: o.src.material, maps: o.src.maps},
    output: {url: o.url, bytes: o.glb.length, sha256: sha(o.glb), triangles: o.tris, dims: o.dims, parts: o.parts.length ? o.parts : undefined},
    fit: o.fit, weld: o.welded.weld, simplify: o.simp, anchors: o.measures, textures: o.textures,
    texturePolicy: `Meshy's own maps kept slot for slot (base colour / metallic-roughness / normal), lanczos3 resize to ${TEX[o.row.tier].join(' / ')} px (tier ${o.row.tier}), JPEG q86 4:2:0 / q88 4:4:4 / q90 4:4:4`,
    convention: `metres at real size, +Y up; ${o.row.front}; grounded (min y = 0), centred on x / z; identity nodes (transform baked into the vertices)`,
  })),
  licence: 'generated for this project (Codex initial conditioning image -> Meshy T2.5) under the user\'s Grand Terminal generation grant; provider terms apply; unapproved prototype assets, no blanket licence or commercial clearance implied',
  rebuild: `node ${SELF} [--reference <dir holding ${TASK_REL}>]`,
};
const provBuf = Buffer.from(JSON.stringify(prov, null, 1) + '\n');
{ const hit = provBuf.toString().match(/.{0,60}(https?:\/\/(?!docs\.meshy\.ai)|Signature|X-Amz|Key-Pair|token=|\/workspaces\/|\/home\/|~\/).{0,20}/i); if (hit) fail(`URL / token / local path in public provenance: ...${hit[0]}...`); }
outputs.push({path: PROV_REL, buf: provBuf});

// the registry
const fmt = v => JSON.stringify(v).replace(/"([A-Za-z_][A-Za-z0-9_]*)":/g, '$1: ').replace(/,/g, ', ').replace(/"/g, '\'');
const anchorsTs = o => Object.fromEntries(Object.entries(o.measures).filter(([k]) => k !== 'method' && k !== 'screens'));
const regText = `// GENERATED by ${SELF} (task ${TASK}) — do not edit.
// The Grand Terminal's hero-prop MODELS (Codex initial conditioning image -> Meshy T2.5 image-to-3D; Meshy's own PBR maps kept, re-encoded
// / downsized only). Provenance: ${PROV_REL} (not shipped). Metres at real size, +Y up, front +Z, grounded (min y = 0), centred on x / z:
// the model IS the prop frame of its kind (gen/terminal/kinds.ts), fitted inside the kind's authored collider box. w / h / d = the shipped
// bounds; tris = triangles; bytes = the file. Anchors (prop frame, measured on the shipped mesh by the cook):
//   dials        (the pewter clock) per face: psi (turn of +Z to the face about +Y), x / y the dial centre, off its plane, size its side
//   wallZ / dial / spouts / panels / basin   (the water clock) the wall plane, the dial disc (centre x / y, plane z, diameter), the spout
//                mouths (x, yTop / yBot, z = the tip), the flat niche panels the vessels stand in front of, the water box in the basin
//   bellPivot / bell / bellLip / leverPivot / lever   (the bell frame) the beam axis the bells swing about, the bells' centre, their lowest
//                point, the lever hub and its grip; parts = the GLB's meshes ('frame' static, 'bells', 'lever' driven)
//   display      (the departure board) the screen rect (centre x / y, w / h) and its front / back planes (the back plane as a +z distance)
//   board        (the message board) the board rect and plane
export interface TerminalPropModel {
  readonly key: string; readonly url: string; readonly kind: string; readonly variants: readonly number[] | null;
  readonly w: number; readonly h: number; readonly d: number; readonly tris: number; readonly bytes: number;
  readonly parts?: readonly string[]; readonly anchors: Readonly<Record<string, unknown>>;
}

export const TERMINAL_PROP_MODELS = {
${outRows.map(o => `  '${o.id}': {key: '${o.key}', url: '${o.url}', kind: '${o.row.kind}', variants: ${o.row.variants ? `[${o.row.variants.join(', ')}]` : 'null'}, w: ${o.dims[0]}, h: ${o.dims[1]}, d: ${o.dims[2]}, tris: ${o.tris}, bytes: ${o.glb.length},${o.parts.length ? ` parts: ${fmt(o.parts)},` : ''}
    anchors: ${fmt(anchorsTs(o))}},`).join('\n')}
} as const satisfies Record<string, TerminalPropModel>;
export type TerminalPropModelId = keyof typeof TERMINAL_PROP_MODELS;
`;

// CREDITS.md: the marked section
const credPath = path.join(PUB, CREDITS_REL), credSrc = fs.readFileSync(credPath, 'utf8');
const billed = outRows.reduce((n, o) => n + o.rec.settle.billed, 0);
const credSection = [CREDITS_BEGIN, '## Grand Terminal: hero-prop models (Meeting Clock, water clock, bell frame, garden, farm, boards, lanterns)', '',
  `Generated for this project from one Codex INITIAL conditioning image each (the owned Codex CLI's built-in image_gen tool; original designs, no text, handless clocks) turned into models with Meshy T2.5 image-to-3D (smart topology, 2K PBR) through the Meshy MCP, under the user's 1,500-credit Grand Terminal grant (task ${TASK}; ${outRows.length} models, ${billed} credits billed, each a first attempt). Every model keeps Meshy's own PBR maps (re-encoded / resized only). The dynamic overlays (clock hands, LED rows, chalk notes, the water and the crest) are drawn by code on anchors measured on the models. Runtime derivatives by \`${SELF}\` (weld, a fit inside the level's authored collider boxes, the bell frame split into its static frame, bells and lever; provenance: \`${PROV_REL}\`). AI-generated assets: unapproved prototypes, provider terms apply, no licence or commercial clearance implied. The raw masters, conditioning images and the job ledger are kept outside Git.`, '',
  ...outRows.map(o => `- \`${o.url}\` — ${o.row.role}`), CREDITS_END].join('\n');
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const credRe = new RegExp(`${esc(CREDITS_BEGIN)}[\\s\\S]*?${esc(CREDITS_END)}`);
const credText = credRe.test(credSrc) ? credSrc.replace(credRe, credSection) : `${credSrc.replace(/\n*$/, '\n')}\n${credSection}\n`;
outputs.push({path: CREDITS_REL, buf: Buffer.from(credText)});

const allowRaw = fs.readFileSync(ALLOW, 'utf8'), allow = JSON.parse(allowRaw);
if (allow.schema !== 'terminal-state-public-inputs-v1' || !Array.isArray(allow.files)) fail('unknown public-input policy schema');
const mine = new Set(outputs.map(f => f.path)), own = p => /^assets\/models\/terminal-[a-z0-9-]+\.glb$/.test(p) || p === PROV_REL;
const nextAllow = {...allow, files: [...allow.files.filter(f => !mine.has(f.path) && !own(f.path)), ...outputs.map(f => ({path: f.path, bytes: f.buf.length, sha256: sha(f.buf)}))]
  .sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0))};
const allowText = JSON.stringify(nextAllow, null, 2) + '\n';

if (CHECK) {
  const diff = [...outputs.filter(f => !fs.existsSync(path.join(PUB, f.path)) || !fs.readFileSync(path.join(PUB, f.path)).equals(f.buf)).map(f => f.path),
    ...(fs.existsSync(path.join(root, REG_REL)) && fs.readFileSync(path.join(root, REG_REL), 'utf8') === regText ? [] : [REG_REL]),
    ...(allowRaw === allowText ? [] : ['tools/release/public-inputs.json'])];
  if (diff.length) fail(`out of date: ${diff.join(', ')}`);
  console.log('build-terminal-props: public files match a fresh build');
  process.exit(0);
}
for (const o of outputs) fs.writeFileSync(path.join(PUB, o.path), o.buf);
fs.writeFileSync(path.join(root, REG_REL), regText);
fs.writeFileSync(ALLOW, allowText);
for (const f of fs.readdirSync(path.join(PUB, 'assets/models')).filter(q => /^terminal-.*\.glb$/.test(q))) if (!mine.has(`assets/models/${f}`)) console.warn(`WARNING: stale assets/models/${f} (no longer built) — remove it deliberately`);
console.log(`build-terminal-props: wrote ${outputs.length} public files (GLBs ${outRows.reduce((n, o) => n + o.glb.length, 0)} B for ${outRows.length} models) + ${REG_REL} + public-inputs.json; ${billed} credits billed`);
