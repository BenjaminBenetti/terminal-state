// Task studio-surface-military-base-20261128-204709-01 (lane ARMOR): opt-in CPU review pictures of ARMORED soldier zombies (ai/armoredGear.ts)
// on the REAL shipped zombie bodies / garments and the REAL cooked armour (enemy-armored-helmet / -carrier: Meshy, maps as generated), at the game's
// runtime fit — the rest pose and an animated frame (the pieces ride the bones), front / side / three-quarter views, beside an unarmored
// zombie of the same look for scale:
//   ARMOR_PICTURES=1 ./node_modules/.bin/vitest run --config game/vitest.config.ts --maxWorkers=1 --no-file-parallelism game/tests/armored-zombie-pictures.preview.test.ts
// Writes qa-artifacts/surface-military-base/armor-*.png + armor-fit.txt (never committed; ARMOR_OUT: another folder). Approximate lighting (helpers/meshPreview.ts:
// albedo x a flashlight + ambient fill; base colour maps only, no normal / PBR): fit / silhouette review, not the game's look.
import {describe, it} from 'vitest';
import * as THREE from 'three';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {GLTFLoader, type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {NodeIO} from '@gltf-transform/core';
import {KHRMeshQuantization} from '@gltf-transform/extensions';
import {installCanvasShim} from './helpers/canvas2d';
import {renderMeshes, type PreviewCam} from './helpers/meshPreview';
import {MODEL_FILES} from '../src/assets/manifest';
import {ARMORED_GEAR_MODELS} from '../src/assets/armoredGear.generated';
import {ZombieLookLibrary, pickZombieLook} from '../src/ai/outfits';
import {ZombieActor} from '../src/ai/zombieActor';
import {mulberry32} from '../src/core/rng';
import {ARMORED_LOOK_POOL} from '../src/ai/armoredZombie';
import {installArmor, measureArmorFit, registerArmorPieceModel, resetArmorFits, breakArmorPiece} from '../src/ai/armoredGear';
import type {ZombieSpawn} from '../src/gen/stationTypes';

const GAME = fileURLToPath(new URL('..', import.meta.url));
const pub = (url: string) => path.join(GAME, 'public', url);

/** A GLB with its base-colour maps decoded (sharp, rows flipped for the preview's sampler) and re-attached per material name. */
async function loadTextured(url: string): Promise<GLTF> {
  const sharp = (await import('sharp')).default;
  const io = new NodeIO().registerExtensions([KHRMeshQuantization]);
  const doc = await io.read(pub(url));
  const maps = new Map<string, {width: number; height: number; data: Uint8ClampedArray}>();
  for (const m of doc.getRoot().listMaterials()) {
    const t = m.getBaseColorTexture(), img = t?.getImage();
    if (!img) continue;
    const {data, info} = await sharp(Buffer.from(img)).ensureAlpha().resize({width: 512, height: 512, fit: 'fill'}).raw().toBuffer({resolveWithObject: true});
    const W = info.width, H = info.height, out = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) out.set(data.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); // glTF v runs down
    maps.set(m.getName(), {width: W, height: H, data: out});
  }
  for (const t of doc.getRoot().listTextures()) t.dispose();
  const bin = await io.writeBinary(doc);
  const gltf = await new Promise<GLTF>((res, rej) => new GLTFLoader().parse(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer, '', res, rej));
  gltf.scene.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const mat of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]) {
      const img = maps.get(mat.name);
      if (img) { const tex = new THREE.Texture(img as unknown as HTMLImageElement); mat.map = tex; mat.color.setRGB(1, 1, 1); }
    }
  });
  return gltf;
}

/** The posed actor as static world-space meshes (CPU skinning of every visible skinned mesh; rigid pieces baked by their world matrix). */
function bake(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true);
  const out = new THREE.Group(), v = new THREE.Vector3();
  root.traverseVisible(o => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const g = m.geometry, pos = g.attributes.position;
    const geo = new THREE.BufferGeometry();
    const P = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      if (m.isSkinnedMesh) m.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i); // (SkinnedMesh: already skinned)
      v.applyMatrix4(m.matrixWorld);
      P.set([v.x, v.y, v.z], i * 3);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    if (g.attributes.uv) geo.setAttribute('uv', g.attributes.uv);
    if (g.attributes.color) geo.setAttribute('color', g.attributes.color);
    if (g.index) geo.setIndex(g.index);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mat = (m.material as THREE.MeshStandardMaterial).clone();
    mat.side = THREE.DoubleSide;
    out.add(new THREE.Mesh(geo, mat));
  });
  return out;
}

