// Task studio-surface-military-base-20261128-204709-01 (lane ARMS): the runtime models of the Military Base's three BASE-ONLY guns
// (game/src/items/militaryBaseIds.ts) — the Barrage (5.56 light machine gun), the Breacher (sawed-off semi-automatic 12-gauge combat
// shotgun) and the Magistrate (.50 AE hand cannon).
//
// NO NEW MODEL: nothing is generated here or for this cook. Meshy generation was unavailable to the task (a session permission block,
// nothing billed) and Codex design images of the long guns were stopped by Codex's output-stage safety checks, so each gun is built by
// DETERMINISTIC PROCESSING of approved models that already ship in the repository (their files are sha256-checked inputs below), keeping
// their own geometry, UVs and PBR maps (maps copied or downsized / re-encoded; a recorded asset-level OKLab colour grade of a base colour map
// so the derivative does not read as its source). The cut openings are closed by planar caps (earcut of the cut outline) that sample ONE
// existing texel of the source's own map (the darkest texel at the cut), never new art. No new detailed geometry is invented.
//  - BREACHER = the Thresher (G06) cut down: the folding stock removed at the receiver (an exact axis-aligned clip), a 126 mm slab taken out
//    of the handguard with the front of the gun (handguard front, front sight, collar, barrel, muzzle brake) moved back to close it, the box
//    magazine shortened by a 50 mm slab to a five-shell stub; every cut capped; the map graded to an olive / parkerized finish.
//  - MAGISTRATE = the starter pistol scaled up uniformly to a large-frame 0.27 m hand cannon; the slide's texels (a UV mask rasterised from the
//    slide's own triangles, the mesh split exactly at the slide / frame line) graded to satin steel, the frame and grip left black.
//  - BARRAGE = a kitbash of approved models: the Overwatch (G04) without its scope (whole islands dropped) and its own magazine, its barrel
//    thickened to a heavy barrel ahead of the handguard (its own island scaled across its axis), its own folded bipod kept; the Stub's
//    (G03) red-dot sight (its own islands) on the receiver rail; the 5.56 ammo can (lane AMMO's model) turned and scaled as the 100-round
//    feed box under the receiver — the 'Magazine' part. The Overwatch map graded to a dark gunmetal; the sight and can maps kept as they are.
//
// Derivative = the game's held-weapon convention (as weapons/build-weapon-variety.mjs; read by weapons/viewmodel.ts): metres at real size,
// +Y up, muzzle toward -Z, the weapon's right side +X, the bounding box centred on the origin; empty marker nodes Grip / Muzzle / Sight /
// Eject; a part node's translation is its pivot ('Magazine': the top centre of the feed box, the well).
//
// Writes deterministically:
//   game/public/assets/models/weapon-<id>.glb          (barrage / breacher / magistrate)
//   game/public/assets/derivatives/weapon-<id>.json    safe public provenance (sources by file + sha256, every op, measurements)
//   game/src/assets/baseArmsModels.generated.ts        BASE_ARMS_MODELS (the registry weapons/baseArms.ts, items/baseArmsItems.ts and
//                                                      weapons/lazyWeaponModels.ts read)
//   game/public/assets/CREDITS.md                      its marked section
//   tools/release/public-inputs.json                   ONLY this script's six entries + CREDITS.md added / updated
//
//   node tools/asset-pipeline/weapons/build-base-arms.mjs [--dry-run <scratch dir>] [--only <id>] [--islands]
//   (--dry-run writes the GLBs + provenance + a registry preview only into the scratch dir; --islands prints each source's islands)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {Document, NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {ShapeUtils, Vector2} from 'three';
import {clipBox, islands, inBox, r4, r5, r6, rayHits, triCrossesBox} from './lib/weapon-cook.mjs';

const root = path.resolve(import.meta.dirname, '../../..');
const argv = process.argv.slice(2);
const arg = n => { const i = argv.indexOf(n); return i < 0 ? null : argv[i + 1]; };
const DRY = arg('--dry-run') ? path.resolve(arg('--dry-run')) : null;
const ONLY = arg('--only');
const SHOW_ISLANDS = argv.includes('--islands');
const PUB = path.join(root, 'game/public');
const REG = path.join(root, 'game/src/assets/baseArmsModels.generated.ts');
const ALLOW = path.join(root, 'tools/release/public-inputs.json');
const CREDITS = path.join(PUB, 'assets/CREDITS.md');
const CREDITS_BEGIN = '<!-- BEGIN base-arms-20261128 (build-base-arms.mjs) -->';
const CREDITS_END = '<!-- END base-arms-20261128 -->';
const SELF = 'tools/asset-pipeline/weapons/build-base-arms.mjs';
const TASK = 'studio-surface-military-base-20261128-204709-01';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const sharp = (await import('sharp')).default;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const INF = Infinity;
const fail = m => { throw new Error(`build-base-arms: ${m}`); };

/** The approved inputs: cooked runtime models already in the repository (read only; size + sha256 checked on every run). */
const SOURCES = {
  thresher: {file: 'assets/models/weapon-thresher.glb', bytes: 3608204, sha256: '67959226cad2687d5cee62a60044c453ddf915a8d8c4bc4444e7f5d7b241bf66',
    provenance: 'assets/derivatives/weapon-variety-thresher.json', what: 'the Thresher (G06), semi-automatic 12-gauge combat shotgun: weapon-variety model (Meshy T2.5 of a user-approved concept, its own maps)'},
  overwatch: {file: 'assets/models/weapon-overwatch.glb', bytes: 3913816, sha256: '577e853ada33e7d5c47a04ee0f969d49d7106706f4678053743a35eba1948a77',
    provenance: 'assets/derivatives/weapon-variety-overwatch.json', what: 'the Overwatch (G04), long-barrelled precision rifle with a folded bipod: weapon-variety model (Meshy T2.5 of a user-approved concept, its own maps)'},
  stub: {file: 'assets/models/weapon-stub.glb', bytes: 3872276, sha256: 'b70ca7dc24b2aad07c1b1307f1c3edf34ff4a139e65b252ec947f986eb169b33',
    provenance: 'assets/derivatives/weapon-variety-stub.json', what: 'the Stub (G03), bullpup carbine: weapon-variety model (Meshy T2.5 of a user-approved concept, its own maps); only its red-dot sight is used'},
  pistol: {file: 'assets/models/pistol.glb', bytes: 11271212, sha256: '48a549253787896c3ba8c5bc06310c3091c986a715b0b8e75c846ef161196d86',
    provenance: 'assets/derivatives/user-weapons-20261028.json', what: 'the starter pistol: runtime derivative of the user-supplied textured pistol model, its own maps'},
  can556: {file: 'assets/models/ammo-556-t25.glb', bytes: 186152, sha256: '062a05296e4c5e5dfff28b98c29e7f9e5c9af5ccabd03f927f4f37986aeb3e52',
    provenance: 'assets/derivatives/meshy-t25-ammo-20261030.json', what: 'the 5.56 ammo can (lane AMMO M2): Meshy T2.5 model, its own maps (the 5.56 stencil a recorded local repair)'},
};
const TEX = {baseColor: 2048, metallicRoughness: 1024, normal: 1024};
const JPEG = {baseColor: {quality: 90, chromaSubsampling: '4:4:4'}, metallicRoughness: {quality: 90, chromaSubsampling: '4:4:4'}, normal: {quality: 92, chromaSubsampling: '4:4:4'}};
const SLOTS = ['baseColor', 'metallicRoughness', 'normal'];

// =========================================================================================================================================
// Colour grade (OKLab, per texel; processing of the source's own base colour map, as the train armour palette)

