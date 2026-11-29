// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): THE WHEELED AMMO CRATE's LOOK — world/ammoCrateLook.ts, composed by
// world/trainEquipmentModel.ts for the 'ammo-crate' kind. Task studio-surface-military-base-meshy-auth-recovery-20261128-235333-01 (user:
// "re-work any hand made items"): the crate is the accepted MESHY model (game/public/assets/models/train-ammo-crate.glb, cooked by
// tools/asset-pipeline/props/build-ammo-crate.mjs; its own PBR maps kept), on the unchanged hand truck. Checked here:
//  - the asset: the registry, the provenance (hash-only: no prompt / URL / private path), CREDITS and the release allowlist bind the
//    exact bytes; the model is in the car's catalogue (every station that parks the train) and the district cargo's (a Surface district),
//    shared (no level-only rule); the maps are the three Meshy channels, re-encoded at the registry's sizes;
//  - the cooked model: two nodes (body / lid on its hinge), the registry's triangles and bounds; the lid is the shells above the seam;
//    nothing loose in the open cavity (prop rule 4);
//  - on the truck: inside the dolly's 0.36 m footprint shut and open; its floor RESTS on the nose plate (within a millimetre of the
//    plate's top over its whole area: the support contact); under the handle; its latched front (+Z) away from the handle; the aim box is
//    the crate; and above the plate it CLEARS the cooked hand-truck model — no crate triangle within 1 mm of a truck triangle (exact
//    triangle-pair distance), shut, half open and open;
//  - the view: with the model, the crate on the plate where the cook measured it, its own lid node opening on the chest's lid seam, the
//    dark liner in the cavity, clones sharing geometry / materials; WITHOUT it (Node, a failed fetch) the measured stand-in box, never a
//    crash, rebuilt in place when the model arrives; a scene without the lid node is drawn shut.
import {beforeAll, describe, expect, it} from 'vitest';
import * as THREE from 'three';
import path from 'node:path';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {GLTFLoader, type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {installCanvasShim} from './helpers/canvas2d';
import {AMMO_CRATE_MEASURED, AMMO_CRATE_MODEL} from '../src/assets/ammoCrate.generated';
import {AMMO_CRATE_BOUNDS, AMMO_CRATE_LOOK, AMMO_CRATE_MODEL_KEY, ammoCrateLinerMaterial, buildAmmoCrate} from '../src/world/ammoCrateLook';
import {CART_LOOK} from '../src/world/fuelCartModel';
import {EQUIPMENT} from '../src/craft/equipment';
import {EquipmentLook, equipmentBox, equipmentModelKey, isCrateLoad, poseEquipmentLid} from '../src/world/trainEquipmentModel';
import {PLAYER_TRAIN_MODEL_FILES} from '../src/world/playerTrain';
import {cargoModelKeys} from '../src/world/surface/cargo';
import {levelOfAsset} from '../src/assets/levelAssets';
import {P7_MODELS} from '../src/gen/props07.catalog';

installCanvasShim(false);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pub = (rel: string) => path.join(ROOT, 'game/public', rel);
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const DEF = EQUIPMENT['ammo-crate'];
const L = AMMO_CRATE_LOOK, M = AMMO_CRATE_MEASURED;
const PROV = 'assets/derivatives/train-ammo-crate.json';
type V3 = [number, number, number];
type Tri = [V3, V3, V3];

// ---------------------------------------------------------------------------------------------------------------------
// Exact triangle-pair distance (0 when they meet): the largest projection gap over a complete set of candidate directions — both
// normals, the nine edge x edge crosses, every vertex -> closest point of the other's edges, every vertex pair (the closest features of
// two triangles are one of face-vertex, edge-edge, vertex-edge, vertex-vertex). Any unit gap is a lower bound; the best is the distance.
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function closestOnSeg(p: V3, a: V3, b: V3): V3 {
  const d = sub(b, a), l = dot(d, d), t = l > 1e-18 ? Math.max(0, Math.min(1, dot(sub(p, a), d) / l)) : 0;
  return [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
}
function gap(A: Tri, B: Tri): number {
  const axes: V3[] = [];
  const eA = [0, 1, 2].map(i => sub(A[(i + 1) % 3], A[i])), eB = [0, 1, 2].map(i => sub(B[(i + 1) % 3], B[i]));
  axes.push(cross(eA[0], eA[1]), cross(eB[0], eB[1]));
  for (const a of eA) for (const b of eB) axes.push(cross(a, b));
  for (const [P, Q] of [[A, B], [B, A]] as const) for (const p of P) for (let i = 0; i < 3; i++) axes.push(sub(p, closestOnSeg(p, Q[i], Q[(i + 1) % 3])));
  for (const p of A) for (const q of B) axes.push(sub(p, q));
  let best = 0;
  for (const ax of axes) {
    const l = Math.hypot(ax[0], ax[1], ax[2]);
    if (l < 1e-12) continue;
    const u: V3 = [ax[0] / l, ax[1] / l, ax[2] / l];
    const pa = A.map(p => dot(p, u)), pb = B.map(p => dot(p, u));
    best = Math.max(best, Math.min(...pb) - Math.max(...pa), Math.min(...pa) - Math.max(...pb));
  }
  return best;
}

/** Every height where the vertical line at (x, z) crosses a triangle of `tris`. */
function vHits(tris: Tri[], x: number, z: number): number[] {
  const out: number[] = [];
  for (const [a, b, d] of tris) {
    const den = (b[2] - d[2]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[2] - d[2]);
    if (Math.abs(den) < 1e-14) continue;
    const w0 = ((b[2] - d[2]) * (x - d[0]) + (d[0] - b[0]) * (z - d[2])) / den, w1 = ((d[2] - a[2]) * (x - d[0]) + (a[0] - d[0]) * (z - d[2])) / den, w2 = 1 - w0 - w1;
    if (w0 >= -1e-9 && w1 >= -1e-9 && w2 >= -1e-9) out.push(w0 * a[1] + w1 * b[1] + w2 * d[1]);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// The models

let truck: Tri[] = [];
let crate: {tris: Tri[]; lid: boolean[]; names: string[]} = {tris: [], lid: [], names: []};
let scene: THREE.Object3D;

/** A GLB as three.js loads it, its textures dropped (Node has no image decoder). */
async function loadStripped(url: string): Promise<GLTF> {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(pub(url));
  for (const t of doc.getRoot().listTextures()) t.dispose();
  const bin = await io.writeBinary(doc);
  return new Promise<GLTF>((res, rej) => new GLTFLoader().parse(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer, '', res, rej));
}

beforeAll(async () => {
  const sc = await import(pathToFileURL(path.join(ROOT, 'tools/asset-pipeline/props/scale-check.mjs')).href);
  const t = await sc.loadModel(pub(P7_MODELS.handTruck.url));
  // the hand truck as buildTruckBody places it: at CART_LOOK.truckZ in the dolly frame
  truck = (t.tris as {p: V3[]}[]).map(q => q.p.map(p => [p[0], p[1], p[2] + CART_LOOK.truckZ] as V3) as Tri);
  const c = await sc.loadModel(pub(AMMO_CRATE_MODEL.url));
  for (const q of c.tris as {p: V3[]; name: string}[]) { crate.tris.push(q.p.map(p => [...p] as V3) as Tri); crate.lid.push(q.name.startsWith('ammo-crate-lid')); crate.names.push(q.name); }
  scene = (await loadStripped(AMMO_CRATE_MODEL.url)).scene;
}, 120_000);

/** The crate's triangles in the DOLLY frame (as the view places it), the lid at `open` rad (0 shut; rotation.x = -open). */
function mounted(open: number): Tri[] {
  const c = Math.cos(-open), s = Math.sin(-open), H = L.hinge;
  return crate.tris.map((t, i) => t.map(p => {
    let [x, y, z] = p;
    if (crate.lid[i]) { const hy = y - H.y, hz = z - H.z; y = H.y + hy * c - hz * s; z = H.z + hy * s + hz * c; }
    return [x, y + L.y, z + L.z] as V3;
  }) as Tri);
}

/** The smallest crate <-> truck triangle distance (m) and where, the lid at `open`: candidates by a 2 cm grid of the truck's boxes. */
function clearance(open: number, against: Tri[]): {min: number; at: V3 | null; pairs: number} {
  const C = 0.02, key = (i: number, j: number, k: number) => `${i},${j},${k}`, grid = new Map<string, number[]>();
  const box = (t: Tri) => [0, 1, 2].map(k => [Math.min(t[0][k], t[1][k], t[2][k]), Math.max(t[0][k], t[1][k], t[2][k])]);
  against.forEach((t, n) => {
    const b = box(t);
    for (let i = Math.floor(b[0][0] / C); i <= Math.floor(b[0][1] / C); i++) for (let j = Math.floor(b[1][0] / C); j <= Math.floor(b[1][1] / C); j++)
      for (let k = Math.floor(b[2][0] / C); k <= Math.floor(b[2][1] / C); k++) { const g = grid.get(key(i, j, k)); if (g) g.push(n); else grid.set(key(i, j, k), [n]); }
  });
  let min = Infinity, at: V3 | null = null, pairs = 0;
  const R = 0.01; // (pairs within 1 cm are measured exactly; farther ones are clear by more than that)
  for (const t of mounted(open)) {
    const b = box(t), seen = new Set<number>();
    for (let i = Math.floor((b[0][0] - R) / C); i <= Math.floor((b[0][1] + R) / C); i++) for (let j = Math.floor((b[1][0] - R) / C); j <= Math.floor((b[1][1] + R) / C); j++)
      for (let k = Math.floor((b[2][0] - R) / C); k <= Math.floor((b[2][1] + R) / C); k++) for (const n of grid.get(key(i, j, k)) ?? []) {
        if (seen.has(n)) continue;
        seen.add(n);
        const u = against[n], ub = box(u);
        if ([0, 1, 2].some(q => ub[q][0] > b[q][1] + R || ub[q][1] < b[q][0] - R)) continue;
        pairs++;
        const d = gap(t, u);
        if (d < min) { min = d; at = t[0]; }
      }
  }
  return {min, at, pairs};
}

// ---------------------------------------------------------------------------------------------------------------------

describe('the wheeled ammo crate asset (the accepted Meshy model, its own maps kept)', () => {
  it('registry, provenance (hash-only), CREDITS and the release allowlist bind the exact bytes; shared by the car and the district cargo', () => {
    const glb = readFileSync(pub(AMMO_CRATE_MODEL.url)), side = readFileSync(pub(PROV)), credits = readFileSync(pub('assets/CREDITS.md'));
    expect(AMMO_CRATE_MODEL).toMatchObject({key: 'train-ammo-crate', url: 'assets/models/train-ammo-crate.glb', bytes: glb.length});
    const prov = JSON.parse(side.toString());
    expect(prov).toMatchObject({schema: 'terminal-state-derivative-v1', id: 'train-ammo-crate', accepted: true, approval: {reservation: 'R003'}});
    expect(prov.output).toMatchObject({url: AMMO_CRATE_MODEL.url, bytes: glb.length, sha256: sha(glb), triangles: AMMO_CRATE_MODEL.tris});
    expect(prov.output.dims).toEqual([...AMMO_CRATE_MODEL.dims]);
    expect(prov.measured).toEqual(JSON.parse(JSON.stringify(M)));
    expect(prov.route).toMatch(/Codex .*INITIAL.*-> Meshy T2\.5 image-to-3D.*own PBR maps kept/);
    expect(prov.texturePolicy).toMatch(/no reprojection \/ retexture \/ repaint/);
    expect(prov.source.sha256).toBe('7ab5c3f771af9d6a76b0d5624f460ce752e282badf12e86d0d3e18d1abea2aad');
    expect(prov.source.triangles).toBe(AMMO_CRATE_MODEL.tris); // (no simplification: every raw triangle kept)
    expect(JSON.stringify(prov)).not.toMatch(/https?:|Signature|X-Amz|token=|\/workspaces\/|\/home\/|prompt/i);
    const truckBytes = readFileSync(pub(P7_MODELS.handTruck.url));
    expect(prov.handTruck).toMatchObject({url: P7_MODELS.handTruck.url, sha256: sha(truckBytes), bytes: truckBytes.length, dollyFrame: {plateTop: CART_LOOK.plateTop, footprintRadius: DEF.radius}});
    expect(prov.handTruck.dollyFrame.truckZ).toBeCloseTo(CART_LOOK.truckZ, 6);
    // CREDITS: the marked section names the file, the route, the prototype licensing caveat
    const cr = credits.toString(), s0 = cr.indexOf('<!-- BEGIN train-ammo-crate-20261129'), s1 = cr.indexOf('<!-- END train-ammo-crate-20261129 -->');
    expect(s0).toBeGreaterThan(0);
    expect(s1).toBeGreaterThan(s0);
    const sec = cr.slice(s0, s1);
    expect(sec).toContain(`\`${AMMO_CRATE_MODEL.url}\``);
    expect(sec).toMatch(/Meshy T2\.5 image-to-3D/);
    expect(sec).toMatch(/prototype licensing status/);
    // the release allowlist: the model, its provenance and CREDITS at their exact bytes
    const allow = JSON.parse(readFileSync(path.join(ROOT, 'tools/release/public-inputs.json'), 'utf8')) as {files: {path: string; bytes: number; sha256: string}[]};
    for (const [rel, b] of [[AMMO_CRATE_MODEL.url, glb], [PROV, side], ['assets/CREDITS.md', credits]] as const) {
      expect(allow.files.find(f => f.path === rel), rel).toEqual({path: rel, bytes: b.length, sha256: sha(b)});
    }
    // loaded wherever a crate can stand: the car's catalogue (every station that parks the train) and the district cargo's keys
    expect(PLAYER_TRAIN_MODEL_FILES[AMMO_CRATE_MODEL.key]).toEqual({url: AMMO_CRATE_MODEL.url, bytes: AMMO_CRATE_MODEL.bytes});
    expect(levelOfAsset(AMMO_CRATE_MODEL.url), 'a shared train-* file (no level-only rule)').toBeNull();
    expect(cargoModelKeys()).toContain(AMMO_CRATE_MODEL.key);
    expect(equipmentModelKey(DEF)).toBe(AMMO_CRATE_MODEL_KEY);
    expect(AMMO_CRATE_MODEL_KEY).toBe(AMMO_CRATE_MODEL.key);
  });

  it('keeps the three Meshy channels on its one material, re-encoded at the registry\'s sizes (the provenance\'s hashes)', async () => {
    const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(pub(AMMO_CRATE_MODEL.url));
    const mats = doc.getRoot().listMaterials();
    expect(mats.length).toBe(1);
    const m = mats[0], prov = JSON.parse(readFileSync(pub(PROV), 'utf8')) as {textures: {slot: string; size: number[]; mime: string; sha256: string}[]};
    const slots = {baseColor: m.getBaseColorTexture(), metallicRoughness: m.getMetallicRoughnessTexture(), normal: m.getNormalTexture()};
    for (const [slot, tex] of Object.entries(slots)) {
      expect(tex, slot).toBeTruthy();
      const rec = prov.textures.find(t => t.slot === slot)!;
      expect([tex!.getMimeType(), [...tex!.getSize()!]], slot).toEqual(['image/jpeg', [...AMMO_CRATE_MODEL.textures[slot as keyof typeof slots]]]);
      expect(sha(tex!.getImage()!), slot).toBe(rec.sha256);
    }
    expect(doc.getRoot().listTextures().length).toBe(3);
    // two nodes sharing it: the body (identity) and the lid on its hinge
    const nodes = doc.getRoot().listNodes().filter(n => n.getMesh());
    expect(nodes.map(n => n.getName()).sort()).toEqual(['ammo-crate-body', 'ammo-crate-lid']);
    const lid = nodes.find(n => n.getName() === 'ammo-crate-lid')!, body = nodes.find(n => n.getName() === 'ammo-crate-body')!;
    expect([...lid.getTranslation()].map(v => Math.round(v * 1e4) / 1e4)).toEqual([0, M.hinge.y, M.hinge.z]);
    expect([...body.getTranslation()]).toEqual([0, 0, 0]);
    for (const n of nodes) { expect([...n.getRotation()], n.getName()).toEqual([0, 0, 0, 1]); expect([...n.getScale()], n.getName()).toEqual([1, 1, 1]); }
  });
});

describe('the cooked crate (its frame, its lid, its cavity)', () => {
  it('the registry\'s triangles and bounds; the lid is the shells above the seam; nothing loose in the open cavity (rule 4)', () => {
    expect(crate.tris.length).toBe(AMMO_CRATE_MODEL.tris);
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const t of crate.tris) for (const p of t) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
    const B = M.bounds;
    expect(mn[0]).toBeCloseTo(B.x0, 3); expect(mx[0]).toBeCloseTo(B.x1, 3);
    expect(mn[1]).toBeCloseTo(0, 4); expect(mx[1]).toBeCloseTo(B.y1, 3);
    expect(mn[2]).toBeCloseTo(B.z0, 3); expect(mx[2]).toBeCloseTo(B.z1, 3);
    expect(mx[0] - mn[0]).toBeCloseTo(0.56, 3);
    // the lid: every lid triangle above the seam's band, the body's below the lid's top; both sides carry triangles
    const lidN = crate.lid.filter(Boolean).length;
    expect(lidN).toBeGreaterThan(1000);
    expect(crate.tris.length - lidN).toBeGreaterThan(5000);
    crate.tris.forEach((t, i) => {
      const cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
      if (crate.lid[i]) expect(Math.max(...t.map(p => p[1])), crate.names[i]).toBeGreaterThan(M.seam - 0.01);
      else expect(cy, crate.names[i]).toBeLessThan(M.hinge.y);
    });
    // the open cavity holds nothing: no body triangle wholly inside it (1 cm in from its walls, 1 cm over its floor)
    const C = M.cavity, inside = (p: V3) => p[0] > C.x0 + 0.01 && p[0] < C.x1 - 0.01 && p[2] > C.z0 + 0.01 && p[2] < C.z1 - 0.01 && p[1] > C.y0 + 0.01 && p[1] < C.y1;
    expect(crate.tris.filter((t, i) => !crate.lid[i] && t.every(inside)).length).toBe(0);
  });
});

describe('the crate on the hand truck', () => {
  it('inside the dolly\'s footprint shut and open; its floor on the nose plate; under the handle; its latched front away from the handle', () => {
    for (const open of [0, L.lidOpen / 2, L.lidOpen]) {
      let r = 0;
      for (const t of mounted(open)) for (const p of t) r = Math.max(r, Math.hypot(p[0], p[2]));
      expect(r, `lid at ${open.toFixed(2)} rad`).toBeLessThan(DEF.radius);
      if (open === 0) expect(r).toBeCloseTo(M.radius, 2);
    }
    // the body's FLOOR rests on the nose plate: over the plate's top (vertical lines every 2 cm) the crate's lowest surface is within a
    // millimetre of the plate's top surface — never sunk into it by more than half a millimetre, never floating (the support contact)
    const shut = mounted(0);
    let worstSink = 0, worstGap = 0, n = 0;
    for (let x = -0.16; x <= 0.16 + 1e-9; x += 0.02) for (let z = -0.04; z <= 0.14 + 1e-9; z += 0.02) {
      const top = Math.max(...vHits(truck, x, z).filter(y => y < 0.1)), floor = Math.min(...vHits(shut, x, z));
      expect(Number.isFinite(top) && Number.isFinite(floor), `plate and crate floor over ${x.toFixed(2)},${z.toFixed(2)}`).toBe(true);
      worstSink = Math.max(worstSink, top - floor); worstGap = Math.max(worstGap, floor - top); n++;
    }
    expect(n).toBeGreaterThan(100);
    expect(worstSink, 'sunk into the plate').toBeLessThan(0.0005);
    expect(worstGap, 'floating over the plate').toBeLessThan(0.001);
    console.info(`[ammo-crate-look] on the nose plate (${n} lines): floor - plate top within ${(-worstSink * 1000).toFixed(2)} .. ${(worstGap * 1000).toFixed(2)} mm`);
    const B = AMMO_CRATE_BOUNDS;
    expect(B.y1).toBeLessThan(CART_LOOK.handle.y - 0.4);
    expect(B.y0).toBeCloseTo(L.y, 6);
    // the model's front (+Z: its two draw latches) faces the dolly's front; the handle is behind (-Z)
    expect(CART_LOOK.handle.z).toBeLessThan(B.z0);
    expect(B.z1).toBeGreaterThan(0);
    // the aim / bullet box is the crate (from the plate up)
    const K = equipmentBox(DEF).body;
    expect(K.y0).toBe(CART_LOOK.plateTop);
    expect(K.y1).toBeCloseTo(B.y1, 4);
    expect(K.x - K.hw).toBeCloseTo(B.x0, 4);
    expect(K.x + K.hw).toBeCloseTo(B.x1, 4);
    expect(K.z - K.hd).toBeCloseTo(B.z0, 4);
    expect(K.z + K.hd).toBeCloseTo(B.z1, 4);
  });

  it('clears the cooked hand-truck model above its nose plate — shut, half open and open: no crate triangle within 1 mm of a truck one', () => {
    expect(truck.length).toBeGreaterThan(1000);
    // (the nose plate — every truck triangle at or under its top — is the support the floor rests on: checked above)
    const above = truck.filter(t => Math.max(t[0][1], t[1][1], t[2][1]) > CART_LOOK.plateTop + 0.001);
    expect(above.length).toBeGreaterThan(truck.length * 0.8);
    const out: string[] = [];
    for (const open of [0, L.lidOpen / 2, L.lidOpen]) {
      const c = clearance(open, above);
      out.push(`${((open * 180) / Math.PI).toFixed(0)} deg: ${(c.min * 1000).toFixed(2)} mm over ${c.pairs} close pairs`);
      expect(c.min, `lid at ${open.toFixed(2)} rad: the nearest crate triangle at ${JSON.stringify(c.at)}`).toBeGreaterThan(0.001);
    }
    console.info(`[ammo-crate-look] clearance to the hand truck: ${out.join('; ')}`);
  }, 120_000);
});

describe('the crate\'s view (world/trainEquipmentModel.ts EquipmentLook)', () => {
  it('without the model: the measured stand-in box (no lid, never a crash); with it the view is rebuilt in place: the crate, its own lid', () => {
    expect(isCrateLoad(DEF)).toBe(true);
    for (const k of ['radar', 'sentry', 'scanner', 'armor-kit', 'chest'] as const) expect(isCrateLoad(EQUIPMENT[k]), k).toBe(false);
    let lib: {get(key: string): {scene: THREE.Object3D} | undefined} | null = null;
    const look = new EquipmentLook(() => lib);
    look.poll(EQUIPMENT);
    const v = look.build(DEF);
    expect(v.standIn).toBe(true);
    expect(v.lid).toBeNull();
    const stand = v.body.getObjectByName('train-equipment-stand-in')!;
    expect(stand).toBeTruthy();
    const K = equipmentBox(DEF).body;
    expect([stand.scale.x, stand.scale.z]).toEqual([K.hw * 2, K.hd * 2]);
    poseEquipmentLid(v, 1); // (no lid: nothing to pose)
    // the model arrives: the poll sees it, the view is rebuilt in place
    lib = {get: key => (key === AMMO_CRATE_MODEL.key ? {scene} : undefined)};
    expect(look.poll(EQUIPMENT)).toBe(true);
    expect(look.refresh(v, DEF)).toBe(true);
    expect(v.standIn).toBe(false);
    expect(v.body.getObjectByName('train-equipment-stand-in')).toBeUndefined();
    expect(v.body.getObjectByName('fuel-cart-truck-body'), 'the hand truck is the fuel dolly\'s (its stand-in here: no cart models in Node)').toBeTruthy();
    const mod = v.group.getObjectByName('train-equipment-module:ammo-crate')!;
    expect([mod.position.x, mod.position.y, mod.position.z]).toEqual([0, L.y, L.z]);
    expect([mod.rotation.x, mod.rotation.y, mod.rotation.z].map(Math.abs)).toEqual([0, 0, 0]);
    expect(v.lid).toBe(mod.getObjectByName('ammo-crate-lid'));
    expect(v.lid!.position.y).toBeCloseTo(L.hinge.y, 4);
    expect(v.lid!.position.z).toBeCloseTo(L.hinge.z, 4);
    expect([v.lidRest, v.lidOpen]).toEqual([0, L.lidOpen]);
    poseEquipmentLid(v, 1);
    expect(v.lid!.rotation.x).toBeCloseTo(-L.lidOpen, 9);
    poseEquipmentLid(v, 0);
    expect(v.lid!.rotation.x).toBe(0);
    // the open lid swings up and forward: its front edge rises above the shut lid's top
    v.group.updateMatrixWorld(true);
    const front = new THREE.Vector3(0, 0, M.bounds.z1 - L.hinge.z);
    poseEquipmentLid(v, 1);
    v.group.updateMatrixWorld(true);
    const up = v.lid!.localToWorld(front.clone());
    expect(up.y).toBeGreaterThan(L.y + M.bounds.y1 + 0.2);
    poseEquipmentLid(v, 0);
    // the liner lines the cavity; a second view shares the model's geometry / material and the liner's
    const liner = mod.getObjectByName('ammo-crate-liner') as THREE.Mesh;
    expect(liner.material).toBe(ammoCrateLinerMaterial());
    const w = look.build(DEF), meshes = (o: THREE.Object3D) => { const a: THREE.Mesh[] = []; o.traverse(x => { if ((x as THREE.Mesh).isMesh && x.name.startsWith('ammo-crate')) a.push(x as THREE.Mesh); }); return a; };
    const a = meshes(v.group), b = meshes(w.group);
    expect(a.map(m => m.name).sort()).toEqual(['ammo-crate-body', 'ammo-crate-lid', 'ammo-crate-liner']);
    expect(b.length).toBe(a.length);
    a.forEach((m, i) => { expect(b[i].geometry).toBe(m.geometry); expect(b[i].material).toBe(m.material); });
    expect(new Set(a.map(m => m.material)).size).toBe(2);
  });

  it('a scene without the lid node is drawn shut (never a crash); buildAmmoCrate clones per crate', () => {
    const bare = scene.clone(true);
    bare.getObjectByName('ammo-crate-lid')!.removeFromParent();
    const c = buildAmmoCrate(bare);
    expect(c.lid).toBeNull();
    expect(c.group.getObjectByName('ammo-crate-body')).toBeTruthy();
    const look = new EquipmentLook(() => ({get: key => (key === AMMO_CRATE_MODEL.key ? {scene: bare} : undefined)}));
    look.poll(EQUIPMENT);
    const v = look.build(DEF);
    expect([v.standIn, v.lid, v.lidOpen]).toEqual([false, null, 0]);
    poseEquipmentLid(v, 1);
    const d = buildAmmoCrate(scene), e = buildAmmoCrate(scene);
    expect(d.group).not.toBe(e.group);
    expect(d.lid).not.toBe(e.lid);
    d.lid!.rotation.x = -1;
    expect(e.lid!.rotation.x).toBe(0);
  });
});