describe.runIf(!!process.env.ARMOR_PICTURES)('armored zombie pictures (ARMOR_PICTURES=1)', () => {
  it('renders armored looks (rest + animated) beside an unarmored zombie, and logs the fit', async () => {
    installCanvasShim(true);
    const sharp = (await import('sharp')).default;
    const outDir = process.env.ARMOR_OUT ?? path.resolve(GAME, '..', 'qa-artifacts', 'surface-military-base'); // (ARMOR_OUT: another review folder)
    fs.mkdirSync(outDir, {recursive: true});
    const models: Record<string, GLTF> = {};
    for (const [k, f] of Object.entries(MODEL_FILES) as [string, {url: string}][]) {
      if (!k.startsWith('zombieBody_') && !k.startsWith('outfit_')) continue;
      if (fs.existsSync(pub(f.url))) models[k] = await loadTextured(f.url);
    }
    if (process.env.ARMOR_STANDIN !== '1') {
      registerArmorPieceModel('plate', await loadTextured(ARMORED_GEAR_MODELS.carrier.url));
      registerArmorPieceModel('helmet', await loadTextured(ARMORED_GEAR_MODELS.helmet.url));
    }
    resetArmorFits();
    const lib = new ZombieLookLibrary(models);
    const log: string[] = [];
    const W = 900, H = 900;
    const shoot = async (name: string, group: THREE.Object3D, cam: PreviewCam) => {
      const px = renderMeshes(group, {near: 0.05, far: 30, fov: 32, ...cam}, {width: W, height: H, flashlight: true, ambient: 0.55, fog: 0});
      await sharp(px, {raw: {width: W, height: H, channels: 3}}).png().toFile(path.join(outDir, `${name}.png`));
      log.push(`wrote ${name}.png`);
    };
    const types = (process.env.ARMOR_TYPES ?? 'shambler').split(',') as ('shambler' | 'coated')[];
    // ARMOR_BODIES=courier,agent: per type, the first pool look (index order) on each named body; else the looks of ARMOR_LOOKS indices
    const byBody = process.env.ARMOR_BODIES?.split(',');
    const idsFor = (type: 'shambler' | 'coated') => byBody
      ? byBody.map(b => { for (let i = 0; i < 400; i++) if (pickZombieLook(1234, i, type, lib.available, ARMORED_LOOK_POOL).body === b) return i; return -1; }).filter(i => i >= 0)
      : (process.env.ARMOR_LOOKS ?? '0,3,5,8').split(',').map(Number);
    for (const type of types) for (const i of idsFor(type)) {
      const look = pickZombieLook(1234, i, type, lib.available, ARMORED_LOOK_POOL);
      const spawn: ZombieSpawn = {x: 0, z: 0, yaw: 0, type, area: 0, armored: true};
      const a = new ZombieActor(lib.build(look), spawn, mulberry32(7));
      const plain = new ZombieActor(lib.build(look), {...spawn, armored: undefined, x: 0.9}, mulberry32(7));
      const wearIt = installArmor(a);
      const fit = measureArmorFit(a)!;
      const tag = `${type}-${look.body}-${Object.values(look.wear).join('+') || 'bare'}`;
      const e = (m: THREE.Matrix4) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s); return `pos ${p.toArray().map(x => x.toFixed(3))} scale ${s.toArray().map(x => x.toFixed(3))}`; };
      const bx = (b: THREE.Box3) => `${b.min.toArray().map(x => x.toFixed(3))}..${b.max.toArray().map(x => x.toFixed(3))}`;
      log.push(`${tag}: head ${bx(fit.head)} torso ${bx(fit.torso)} chest ${bx(fit.chest)}`);
      log.push(`  helmet ${e(fit.helmet)} · plate ${e(fit.plate)} · sources ${wearIt.source.helmet} | ${wearIt.source.plate}`);
      const scene = new THREE.Group();
      scene.add(a.root, plain.root);
      a.syncTransform(); plain.syncTransform();
      // rest pose (the fit's own pose): front (camera on +Z: the zombies face +Z), side, three-quarter, head close-up
      const c = {x: 0.45, y: 1.0};
      await shoot(`armor-${tag}-rest-front`, bake(scene), {pos: [c.x, c.y, 4.4], target: [c.x, c.y, 0]});
      await shoot(`armor-${tag}-rest-side`, bake(a.root), {pos: [3.6, 1.1, 0.2], target: [0, 1.05, 0]});
      const hc = fit.head.getCenter(new THREE.Vector3());
      await shoot(`armor-${tag}-head`, bake(a.root), {pos: [hc.x + 0.55, hc.y + 0.1, hc.z + 1.05], target: [hc.x, hc.y - 0.05, hc.z], fov: 30});
      // an animated frame (Walk then Run half a second in): the pieces ride the bones
      for (const [clip, t] of [['Walk', 0.6], ['Run', 0.45]] as const) {
        for (let k = 0; k < 6; k++) { a.animate(t / 6, clip, clip === 'Run' ? 2.5 : 0.65); plain.animate(t / 6, clip, clip === 'Run' ? 2.5 : 0.65); }
        a.root.updateMatrixWorld(true);
        const hp = new THREE.Vector3().setFromMatrixPosition(wearIt.helmet!.matrixWorld), bp = new THREE.Vector3().setFromMatrixPosition(a.bone('Head')!.matrixWorld);
        log.push(`  ${clip}: helmet wrap ${hp.toArray().map(x => x.toFixed(3))} head bone ${bp.toArray().map(x => x.toFixed(3))}`);
        await shoot(`armor-${tag}-${clip.toLowerCase()}-34`, bake(a.root), {pos: [2.2, 1.55, 2.6], target: [0, 1.1, 0]});
      }
      if (process.env.ARMOR_BREAK === '1') {
        breakArmorPiece(wearIt, 'plate', new THREE.Vector3(0, 0, -1), null);
        await shoot(`armor-${tag}-plate-off`, bake(a.root), {pos: [2.2, 1.55, 2.6], target: [0, 1.1, 0]});
      }
      a.dispose(); plain.dispose();
    }
    fs.writeFileSync(path.join(outDir, 'armor-fit.txt'), log.join('\n') + '\n');
  }, 600000);
});