const SRGB_TO_LINEAR = Float64Array.from({length: 256}, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const toSrgb8 = v => { const c = v <= 0 ? 0 : v >= 1 ? 1 : v; return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)); };
const smoothstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0 || 1e-9))); return t * t * (3 - 2 * t); };
function toOklab(r, g, b) {
  const R = SRGB_TO_LINEAR[r], G = SRGB_TO_LINEAR[g], B = SRGB_TO_LINEAR[b];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromOklab(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [toSrgb8(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), toSrgb8(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), toSrgb8(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}
/**
 * The grade of a base colour map (`rgb` sRGB 8-bit x 3, w x h) on the texels where `mask` is 1 (all when null): lightness L' = target.L +
 * (L - the masked texels' median L) * contrast (a soft shoulder under white), blended in by smoothstep(shadow) of the texel's own L (the
 * darkest crevices keep their depth); hue a' / b' = target + (the texel's offset from the masked mean) * variation. Returns new texels +
 * what it measured.
 */
function gradeMap(rgb, w, h, G, mask = null) {
  const n = w * h, lab = new Float32Array(n * 3);
  let ma = 0, mb = 0, cnt = 0;
  const hist = new Uint32Array(1024);
  for (let i = 0; i < n; i++) {
    const [L, a, b] = toOklab(rgb[3 * i], rgb[3 * i + 1], rgb[3 * i + 2]);
    lab[3 * i] = L; lab[3 * i + 1] = a; lab[3 * i + 2] = b;
    if (mask && !mask[i]) continue;
    ma += a; mb += b; cnt++; hist[Math.min(1023, Math.max(0, Math.floor(L * 1024)))]++;
  }
  ma /= cnt || 1; mb /= cnt || 1;
  let need = cnt / 2, medL = 0;
  for (let k = 0; k < 1024; k++) { need -= hist[k]; if (need <= 0) { medL = (k + 0.5) / 1024; break; } }
  const out = Buffer.from(rgb), knee = 0.82, span = 0.12;
  const sum = {before: [0, 0, 0], after: [0, 0, 0]};
  for (let i = 0; i < n; i++) {
    if (mask && !mask[i]) continue;
    const L = lab[3 * i], a = lab[3 * i + 1], b = lab[3 * i + 2];
    let Lt = G.L + (L - medL) * G.contrast;
    if (Lt > knee) Lt = knee + span * (1 - Math.exp(-(Lt - knee) / span));
    const k = smoothstep(G.shadow[0], G.shadow[1], L);
    const c = fromOklab(L + (Lt - L) * k, a + (G.a + (a - ma) * G.variation - a) * k, b + (G.b + (b - mb) * G.variation - b) * k);
    for (let j = 0; j < 3; j++) { sum.before[j] += SRGB_TO_LINEAR[rgb[3 * i + j]]; sum.after[j] += SRGB_TO_LINEAR[c[j]]; out[3 * i + j] = c[j]; }
  }
  const mean = s => s.map(v => toSrgb8(v / (cnt || 1)));
  return {rgb: out, stats: {texelsGraded: cnt, ofTexels: n, medianL: +medL.toFixed(4), meanAB: [+ma.toFixed(4), +mb.toFixed(4)], meanBefore: mean(sum.before), meanAfter: mean(sum.after)}};
}

// =========================================================================================================================================
// Sources and mesh helpers (a mesh = plain arrays P / N / UV / I in the game frame; nothing reads or writes files)

async function loadSource(key) {
  const s = SOURCES[key], bytes = fs.readFileSync(path.join(PUB, s.file));
  if (bytes.length !== s.bytes || sha(bytes) !== s.sha256) fail(`${s.file} is not the approved file (bytes / sha256 mismatch)`);
  const doc = await io.readBinary(new Uint8Array(bytes)), r = doc.getRoot();
  const mats = r.listMaterials();
  if (mats.length !== 1) fail(`${s.file}: expected one material, found ${mats.length}`);
  if (r.listAnimations().length || r.listSkins().length) fail(`${s.file}: unexpected animation / skin`);
  const mat = mats[0], meshes = {}, markers = {}, pivots = {};
  for (const node of r.listNodes()) {
    const M = node.getWorldMatrix(), mesh = node.getMesh();
    if (!mesh) { markers[node.getName()] = [M[12], M[13], M[14]]; continue; }
    pivots[node.getName()] = [M[12], M[13], M[14]];
    const sx = Math.hypot(M[0], M[1], M[2]), sy = Math.hypot(M[4], M[5], M[6]), sz = Math.hypot(M[8], M[9], M[10]);
    if (Math.abs(sx - sy) > 1e-6 * sx || Math.abs(sx - sz) > 1e-6 * sx) fail(`${s.file} ${node.getName()}: non-uniform node scale`);
    const P = [], N = [], UV = [], I = [];
    for (const p of mesh.listPrimitives()) {
      if (p.getMode() !== 4 || p.getMaterial() !== mat) fail(`${s.file}: unexpected primitive`);
      const pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0');
      if (!pos || !nor || !uv) fail(`${s.file}: missing POSITION / NORMAL / TEXCOORD_0`);
      const base = P.length / 3, v = [0, 0, 0], q = [0, 0, 0], t = [0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, v); nor.getElement(i, q); uv.getElement(i, t);
        P.push(M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]);
        const nx = M[0] * q[0] + M[4] * q[1] + M[8] * q[2], ny = M[1] * q[0] + M[5] * q[1] + M[9] * q[2], nz = M[2] * q[0] + M[6] * q[1] + M[10] * q[2], l = Math.hypot(nx, ny, nz) || 1;
        N.push(nx / l, ny / l, nz / l); UV.push(t[0], t[1]);
      }
      const idx = p.getIndices();
      if (idx) for (const k of idx.getArray()) I.push(base + k); else for (let i = 0; i < pos.getCount(); i++) I.push(base + i);
    }
    meshes[node.getName()] = {P, N, UV, I};
  }
  const tex = {baseColor: mat.getBaseColorTexture(), metallicRoughness: mat.getMetallicRoughnessTexture(), normal: mat.getNormalTexture()};
  const info = {baseColor: mat.getBaseColorTextureInfo(), metallicRoughness: mat.getMetallicRoughnessTextureInfo(), normal: mat.getNormalTextureInfo()};
  for (const sl of SLOTS) if (!tex[sl] || info[sl].getTexCoord() !== 0) fail(`${s.file}: the ${sl} map is missing or not on TEXCOORD_0`);
  if (mat.getAlphaMode() !== 'OPAQUE' || mat.getOcclusionTexture() || mat.getEmissiveTexture()) fail(`${s.file}: unexpected material`);
  const maps = Object.fromEntries(SLOTS.map(sl => [sl, {bytes: Buffer.from(tex[sl].getImage()), mime: tex[sl].getMimeType(), size: tex[sl].getSize(),
    sampler: {wrapS: info[sl].getWrapS(), wrapT: info[sl].getWrapT(), magFilter: info[sl].getMagFilter(), minFilter: info[sl].getMinFilter()}}]));
  return {key, file: s.file, meshes, markers, pivots, maps,
    material: {baseColorFactor: mat.getBaseColorFactor(), metallicFactor: mat.getMetallicFactor(), roughnessFactor: mat.getRoughnessFactor(), emissiveFactor: mat.getEmissiveFactor(),
      normalScale: mat.getNormalScale(), doubleSided: mat.getDoubleSided()}};
}

const triCount = m => m.I.length / 3;
const allTris = m => Array.from({length: triCount(m)}, (_, t) => t);
const triOf = (m, t) => [m.I[3 * t], m.I[3 * t + 1], m.I[3 * t + 2]];
/** A compact mesh of the triangles `tris` of m (degenerate triangles dropped). */
function sub(m, tris) {
  const map = new Map(), o = {P: [], N: [], UV: [], I: []};
  for (const t of tris) {
    const [a, b, c] = triOf(m, t);
    if (a === b || b === c || a === c) continue;
    for (const v of [a, b, c]) {
      if (!map.has(v)) { map.set(v, o.P.length / 3); o.P.push(m.P[3 * v], m.P[3 * v + 1], m.P[3 * v + 2]); o.N.push(m.N[3 * v], m.N[3 * v + 1], m.N[3 * v + 2]); o.UV.push(m.UV[2 * v], m.UV[2 * v + 1]); }
      o.I.push(map.get(v));
    }
  }
  return o;
}
const without = (m, tris) => { const s = new Set(tris); return sub(m, allTris(m).filter(t => !s.has(t))); };
function merge(...ms) {
  const o = {P: [], N: [], UV: [], I: []};
  for (const m of ms) {
    const base = o.P.length / 3;
    for (const x of m.P) o.P.push(x);
    for (const x of m.N) o.N.push(x);
    for (const x of m.UV) o.UV.push(x);
    for (const i of m.I) o.I.push(base + i);
  }
  return o;
}
/** Each vertex through f(p) -> p'; normals through g(n) -> n' (renormalised). In place. */
function xform(m, f, g = n => n) {
  for (let v = 0; v < m.P.length / 3; v++) {
    const p = f([m.P[3 * v], m.P[3 * v + 1], m.P[3 * v + 2]], v), n = g([m.N[3 * v], m.N[3 * v + 1], m.N[3 * v + 2]], v), l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) { m.P[3 * v + k] = p[k]; m.N[3 * v + k] = n[k] / l; }
  }
  return m;
}
const translate = (m, d) => xform(m, p => p.map((x, k) => x + d[k]));
const scaleAll = (m, s) => xform(m, p => p.map(x => x * s));
const bounds = m => {
  const min = [INF, INF, INF], max = [-INF, -INF, -INF];
  for (let i = 0; i < m.I.length; i++) { const v = m.I[i]; for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], m.P[3 * v + k]); max[k] = Math.max(max[k], m.P[3 * v + k]); } }
  return {min, max};
};
const rb = b => ({min: b.min.map(r4), max: b.max.map(r4)});

/** Whole position-connected islands of m lying inside sel.box (their count / triangles checked against sel.expect). */
function pickIslands(m, sel, what) {
  const hit = islands({P: m.P, I: m.I}).filter(o => inBox(o, sel.box));
  const n = hit.reduce((s, o) => s + o.tris.length, 0);
  if (!sel.expect || hit.length !== sel.expect.islands || n !== sel.expect.tris) fail(`${what}: islands in the box ${hit.length} / ${n} tris != the recorded ${JSON.stringify(sel.expect)}`);
  return {tris: hit.flatMap(o => o.tris), rec: {rule: `whole position-connected islands lying inside the box min ${JSON.stringify(sel.box.min)} max ${JSON.stringify(sel.box.max)} (m)`, islands: hit.length, triangles: n,
    bounds: hit.map(o => ({tris: o.tris.length, min: o.min.map(r4), max: o.max.map(r4)}))}};
}

/** The mesh clipped exactly by an axis-aligned box (lib clipBox: crossing triangles split along its faces); returns the inside / outside meshes. */
function splitBox(m, box) {
  const cand = allTris(m).filter(t => triCrossesBox(m, triOf(m, t), box));
  const c = clipBox({P: m.P, N: m.N, UV: m.UV, I: m.I}, cand, box);
  const full = {P: Array.from(c.P), N: Array.from(c.N), UV: Array.from(c.UV), I: []};
  const gone = new Set(cand), outI = [], inI = [];
  for (let t = 0; t < triCount(m); t++) if (!gone.has(t)) outI.push(m.I[3 * t], m.I[3 * t + 1], m.I[3 * t + 2]);
  for (const v of c.outside) outI.push(v);
  for (const v of c.inside) inI.push(v);
  const as = I => sub({...full, I}, Array.from({length: I.length / 3}, (_, t) => t));
  return {inside: as(inI), outside: as(outI), rec: {candidateTriangles: cand.length, splitTriangles: c.splitTriangles, insideTriangles: inI.length / 3}};
}
const halfBox = (axis, lo, hi) => { const b = {min: [-INF, -INF, -INF], max: [INF, INF, INF]}; b.min[axis] = lo; b.max[axis] = hi; return b; };

/** The source map's base colour texels (decoded once per source). */
const decoded = new Map();
async function baseColorTexels(src) {
  if (!decoded.has(src.key)) {
    const {data, info} = await sharp(src.maps.baseColor.bytes).removeAlpha().raw().toBuffer({resolveWithObject: true});
    decoded.set(src.key, {data, w: info.width, h: info.height});
  }
  return decoded.get(src.key);
}
/** The UV (among `cands`) whose 5 x 5 texel neighbourhood in the base colour map is the darkest (ties: the first). */
async function darkestUV(src, cands) {
  const {data, w, h} = await baseColorTexels(src);
  let best = null, bestL = INF;
  for (const [u, v] of cands) {
    const x0 = Math.floor((u - Math.floor(u)) * w), y0 = Math.floor((v - Math.floor(v)) * h);
    let s = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const x = Math.min(w - 1, Math.max(0, x0 + dx)), y = Math.min(h - 1, Math.max(0, y0 + dy)), o = 3 * (y * w + x);
      s += 0.2126 * SRGB_TO_LINEAR[data[o]] + 0.7152 * SRGB_TO_LINEAR[data[o + 1]] + 0.0722 * SRGB_TO_LINEAR[data[o + 2]];
    }
    if (s < bestL) { bestL = s; best = [u, v]; }
  }
  return {uv: best.map(r6), luminance: r4(bestL / 25)};
}

/**
 * Close the open cut outline(s) of m lying on the plane coord[axis] = d with flat caps facing `dir` (+1 / -1 along the axis): the boundary
 * edges on the plane (used by one triangle, by position) chained into loops, each triangulated by earcut (three ShapeUtils); every cap
 * vertex takes the ONE source texel `uv` (no new texture). Returns the capped mesh + a record (loops, triangles, cap area).
 */
async function capPlane(m, src, axis, d, dir, what) {
  const on = v => m.P[3 * v + axis] === d;
  const key = v => `${m.P[3 * v]},${m.P[3 * v + 1]},${m.P[3 * v + 2]}`;
  const edges = new Map();
  for (let t = 0; t < triCount(m); t++) {
    const tri = triOf(m, t);
    for (let e = 0; e < 3; e++) {
      const a = tri[e], b = tri[(e + 1) % 3];
      if (!on(a) || !on(b)) continue;
      const ka = key(a), kb = key(b), k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const x = edges.get(k) ?? {n: 0, a, b}; x.n++; edges.set(k, x);
    }
  }
  const boundary = [...edges.values()].filter(e => e.n === 1);
  const pos = new Map(), adj = new Map();
  for (const e of boundary) {
    const ka = key(e.a), kb = key(e.b);
    pos.set(ka, e.a); pos.set(kb, e.b);
    if (!adj.has(ka)) adj.set(ka, []); if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka).push(kb); adj.get(kb).push(ka);
  }
  const used = new Set(), ek = (p, q) => (p < q ? `${p}|${q}` : `${q}|${p}`), loops = [];
  let open = 0;
  for (const start of adj.keys()) {
    for (;;) {
      const first = adj.get(start).find(k => !used.has(ek(start, k)));
      if (!first) break;
      const loop = [start];
      let cur = start, nxt = first, closed = false;
      for (;;) {
        used.add(ek(cur, nxt));
        if (nxt === start) { closed = true; break; }
        loop.push(nxt); cur = nxt;
        nxt = adj.get(cur).find(k => !used.has(ek(cur, k)));
        if (!nxt) break;
      }
      if (closed && loop.length >= 3) loops.push(loop); else open++;
    }
  }
  if (!loops.length) return {mesh: m, rec: {plane: {axis: 'xyz'[axis], at: d}, loops: 0, note: 'nothing to close on this plane'}};
  const {uv, luminance} = await darkestUV(src, boundary.flatMap(e => [[m.UV[2 * e.a], m.UV[2 * e.a + 1]]]));
  const [ua, va] = [0, 1, 2].filter(k => k !== axis), o = {P: [...m.P], N: [...m.N], UV: [...m.UV], I: [...m.I]};
  const nrm = [0, 0, 0]; nrm[axis] = dir;
  let capTris = 0, capArea = 0, outlineArea = 0;
  for (const loop of loops) {
    const pts = loop.map(k => { const v = pos.get(k); return new Vector2(m.P[3 * v + ua], m.P[3 * v + va]); });
    outlineArea += Math.abs(ShapeUtils.area(pts));
    const faces = ShapeUtils.triangulateShape(pts.map(p => p.clone()), []);
    const base = o.P.length / 3;
    for (const k of loop) { const v = pos.get(k); o.P.push(m.P[3 * v], m.P[3 * v + 1], m.P[3 * v + 2]); o.N.push(...nrm); o.UV.push(uv[0], uv[1]); }
    for (const [a, b, c] of faces) {
      const p = i => [o.P[3 * (base + i)], o.P[3 * (base + i) + 1], o.P[3 * (base + i) + 2]];
      const A = p(a), B = p(b), C = p(c), e1 = B.map((x, k) => x - A[k]), e2 = C.map((x, k) => x - A[k]);
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const area = Math.hypot(...cr) / 2;
      if (area < 1e-12) continue;
      capArea += area; capTris++;
      if (cr[axis] * dir >= 0) o.I.push(base + a, base + b, base + c); else o.I.push(base + a, base + c, base + b);
    }
  }
  if (Math.abs(capArea - outlineArea) > 0.02 * outlineArea + 1e-8) fail(`${what}: the caps (${capArea}) do not cover the outlines (${outlineArea})`);
  return {mesh: o, rec: {plane: {axis: 'xyz'[axis], at: r5(d), facing: dir > 0 ? `+${'xyz'[axis]}` : `-${'xyz'[axis]}`}, loops: loops.length, loopVertices: loops.map(l => l.length), openChainsLeft: open,
    capTriangles: capTris, capAreaM2: +capArea.toExponential(4), texel: {uv, meanLinearLuminance: luminance, rule: 'the darkest 5 x 5 texel neighbourhood among the UVs of the cut outline\'s own vertices (the source map; nothing new is drawn)'}}};
}

/**
 * Remove the slab lo..hi along `axis` from m and close the gap: the part below lo moves +(hi - lo) along the axis; both cut faces capped.
 * Returns the joined mesh + a record. (Parts of m entirely on one side are carried with that side.)
 */
async function slabOut(m, src, axis, lo, hi, what) {
  const s = splitBox(m, halfBox(axis, lo, hi));
  const rest = s.outside, below = [], above = [];
  for (let t = 0; t < triCount(rest); t++) {
    const c = triOf(rest, t).reduce((acc, v) => acc + rest.P[3 * v + axis], 0) / 3;
    (c < lo ? below : above).push(t);
  }
  const capB = await capPlane(sub(rest, below), src, axis, lo, +1, `${what} (below)`);
  const capA = await capPlane(sub(rest, above), src, axis, hi, -1, `${what} (above)`);
  const shift = [0, 0, 0]; shift[axis] = hi - lo;
  const moved = translate(capB.mesh, shift);
  return {mesh: merge(capA.mesh, moved), shift, rec: {op: 'slab', axis: 'xyz'[axis], removed: [r5(lo), r5(hi)], removedTriangles: s.rec.insideTriangles, splitTriangles: s.rec.splitTriangles,
    moved: {by: shift.map(r5), triangles: triCount(capB.mesh), rule: `everything below ${'xyz'[axis]} ${lo} moved +${r5(hi - lo)} m along ${'xyz'[axis]} to close the gap`}, caps: [capB.rec, capA.rec]}};
}

/** Labels per texel of a w x h map: 1 where a triangle of `tris` (UV space) covers the texel, dilated `grow` px into uncovered texels. */
function uvMask(m, tris, otherTris, w, h, grow) {
  const lab = new Int8Array(w * h).fill(-1);
  const raster = (list, value) => {
    for (const t of list) {
      const [a, b, c] = triOf(m, t), U = [a, b, c].map(v => [m.UV[2 * v] * w - 0.5, m.UV[2 * v + 1] * h - 0.5]);
      const x0 = Math.max(0, Math.floor(Math.min(U[0][0], U[1][0], U[2][0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(U[0][0], U[1][0], U[2][0])));
      const y0 = Math.max(0, Math.floor(Math.min(U[0][1], U[1][1], U[2][1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(U[0][1], U[1][1], U[2][1])));
      const area = (U[1][0] - U[0][0]) * (U[2][1] - U[0][1]) - (U[2][0] - U[0][0]) * (U[1][1] - U[0][1]);
      if (Math.abs(area) < 1e-12) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const b0 = ((U[1][0] - x) * (U[2][1] - y) - (U[2][0] - x) * (U[1][1] - y)) / area, b1 = ((U[2][0] - x) * (U[0][1] - y) - (U[0][0] - x) * (U[2][1] - y)) / area;
        if (b0 < -1e-6 || b1 < -1e-6 || 1 - b0 - b1 < -1e-6) continue;
        const i = y * w + x;
        lab[i] = lab[i] === -1 || lab[i] === value ? value : 2; // 2 = claimed by both
      }
    }
  };
  raster(otherTris, 0); raster(tris, 1);
  let both = 0;
  for (let i = 0; i < lab.length; i++) if (lab[i] === 2) { both++; lab[i] = 1; }
  for (let g = 0; g < grow; g++) {
    const next = Int8Array.from(lab);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (lab[i] !== -1) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && lab[Y * w + X] !== -1) { next[i] = lab[Y * w + X]; break; } }
    }
    lab.set(next);
  }
  const mask = new Uint8Array(w * h);
  let on = 0;
  for (let i = 0; i < lab.length; i++) if (lab[i] === 1) { mask[i] = 1; on++; }
  return {mask, rec: {texels: on, ofTexels: w * h, claimedByBoth: both, dilatePx: grow}};
}

// =========================================================================================================================================
// The three recipes. Every number was measured on the sources (scratch islands / grid renders in the game frame); a recorded island
// selection fails the cook if the source's islands ever differ.

/** The Breacher's grade: an olive / parkerized finish (a grey olive green), from the Thresher's black. */
const GRADE_BREACHER = {L: 0.35, a: -0.014, b: 0.031, contrast: 1.1, variation: 0.35, shadow: [0.02, 0.12], note: 'olive / parkerized: grey olive green'};
/** The Magistrate's slide: satin stainless steel. */
const GRADE_MAGISTRATE = {L: 0.65, a: -0.002, b: 0.004, contrast: 1.0, variation: 0.2, shadow: [0.02, 0.12], note: 'satin stainless steel (the slide only)'};
/** The Barrage's grade: dark gunmetal (the Overwatch's olive furniture and black metal both to a near-black grey). */
const GRADE_BARRAGE = {L: 0.29, a: -0.004, b: 0.006, contrast: 0.45, variation: 0.2, shadow: [0, 0.001], note: 'dark gunmetal (contrast 0.45: the olive furniture brought down to the metal)'};

const GUNS = {
  breacher: {id: 'breacher', name: 'Breacher', family: 'shotgun', length: 0.62, role: 'held / pickup model of the Breacher (sawed-off semi-automatic 12-gauge combat shotgun, four in the box + one): a base-only addition'},
  magistrate: {id: 'magistrate', name: 'Magistrate', family: 'handgun', length: 0.27, role: 'held / pickup model of the Magistrate (.50 AE hand cannon, 7 rounds): a base-only addition'},
  barrage: {id: 'barrage', name: 'Barrage', family: 'machine gun', length: 1.04, role: 'held / pickup model of the Barrage (5.56 light machine gun, 100-round box): a base-only addition'},
};

async function buildBreacher() {
  const src = await loadSource('thresher');
  const ops = [];
  let body = src.meshes.thresher, mag = src.meshes.Magazine;
  if (SHOW_ISLANDS) showIslands('thresher body', body);
  // 1. the folding stock: everything behind the receiver's rear face (z 0.225; its two rear pins end at 0.2186) above the grip, and
  //    everything behind the grip's lowest rear corner (z 0.246); the receiver end capped
  for (const box of [{min: [-INF, -0.02, 0.228], max: [INF, INF, INF]}, {min: [-INF, -INF, 0.255], max: [INF, INF, INF]}]) {
    const s = splitBox(body, box);
    body = s.outside;
    ops.push({op: 'cut', why: 'the folding stock removed at the receiver (the sawed-off)', box: {min: box.min.map(v => (Number.isFinite(v) ? v : null)), max: box.max.map(v => (Number.isFinite(v) ? v : null))}, ...s.rec});
  }
  for (const [axis, d, dir] of [[2, 0.228, +1], [1, -0.02, +1], [2, 0.255, +1]]) {
    const c = await capPlane(body, src, axis, d, dir, `breacher stock cap ${'xyz'[axis]} ${d}`);
    body = c.mesh; ops.push({op: 'cap', why: 'the cut opening at the back of the receiver closed flat', ...c.rec});
  }
  // 2. the handguard shortened: a 125.3 mm slab (z -0.27 .. -0.1447, inside the ribbed handguard; no separate island crosses it) out, the
  //    front of the gun (handguard front, front sight, collar, barrel, muzzle brake) moved back to it: overall 0.62 m (the grip's lowest
  //    rear corner, z 0.2453, to the muzzle brake)
  const slab = await slabOut(body, src, 2, -0.27, -0.1447, 'breacher handguard');
  body = slab.mesh; ops.push({...slab.rec, why: 'the barrel / handguard shortened: the front of the gun moved back over a slab taken out of the handguard\'s even section'});
  // 3. the box magazine shortened to a five-shell stub: a 50 mm slab of its straight ribbed body (y -0.1 .. -0.05) out, the floor plate moved up
  const ms = await slabOut(mag, src, 1, -0.1, -0.05, 'breacher magazine');
  mag = ms.mesh; ops.push({...ms.rec, why: 'the box magazine shortened (four shells + one chambered): its straight ribbed section, the floor plate moved up'});
  const all = merge(body, mag);
  const markers = {Grip: src.markers.Grip, Muzzle: src.markers.Muzzle.map((v, k) => v + slab.shift[k]), Sight: src.markers.Sight, Eject: src.markers.Eject};
  const maps = await gradedMaps(src, GRADE_BREACHER, null);
  return finish(GUNS.breacher, {meshes: [{node: 'breacher', prims: [{mesh: all, mat: 'main'}]}], materials: {main: {src, ...maps}}, markers, ops, sources: [src],
    markerNotes: 'Grip / Sight / Eject = the Thresher\'s own markers (the receiver is not moved); Muzzle = its muzzle marker moved back with the front of the gun'});
}

async function buildMagistrate() {
  const src = await loadSource('pistol');
  const ops = [];
  const body = src.meshes.pistol;
  if (SHOW_ISLANDS) showIslands('pistol body', body);
  // the slide / frame line: the slide's lower edge at y 0.0372 (source frame) along the gun; the mesh split exactly there so the slide's
  // texels can be graded on their own (no geometry is removed)
  const LINE = 0.0372;
  const s = splitBox(body, halfBox(1, LINE, INF));
  ops.push({op: 'split', why: 'the slide separated from the frame along its lower edge (an exact clip at y 0.0372 m in the source frame; nothing removed) so the slide\'s texels can be graded alone', ...s.rec});
  const slide = s.inside, frame = s.outside;
  const all = merge(frame, slide), slideTris = Array.from({length: triCount(slide)}, (_, t) => triCount(frame) + t), frameTris = Array.from({length: triCount(frame)}, (_, t) => t);
  // uniform scale to the hand cannon's length (bounding-box Z extent)
  const b0 = bounds(all), k = GUNS.magistrate.length / (b0.max[2] - b0.min[2]);
  scaleAll(all, k);
  ops.push({op: 'scale', why: 'the compact starter pistol scaled up uniformly into a large-frame hand cannon at a real .50 AE pistol\'s length', factor: r6(k), lengthM: GUNS.magistrate.length});
  const markers = Object.fromEntries(['Grip', 'Muzzle', 'Sight', 'Eject'].map(n => [n, src.markers[n].map(v => v * k)]));
  const {w, h} = await baseColorTexels(src);
  const um = uvMask(all, slideTris, frameTris, w, h, 4);
  ops.push({op: 'uvMask', why: 'the slide\'s own texels: its triangles rasterised in UV space (frame first, the slide over it), dilated 4 px into the gutters', ...um.rec});
  const maps = await gradedMaps(src, GRADE_MAGISTRATE, um.mask);
  return finish(GUNS.magistrate, {meshes: [{node: 'magistrate', prims: [{mesh: all, mat: 'main'}]}], materials: {main: {src, ...maps}}, markers, ops, sources: [src],
    markerNotes: 'the starter pistol\'s own Grip / Muzzle / Sight / Eject markers, scaled with it'});
}

async function buildBarrage() {
  const ow = await loadSource('overwatch'), stub = await loadSource('stub'), can = await loadSource('can556');
  const ops = [];
  let body = ow.meshes.overwatch;
  if (SHOW_ISLANDS) { showIslands('overwatch body', body); showIslands('stub body', stub.meshes.stub); showIslands('can', can.meshes['ammo-556-t25']); }
  // 1. the scope, its rings and ring screws: whole islands above the receiver rail (y >= 0.042)
  const scope = pickIslands(body, {box: {min: [-0.045, 0.042, -0.06], max: [0.045, 0.13, 0.26]}, expect: {islands: 7, tris: 3610}}, 'overwatch scope');
  body = without(body, scope.tris);
  ops.push({op: 'drop', why: 'the Overwatch\'s scope removed (an LMG, not a sniper rifle): the scope, its two rings and their screws', ...scope.rec});
  // 2. the heavy barrel: the barrel island (z -0.525 .. 0.0385, through the handguard) thickened across its axis ahead of the handguard
  const barrel = pickIslands(body, {box: {min: [-0.03, 0, -0.53], max: [0.02, 0.04, 0.04]}, expect: {islands: 1, tris: 861}}, 'overwatch barrel');
  const bv = new Set(barrel.tris.flatMap(t => triOf(body, t)));
  const ax = [ow.markers.Muzzle[0], ow.markers.Muzzle[1]];
  const HEAVY = 1.5, RAMP = [-0.3, -0.2];
  const kAt = z => 1 + (HEAVY - 1) * (1 - smoothstep(RAMP[0], RAMP[1], z));
  xform(body, (p, v) => (bv.has(v) ? [ax[0] + (p[0] - ax[0]) * kAt(p[2]), ax[1] + (p[1] - ax[1]) * kAt(p[2]), p[2]] : p),
    (n, v) => (bv.has(v) ? [n[0] / kAt(body.P[3 * v + 2]), n[1] / kAt(body.P[3 * v + 2]), n[2]] : n));
  ops.push({op: 'scaleXY', why: 'a heavy LMG barrel: the barrel island\'s cross-section scaled about its own axis ahead of the handguard', ...barrel.rec, axis: ax.map(r5),
    axisRule: 'the bore axis: the x / y of the Overwatch\'s own Muzzle marker (the centre of its muzzle face)',
    factor: HEAVY, ramp: {fullAtZBelow: RAMP[0], noneAtZAbove: RAMP[1], rule: 'per vertex: factor 1.5 ahead of z -0.3, easing (smoothstep) to 1 at z -0.2; the tube is one span from its front ring (z -0.465) to its rear ring inside the receiver (z 0.0385, unscaled), so the visible barrel ahead of the handguard is x1.4 - 1.5 and the receiver untouched'}});
  // 3. the red-dot sight: the Stub's own islands (the sight + its six mount knobs), set on the Overwatch's receiver rail
  let sight = stub.meshes.stub;
  const sp = pickIslands(sight, {box: {min: [-0.03, 0.08, -0.075], max: [0.03, 0.14, 0.003]}, expect: {islands: 7, tris: 2201}}, 'stub red-dot');
  sight = sub(sight, sp.tris);
  const sb = bounds(sight);
  const RAIL_Z = [0.1, 0.13, 0.16], railX = -0.007;
  const railTop = Math.max(...RAIL_Z.map(z => { const hy = rayHits(body, 1, [railX, z]); if (!hy.length) fail(`no rail under the sight at z ${z}`); return hy[hy.length - 1]; }));
  const SIGHT_Z = 0.12, SINK = 0.0005;
  const dS = [railX - (sb.min[0] + sb.max[0]) / 2, railTop - SINK - sb.min[1], SIGHT_Z - (sb.min[2] + sb.max[2]) / 2];
  translate(sight, dS);
  ops.push({op: 'kitbash', why: 'a red-dot sight on the receiver rail (the scope is gone): the Stub\'s own sight islands, moved rigidly', source: 'stub', ...sp.rec, by: dS.map(r5),
    rail: {x: railX, topY: r5(railTop), probes: RAIL_Z, rule: 'the top hit of a ray along Y through the rail at x -0.007 (the Overwatch\'s sight line) at each probe z; the sight\'s base set on the highest, sunk 0.5 mm'}});
  // 4. the feed box: the 5.56 can, a quarter turn (its stencilled faces to the gun's sides), scaled, its top centre at the magazine well
  //    (moved 26.5 mm forward so its rear stays ahead of the trigger guard, where the magazine's rear was); the Overwatch's own magazine
  //    is dropped. Scale 0.7: a 100-round box ~0.115 m long and ~0.12 m deep, its bottom level with the grip's
  const feed = can.meshes['ammo-556-t25'];
  if (!ow.pivots.Magazine) fail('the Overwatch has no Magazine node');
  const CAN = {scale: 0.7, topSink: 0.01, well: ow.pivots.Magazine, forward: 0.0265};
  xform(feed, p => [p[2], p[1], -p[0]], n => [n[2], n[1], -n[0]]);
  scaleAll(feed, CAN.scale);
  const fb = bounds(feed);
  const top = [CAN.well[0], CAN.well[1] + CAN.topSink, CAN.well[2] - CAN.forward];
  translate(feed, [top[0] - (fb.min[0] + fb.max[0]) / 2, top[1] - fb.max[1], top[2] - (fb.min[2] + fb.max[2]) / 2]);
  ops.push({op: 'kitbash', why: 'the 100-round feed box under the receiver (the Magazine part: it drops on a reload)', source: 'can556',
    transform: {rotation: 'a quarter turn about Y: (x, y, z) -> (z, y, -x) (its stencilled +Z / -Z faces to the gun\'s right / left)', scale: CAN.scale, topCentre: top.map(r5),
      rule: `top centre at the Overwatch's magazine well (its Magazine node's pivot ${JSON.stringify(CAN.well.map(r5))}) raised ${CAN.topSink} m into the receiver and moved ${CAN.forward} m forward (clear of the trigger guard)`},
    droppedMagazine: {triangles: triCount(ow.meshes.Magazine), why: 'the Overwatch\'s own 10-round magazine (the feed box replaces it)'}});
  // 5. assemble, scale to the LMG's length, centre
  const sightMarker = stub.markers.Sight.map((v, k) => v + dS[k]);
  const parts = {body, sight, feed};
  const allB = bounds(merge(body, sight, feed)), k = GUNS.barrage.length / (allB.max[2] - allB.min[2]);
  for (const m of Object.values(parts)) scaleAll(m, k);
  ops.push({op: 'scale', why: 'uniform scale to the LMG\'s overall length', factor: r6(k), lengthM: GUNS.barrage.length});
  const markers = {Grip: ow.markers.Grip, Muzzle: ow.markers.Muzzle, Sight: sightMarker, Eject: ow.markers.Eject};
  for (const n of Object.keys(markers)) markers[n] = markers[n].map(v => v * k);
  const pivot = top.map(v => v * k);
  const maps = {main: {src: ow, ...await gradedMaps(ow, GRADE_BARRAGE, null)}, sight: {src: stub, ...await downsizedMaps(stub, {baseColor: 1024, metallicRoughness: 512, normal: 512})}, feed: {src: can, ...await keptMaps(can)}};
  return finish(GUNS.barrage, {meshes: [{node: 'barrage', prims: [{mesh: body, mat: 'main'}, {mesh: sight, mat: 'sight'}]}, {node: 'Magazine', pivot, prims: [{mesh: feed, mat: 'feed'}]}],
    materials: maps, markers, ops, sources: [ow, stub, can],
    markerNotes: 'Grip / Muzzle / Eject = the Overwatch\'s own markers (the barrel\'s axis is kept when it is thickened); Sight = the Stub\'s sight marker moved with its sight; all scaled with the gun'});
}

function showIslands(what, m) {
  const list = islands({P: m.P, I: m.I});
  console.log(`${what}: ${list.length} islands`);
  for (const o of list.slice(0, 40)) console.log(`   ${String(o.tris.length).padStart(6)}  min ${o.min.map(r4).join(', ')}  max ${o.max.map(r4).join(', ')}`);
}

// =========================================================================================================================================
// Maps

async function encode(raw, w, h, px, slot) {
  return sharp(raw, {raw: {width: w, height: h, channels: 3}}).resize(px, px, {fit: 'fill', kernel: 'lanczos3'}).jpeg(JPEG[slot]).toBuffer();
}
/** The source's maps for the held gun's budget: base colour graded (on the mask, else all) at 2048; MR / normal kept or downsized to 1024. */
async function gradedMaps(src, G, mask) {
  const {data, w, h} = await baseColorTexels(src);
  const g = gradeMap(data, w, h, G, mask);
  const out = {images: {}, recs: []};
  out.images.baseColor = await encode(g.rgb, w, h, TEX.baseColor, 'baseColor');
  out.recs.push({slot: 'baseColor', source: mapRec(src.maps.baseColor), ...imgRec(out.images.baseColor, TEX.baseColor),
    grade: {space: 'OKLab', target: {L: G.L, a: G.a, b: G.b}, contrast: G.contrast, variation: G.variation, shadow: G.shadow, finish: G.note, ...(mask ? {masked: true} : {}), ...g.stats},
    note: `the source map decoded, graded per texel (${G.note}), ${w === TEX.baseColor ? 're-encoded' : `resized ${w} -> ${TEX.baseColor} (sharp lanczos3) and encoded`} as JPEG q${JPEG.baseColor.quality} 4:4:4`});
  for (const slot of ['metallicRoughness', 'normal']) {
    const m = src.maps[slot];
    if (m.size[0] === TEX[slot] && m.mime === 'image/jpeg') { out.images[slot] = m.bytes; out.recs.push({slot, source: mapRec(m), ...imgRec(m.bytes, TEX[slot]), note: 'the source map kept byte for byte'}); continue; }
    const {data: d, info} = await sharp(m.bytes).removeAlpha().raw().toBuffer({resolveWithObject: true});
    out.images[slot] = await encode(d, info.width, info.height, TEX[slot], slot);
    out.recs.push({slot, source: mapRec(m), ...imgRec(out.images[slot], TEX[slot]), note: `the source map downsized ${info.width} -> ${TEX[slot]} (sharp lanczos3, JPEG q${JPEG[slot].quality} 4:4:4)`});
  }
  return {...out, sampler: src.maps.baseColor.sampler};
}
async function downsizedMaps(src, px) {
  const out = {images: {}, recs: []};
  for (const slot of SLOTS) {
    const m = src.maps[slot], {data, info} = await sharp(m.bytes).removeAlpha().raw().toBuffer({resolveWithObject: true});
    out.images[slot] = await encode(data, info.width, info.height, px[slot], slot);
    out.recs.push({slot, source: mapRec(m), ...imgRec(out.images[slot], px[slot]), note: `the source map downsized ${info.width} -> ${px[slot]} (sharp lanczos3, JPEG q${JPEG[slot].quality} 4:4:4): the sight is a small part`});
  }
  return {...out, sampler: src.maps.baseColor.sampler};
}
async function keptMaps(src) {
  const out = {images: {}, recs: []};
  for (const slot of SLOTS) { const m = src.maps[slot]; out.images[slot] = m.bytes; out.recs.push({slot, source: mapRec(m), ...imgRec(m.bytes, m.size[0]), note: 'the source map kept byte for byte'}); }
  return {...out, sampler: src.maps.baseColor.sampler};
}
const mapRec = m => ({size: m.size, mime: m.mime, bytes: m.bytes.length, sha256: sha(m.bytes)});
const imgRec = (b, px) => ({size: [px, px], mime: 'image/jpeg', bytes: b.length, sha256: sha(b)});

// =========================================================================================================================================
// Output: centre, write the GLB, verify it, provenance

async function finish(W, a) {
  // centre the bounding box (every node) on the origin
  const ball = bounds(merge(...a.meshes.flatMap(n => n.prims.map(p => p.mesh))));
  const c = [0, 1, 2].map(k => (ball.min[k] + ball.max[k]) / 2);
  const neg = c.map(v => -v);
  for (const n of a.meshes) for (const p of n.prims) translate(p.mesh, neg);
  const markers = Object.fromEntries(Object.entries(a.markers).map(([k, v]) => [k, v.map((x, i) => r5(x - c[i]))]));
  for (const n of a.meshes) if (n.pivot) n.pivot = n.pivot.map((x, i) => r5(x - c[i]));
  a.ops.push({op: 'centre', why: 'the bounding box (all nodes) centred on the origin', by: neg.map(r5)});

  const doc = new Document();
  const buf = doc.createBuffer();
  const mats = {};
  for (const [key, mm] of Object.entries(a.materials)) {
    const t = Object.fromEntries(SLOTS.map(slot => [slot, doc.createTexture(`weapon-${W.id}-${key}-${slot}`).setImage(new Uint8Array(mm.images[slot])).setMimeType('image/jpeg')]));
    const sm = mm.src.material;
    const mat = doc.createMaterial(`weapon-${W.id}-${key}`).setBaseColorFactor(sm.baseColorFactor).setMetallicFactor(sm.metallicFactor).setRoughnessFactor(sm.roughnessFactor)
      .setEmissiveFactor(sm.emissiveFactor).setDoubleSided(sm.doubleSided).setAlphaMode('OPAQUE')
      .setBaseColorTexture(t.baseColor).setMetallicRoughnessTexture(t.metallicRoughness).setNormalTexture(t.normal).setNormalScale(sm.normalScale);
    for (const [slot, info] of [['baseColor', mat.getBaseColorTextureInfo()], ['metallicRoughness', mat.getMetallicRoughnessTextureInfo()], ['normal', mat.getNormalTextureInfo()]]) {
      const s = mm.src.maps[slot].sampler;
      info.setWrapS(s.wrapS).setWrapT(s.wrapT); if (s.magFilter != null) info.setMagFilter(s.magFilter); if (s.minFilter != null) info.setMinFilter(s.minFilter);
    }
    mats[key] = mat;
  }
  const scene = doc.createScene(`weapon-${W.id}`);
  doc.getRoot().setDefaultScene(scene);
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  let tris = 0;
  for (const n of a.meshes) {
    const mesh = doc.createMesh(n.node), origin = n.pivot ?? [0, 0, 0];
    for (const p of n.prims) {
      const m = p.mesh, P = Float32Array.from(m.P.map((v, i) => v - origin[i % 3]));
      const prim = doc.createPrimitive().setMaterial(mats[p.mat]).setAttribute('POSITION', acc('VEC3', P)).setAttribute('NORMAL', acc('VEC3', Float32Array.from(m.N)))
        .setAttribute('TEXCOORD_0', acc('VEC2', Float32Array.from(m.UV))).setIndices(acc('SCALAR', P.length / 3 < 65536 ? Uint16Array.from(m.I) : Uint32Array.from(m.I)));
      mesh.addPrimitive(prim);
      tris += m.I.length / 3;
    }
    const node = doc.createNode(n.node).setMesh(mesh);
    if (n.pivot) node.setTranslation(n.pivot);
    scene.addChild(node);
  }
  for (const [name, p] of Object.entries(markers)) scene.addChild(doc.createNode(name).setTranslation(p));
  doc.getRoot().getAsset().generator = `Terminal State ${SELF} (glTF-Transform)`;
  const glb = Buffer.from(await io.writeBinary(doc));
  const json = glb.subarray(20, 20 + glb.readUInt32LE(12)).toString();
  if (/https?:|Signature|X-Amz|token|reference\/|\.cache/i.test(json)) fail(`${W.id}: URL / token / private path inside the glTF JSON`);

  // verify the written bytes + measure on them
  const chk = (await io.readBinary(new Uint8Array(glb))).getRoot();
  if (chk.listMaterials().length !== Object.keys(a.materials).length || chk.listTextures().length !== 3 * Object.keys(a.materials).length) fail(`${W.id}: materials / maps`);
  const all = {min: [INF, INF, INF], max: [-INF, -INF, -INF]};
  let verts = 0;
  const partNames = [];
  for (const node of chk.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    if (node.getName() !== W.id) partNames.push(node.getName());
    const M = node.getWorldMatrix(), v = [0, 0, 0];
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      verts += pos.getCount();
      for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, v); for (let k = 0; k < 3; k++) { const q = v[k] + M[12 + k]; all.min[k] = Math.min(all.min[k], q); all.max[k] = Math.max(all.max[k], q); } }
    }
  }
  const dims = [0, 1, 2].map(k => r4(all.max[k] - all.min[k]));
  if (Math.abs(dims[2] - W.length) > 2e-4) fail(`${W.id}: written length ${dims[2]} != ${W.length}`);
  for (let k = 0; k < 3; k++) if (Math.abs(all.min[k] + all.max[k]) > 2e-4) fail(`${W.id}: not centred on axis ${k}`);
  for (const name of ['Grip', 'Muzzle', 'Sight', 'Eject']) if (!chk.listNodes().some(n => n.getName() === name && !n.getMesh())) fail(`${W.id}: marker ${name} missing`);
  if (Math.abs(markers.Muzzle[2] - all.min[2]) > 0.006) fail(`${W.id}: the Muzzle (${markers.Muzzle[2]}) is not at the front (${all.min[2]})`);
  const outBounds = {min: all.min.map(r4), max: all.max.map(r4)};
  console.log(`${W.id}: ${tris} tris, ${verts} verts, dims ${dims.join(' x ')} m, ${glb.length} B; parts [${partNames.join(', ')}]; markers ${Object.entries(markers).map(([k, v]) => `${k} ${v.join(',')}`).join(' | ')}`);

  const url = `assets/models/weapon-${W.id}.glb`, provRel = `assets/derivatives/weapon-${W.id}.json`;
  const prov = {
    schema: 'terminal-state-derivative-v1', id: `weapon-${W.id}`, itemId: W.id, name: W.name, kind: 'gun', family: W.family, role: W.role, task: TASK,
    route: 'processing only: approved models already in the repository, cut / moved / scaled / kitbashed with recorded exact operations, their own maps kept (copied, downsized / re-encoded, or colour graded); no generation, re-texture, projection or new art',
    whyNoNewModel: 'no new model exists for this task: Meshy generation was unavailable in the task session (a permission block; nothing billed) and Codex design images of the long guns were stopped by Codex\'s output-stage safety checks',
    sources: a.sources.map(s => ({file: `game/public/${SOURCES[s.key].file}`, sha256: SOURCES[s.key].sha256, bytes: SOURCES[s.key].bytes, provenance: SOURCES[s.key].provenance, what: SOURCES[s.key].what})),
    processing: {frame: 'the sources are already in the game\'s held-weapon frame (metres, +Y up, muzzle -Z, right +X; the pistol and the can through their node transforms)', ops: a.ops, markerNotes: a.markerNotes},
    output: {url, file: `game/public/${url}`, bytes: glb.length, sha256: sha(glb), triangles: tris, vertices: verts, dims, bounds: outBounds,
      nodes: {body: W.id, parts: partNames, markers: Object.keys(markers)}, markers, ...(partNames.length ? {pivots: Object.fromEntries(a.meshes.filter(n => n.pivot).map(n => [n.node, n.pivot]))} : {})},
    textures: Object.fromEntries(Object.entries(a.materials).map(([k, mm]) => [k, {source: mm.src.key, maps: mm.recs}])),
    texturePolicy: 'each part keeps its source model\'s own PBR maps slot for slot (base colour / metallic-roughness / normal); a base colour map is only colour graded (a recorded per-texel OKLab grade) where the derivative must not read as its source; cut openings sample one existing texel; nothing is painted, projected or generated',
    convention: 'metres at real size, +Y up, muzzle toward -Z, the right side +X; bounding box centred on the origin; empty marker nodes Grip / Muzzle / Sight / Eject; a part node is translated to its pivot (Magazine: the top centre of the feed box)',
    licence: 'inherits its sources\' caveats (see their provenance files): AI-generated / user-supplied prototype assets, no blanket licence or commercial clearance implied',
    rebuild: `node ${SELF}`,
  };
  const provBytes = Buffer.from(JSON.stringify(prov, null, 1) + '\n');
  const hit = provBytes.toString().match(/.{0,60}(https?:|Signature|X-Amz|Key-Pair|token=|reference\/|\/workspace|\.cache\/|_texture\.glb).{0,20}/i);
  if (hit) fail(`URL / token / private path in the public provenance: ...${hit[0]}...`);
  return {W, glb, url, provRel, provBytes, dims, bounds: outBounds, tris, markers, parts: partNames};
}

// =========================================================================================================================================

const builders = {barrage: buildBarrage, breacher: buildBreacher, magistrate: buildMagistrate};
const order = ['barrage', 'breacher', 'magistrate'];
if (ONLY && !DRY) fail('--only needs --dry-run (the registry lists all three)');
const results = [];
for (const id of order) if (!ONLY || ONLY === id) results.push(await builders[id]());

const vec = v => `[${v.map(x => String(r5(x))).join(', ')}]`;
const registry = `// GENERATED by ${SELF} (task ${TASK}, lane ARMS) — do not edit.
// The Military Base's three base-only guns (items/militaryBaseIds.ts), built by DETERMINISTIC PROCESSING of approved models already in the
// repository (no new model was generated): the Barrage = the Overwatch without its scope, a heavy barrel, the Stub's red-dot sight and the
// 5.56 ammo can as its feed box ('Magazine'); the Breacher = the Thresher with its stock removed, its handguard and magazine shortened; the
// Magistrate = the starter pistol scaled up into a large-frame hand cannon with a satin-steel slide. Each keeps its sources' own PBR maps
// (copied, downsized or colour graded). Provenance in assets/derivatives/weapon-<id>.json. The held-weapon convention of the weapon-variety
// models (metres, +Y up, muzzle toward -Z, the right side +X, bounding box centred on the origin; empty marker nodes Grip / Muzzle / Sight /
// Eject in the GLB); \`parts\` = named movable mesh nodes ('Magazine': pivot = the feed box's top centre, the well), as weapons/gunParts.ts
// reads them.
import type {BaseWeaponId} from '../items/militaryBaseIds';

export interface BaseArmsModel {
  itemId: BaseWeaponId;
  kind: 'gun';
  url: string;
  /** Overall length along Z (m). */
  length: number;
  bounds: {min: readonly [number, number, number]; max: readonly [number, number, number]};
  tris: number;
  /** Marker positions in the model frame (the same empty nodes exist in the GLB). */
  markers: Readonly<Record<string, readonly [number, number, number]>>;
  /** Named movable part nodes (empty when the model has none). */
  parts: readonly string[];
}

export const BASE_ARMS_MODELS: Readonly<Partial<Record<BaseWeaponId, BaseArmsModel>>> = {
${results.map(r => `  ${r.W.id}: {
    itemId: '${r.W.id}', kind: 'gun', url: '${r.url}', length: ${r.dims[2]},
    bounds: {min: ${vec(r.bounds.min)}, max: ${vec(r.bounds.max)}}, tris: ${r.tris},
    markers: {${Object.entries(r.markers).map(([k, v]) => `${k}: ${vec(v)}`).join(', ')}},
    parts: [${r.parts.map(p => `'${p}'`).join(', ')}],
  },`).join('\n')}
};
`;

const credSection = [CREDITS_BEGIN, '## The Military Base guns (Barrage, Breacher, Magistrate)', '',
  `Task ${TASK}. No new model was generated: each gun is built by deterministic processing (exact cuts, moves, uniform scales, a kitbash of whole islands, planar caps that sample one existing texel, and a recorded OKLab colour grade of a base colour map) of approved models that already ship in this repository, keeping their own PBR maps. They inherit their sources' notices and caveats (AI-generated / user-supplied prototype assets; no licence or commercial clearance implied).`, '',
  ...results.map(r => `- \`${r.url}\` — the ${r.W.name}; from ${[...new Set(JSON.parse(r.provBytes.toString()).sources.map(s => `\`${s.file.replace('game/public/', '')}\``))].join(', ')}; runtime derivative by \`${SELF}\` (provenance: \`${r.provRel}\`).`),
  CREDITS_END].join('\n');

const written = new Map(results.flatMap(r => [[r.url, r.glb], [r.provRel, r.provBytes]]));
if (DRY) {
  fs.mkdirSync(DRY, {recursive: true});
  for (const [rel, b] of written) fs.writeFileSync(path.join(DRY, path.basename(rel)), b);
  fs.writeFileSync(path.join(DRY, path.basename(REG)), registry);
  fs.writeFileSync(path.join(DRY, 'CREDITS-section.md'), credSection + '\n');
  console.log(`dry run: ${written.size} files (${[...written.values()].reduce((t, b) => t + b.length, 0)} B) + registry preview written to ${DRY}`);
  process.exit(0);
}
const allowRaw = fs.readFileSync(ALLOW, 'utf8');
const allow = JSON.parse(allowRaw);
if (JSON.stringify(allow, null, 2) + '\n' !== allowRaw) fail('public-inputs.json formatting differs from JSON.stringify(_, null, 2); refusing to rewrite');
const credSrc = fs.readFileSync(CREDITS, 'utf8');
const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const credRe = new RegExp(`${esc(CREDITS_BEGIN)}[\\s\\S]*?${esc(CREDITS_END)}`);
const credOut = credRe.test(credSrc) ? credSrc.replace(credRe, credSection) : `${credSrc.replace(/\n*$/, '')}\n\n${credSection}\n`;
written.set('assets/CREDITS.md', Buffer.from(credOut));
const othersBefore = JSON.stringify(allow.files.filter(f => !written.has(f.path)));
for (const [rel, b] of written) fs.writeFileSync(path.join(PUB, rel), b);
fs.writeFileSync(REG, registry);
allow.files = [...allow.files.filter(f => !written.has(f.path)), ...[...written].map(([p, b]) => ({path: p, bytes: b.length, sha256: sha(b)}))]
  .sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
if (JSON.stringify(allow.files.filter(f => !written.has(f.path))) !== othersBefore) fail('another allowlist entry changed');
fs.writeFileSync(ALLOW, JSON.stringify(allow, null, 2) + '\n');
console.log(`wrote ${written.size} public files (${[...written.values()].reduce((t, b) => t + b.length, 0)} B) + ${path.relative(root, REG)} + public-inputs.json (its own entries + CREDITS.md)`);
