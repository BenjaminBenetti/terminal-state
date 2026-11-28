// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): REVIEW PICTURES + the prop rule-5 SCALE CHECK of the wheeled ammo
// crate (craft/equipment.ts kind 'ammo-crate') as the runtime composes it — the fuel dolly's hand truck (the cooked p7-hand-truck model at
// CART_LOOK.truckZ, as world/fuelCartModel.ts buildTruckBody places it) + the authored crate (world/ammoCrateLook.ts AMMO_CRATE_BOXES at
// (0, plateTop, AMMO_CRATE_LOOK.back)) in its existing surface sets (world/canvasTextures.ts, rasterised by the canvas shim) — beside a
// runtime-scaled standing zombie through tools/asset-pipeline/props/scale-check.mjs's own loaders / measures / sheet renderer.
// Also the lead's alternative for the comparison only: the approved ammo-can pickup model (ammo-556-t25.glb) stacked and strapped.
// Nothing new is generated or drawn; the pictures are QA captures (never committed).
// Off by default:  CRATE_PICTURES=<out dir> vitest run tests/ammo-crate-look.preview.test.ts
import {describe, expect, it} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import sharp from 'sharp';
import {installCanvasShim, type ShimCanvas} from './helpers/canvas2d';
import * as THREE from 'three';
import {AMMO_CRATE_BOUNDS, AMMO_CRATE_LOOK, AMMO_CRATE_SETS, buildAmmoCrate, type CrateSet} from '../src/world/ammoCrateLook';
import {CART_LOOK} from '../src/world/fuelCartModel';
import {surface} from '../src/world/canvasTextures';

installCanvasShim(true);

const OUT = process.env.CRATE_PICTURES ?? '';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODELS = path.join(ROOT, 'game/public/assets/models');

type V3 = [number, number, number];
interface Img { data: Uint8Array; w: number; h: number }
interface Tri { p: V3[]; uv: [number, number][] | null; img: Img | null; bc: number[]; blend: boolean; name: string; flipY?: boolean }

const imgCache = new Map<string, Img>();
/** A surface set's colour map as the scale-check renderer's RGB image. */
function setImage(name: Parameters<typeof surface>[0]): Img {
  let im = imgCache.get(name);
  if (im) return im;
  const c = surface(name).map.image as unknown as ShimCanvas, data = new Uint8Array(c.width * c.height * 3);
  for (let i = 0; i < c.width * c.height; i++) for (let k = 0; k < 3; k++) data[i * 3 + k] = c.data[i * 4 + k];
  imgCache.set(name, (im = {data, w: c.width, h: c.height}));
  return im;
}

const rgb = (hex: number) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, 1];

/**
 * The crate's triangles exactly as the runtime builds them (world/ammoCrateLook.ts buildAmmoCrate: the merged meshes, their UVs, the lid
 * pivot at its hinge) at its place on the nose plate, the lid at `lidAngle` (rotation.x), textured from each mesh's set.
 */
function crateTris(lidAngle: number): Tri[] {
  const c = buildAmmoCrate(), out: Tri[] = [];
  c.group.position.set(0, CART_LOOK.plateTop, AMMO_CRATE_LOOK.back);
  c.lid.rotation.x = lidAngle;
  c.group.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  c.group.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const set = m.name.split(':')[1] as CrateSet, S = AMMO_CRATE_SETS[set], img = setImage(S.set), bc = rgb(S.color);
    const pos = m.geometry.getAttribute('position'), uv = m.geometry.getAttribute('uv'), idx = m.geometry.getIndex()!;
    const P = (i: number): V3 => { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); return [v.x, v.y, v.z]; };
    for (let k = 0; k + 2 < idx.count; k += 3) {
      const ids = [idx.getX(k), idx.getX(k + 1), idx.getX(k + 2)];
      out.push({p: ids.map(P), uv: ids.map(i => [uv.getX(i), uv.getY(i)] as [number, number]), img, bc, blend: false, name: m.name, flipY: true});
    }
  });
  return out;
}

/** A plain box's triangles (the comparison's straps). */
function plainBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number, name: string): Tri[] {
  const X = [x0, x1], Y = [y0, y1], Z = [z0, z1], q = (i: number, j: number, k: number): V3 => [X[i], Y[j], Z[k]], bc = rgb(hex), out: Tri[] = [];
  for (const f of [[q(1, 0, 1), q(1, 0, 0), q(1, 1, 0), q(1, 1, 1)], [q(0, 0, 0), q(0, 0, 1), q(0, 1, 1), q(0, 1, 0)], [q(0, 1, 1), q(1, 1, 1), q(1, 1, 0), q(0, 1, 0)],
    [q(0, 0, 0), q(1, 0, 0), q(1, 0, 1), q(0, 0, 1)], [q(0, 0, 1), q(1, 0, 1), q(1, 1, 1), q(0, 1, 1)], [q(1, 0, 0), q(0, 0, 0), q(0, 1, 0), q(1, 1, 0)]]) {
    out.push({p: [f[0], f[1], f[2]], uv: null, img: null, bc, blend: false, name}, {p: [f[0], f[2], f[3]], uv: null, img: null, bc, blend: false, name});
  }
  return out;
}

/**
 * A perspective 3/4 view of triangles (z-buffer, lambert + fill, nearest texel): the review picture (the sheet's views are
 * orthographic front / side).
 */
function perspective(tris: Tri[], size: number, yawDeg: number, pitchDeg: number): Buffer {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const t of tris) for (const p of t.p) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
  const ctr: V3 = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
  const rad = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2, fov = (40 * Math.PI) / 180, dist = (rad / Math.sin(fov / 2)) * 1.02;
  const yw = (yawDeg * Math.PI) / 180, pt = (pitchDeg * Math.PI) / 180;
  const fwd: V3 = [-Math.sin(yw) * Math.cos(pt), -Math.sin(pt), -Math.cos(yw) * Math.cos(pt)];
  const eye: V3 = [ctr[0] - fwd[0] * dist, ctr[1] - fwd[1] * dist, ctr[2] - fwd[2] * dist];
  const right: V3 = [Math.cos(yw), 0, -Math.sin(yw)];
  const up: V3 = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
  const f = size / 2 / Math.tan(fov / 2);
  const proj = (p: V3): V3 => {
    const d: V3 = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], z = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
    return [size / 2 + ((d[0] * right[0] + d[1] * right[1] + d[2] * right[2]) / z) * f, size / 2 - ((d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / z) * f, z];
  };
  const img = new Float32Array(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const g = 0.17 + (0.1 * y) / size; img.set([g, g, g * 1.05], (y * size + x) * 3); }
  const zb = new Float32Array(size * size).fill(Infinity);
  const Lt: V3 = [0.4, 0.8, 0.45], ll = Math.hypot(...Lt);
  for (const t of tris) {
    const e1 = [t.p[1][0] - t.p[0][0], t.p[1][1] - t.p[0][1], t.p[1][2] - t.p[0][2]], e2 = [t.p[2][0] - t.p[0][0], t.p[2][1] - t.p[0][1], t.p[2][2] - t.p[0][2]];
    let n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const nl = Math.hypot(...n) || 1; n = [n[0] / nl, n[1] / nl, n[2] / nl];
    const toEye = [eye[0] - t.p[0][0], eye[1] - t.p[0][1], eye[2] - t.p[0][2]];
    if (n[0] * toEye[0] + n[1] * toEye[1] + n[2] * toEye[2] < 0) n = [-n[0], -n[1], -n[2]]; // (GLB winding varies: light the facing side)
    const s = t.p.map(proj);
    if (s.some(v => v[2] <= 0.05)) continue;
    const den = (s[1][1] - s[2][1]) * (s[0][0] - s[2][0]) + (s[2][0] - s[1][0]) * (s[0][1] - s[2][1]);
    if (Math.abs(den) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(s[0][0], s[1][0], s[2][0]))), x1 = Math.min(size - 1, Math.ceil(Math.max(s[0][0], s[1][0], s[2][0])));
    const y0 = Math.max(0, Math.floor(Math.min(s[0][1], s[1][1], s[2][1]))), y1 = Math.min(size - 1, Math.ceil(Math.max(s[0][1], s[1][1], s[2][1])));
    const lambert = 0.34 + 0.78 * Math.max(0, (n[0] * Lt[0] + n[1] * Lt[1] + n[2] * Lt[2]) / ll) + 0.1 * Math.max(0, n[1]);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const w0 = ((s[1][1] - s[2][1]) * (x + 0.5 - s[2][0]) + (s[2][0] - s[1][0]) * (y + 0.5 - s[2][1])) / den;
      const w1 = ((s[2][1] - s[0][1]) * (x + 0.5 - s[2][0]) + (s[0][0] - s[2][0]) * (y + 0.5 - s[2][1])) / den;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const q0 = w0 / s[0][2], q1 = w1 / s[1][2], q2 = w2 / s[2][2], qs = q0 + q1 + q2, z = 1 / qs, k = y * size + x;
      if (z >= zb[k]) continue;
      zb[k] = z;
      let c = [t.bc[0], t.bc[1], t.bc[2]];
      if (t.img && t.uv) {
        const u = (t.uv[0][0] * q0 + t.uv[1][0] * q1 + t.uv[2][0] * q2) / qs, v = (t.uv[0][1] * q0 + t.uv[1][1] * q1 + t.uv[2][1] * q2) / qs;
        const tx = Math.min(t.img.w - 1, Math.max(0, Math.floor((u - Math.floor(u)) * t.img.w)));
        const fv = v - Math.floor(v), ty = Math.min(t.img.h - 1, Math.max(0, Math.floor((t.flipY ? 1 - fv : fv) * t.img.h)));
        const o = (ty * t.img.w + tx) * 3;
        c = [(t.img.data[o] / 255) * c[0], (t.img.data[o + 1] / 255) * c[1], (t.img.data[o + 2] / 255) * c[2]];
      }
      for (let i = 0; i < 3; i++) img[k * 3 + i] = c[i] * lambert;
    }
  }
  const out = Buffer.alloc(size * size * 3);
  for (let i = 0; i < img.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(Math.pow(Math.max(0, img[i]), 1 / 1.15) * 255)));
  return out;
}

async function png(buf: Buffer, size: number, file: string): Promise<void> {
  await sharp(buf, {raw: {width: size, height: size, channels: 3}}).png().toFile(file);
}

describe.runIf(!!OUT)('ammo crate review pictures + scale check (CRATE_PICTURES=<dir>)', () => {
  it('renders the authored crate on the hand truck (shut / open), the stacked-can alternative, and the rule-5 sheet beside a zombie', async () => {
    fs.mkdirSync(OUT, {recursive: true});
    const sc = await import(pathToFileURL(path.join(ROOT, 'tools/asset-pipeline/props/scale-check.mjs')).href);
    const truckModel = await sc.loadModel(path.join(MODELS, 'p7-hand-truck-t25.glb'));
    const truck: Tri[] = truckModel.tris.map((t: Tri) => ({...t, name: `truck/${t.name}`, p: t.p.map(q => [q[0], q[1], q[2] + CART_LOOK.truckZ] as V3)}));
    const shut = crateTris(0), open = crateTris(-AMMO_CRATE_LOOK.lidOpen);
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const tb = sc.boundsOf(truck), cb = sc.boundsOf(shut), ob = sc.boundsOf(open), full = sc.boundsOf([...truck, ...shut]);
    // the truck's parts near the crate (wheels / uprights): their bounds, for the clearance numbers
    const parts = new Map<string, Tri[]>();
    for (const t of truck) { const k = t.name; if (!parts.has(k)) parts.set(k, []); parts.get(k)!.push(t); }
    const partBounds = [...parts].map(([k, ts]) => { const b = sc.boundsOf(ts); return {name: k, tris: ts.length, min: b.min.map(r3), max: b.max.map(r3)}; });
    // A: the authored crate (3/4 front-left, front-right, the lid open, the back with the strap round the uprights)
    const S = 900;
    await png(perspective([...truck, ...shut], S, 35, 18), S, path.join(OUT, 'A-authored-crate-3q.png'));
    await png(perspective([...truck, ...shut], S, -40, 22), S, path.join(OUT, 'A-authored-crate-3q-right.png'));
    await png(perspective([...truck, ...open], S, 28, 34), S, path.join(OUT, 'A-authored-crate-lid-open.png'));
    await png(perspective([...truck, ...shut], S, 150, 20), S, path.join(OUT, 'A-authored-crate-back.png'));
    // B (comparison only): the approved 5.56 ammo-can pickup model stacked 2 across x 1 deep x 3 high, two straps round the uprights
    const can = await sc.loadModel(path.join(MODELS, 'ammo-556-t25.glb'));
    const kb = sc.boundsOf(can.tris), cw = kb.size[0], ch = kb.size[1], cd = kb.size[2];
    const stack: Tri[] = [];
    const turn = cw < cd; // stand the cans long side across
    const W = turn ? cd : cw, D = turn ? cw : cd;
    for (let ix = 0; ix < 2; ix++) for (let iy = 0; iy < 3; iy++) {
      const ox = (ix - 0.5) * (W + 0.004), oy = CART_LOOK.plateTop + iy * (ch + 0.002), oz = AMMO_CRATE_LOOK.back + D / 2;
      for (const t of can.tris) stack.push({...t, name: `can-${ix}-${iy}/${t.name}`, p: t.p.map(q => {
        const x0 = q[0] - (kb.min[0] + kb.max[0]) / 2, z0 = q[2] - (kb.min[2] + kb.max[2]) / 2, y0 = q[1] - kb.min[1];
        const [x, z] = turn ? [z0, -x0] : [x0, z0];
        return [x + ox, y0 + oy, z + oz] as V3;
      })});
    }
    const sw = W * 2 + 0.03, sz0 = AMMO_CRATE_LOOK.back - 0.08, sz1 = AMMO_CRATE_LOOK.back + D + 0.008;
    const straps: Tri[] = [];
    for (const yc of [CART_LOOK.plateTop + ch * 0.7, CART_LOOK.plateTop + ch * 2.3]) {
      straps.push(...plainBox(-sw / 2, yc - 0.022, sz1 - 0.008, sw / 2, yc + 0.022, sz1, 0x1d1e1b, 'strap'));
      for (const sx of [-1, 1]) straps.push(...plainBox(sx * sw / 2 - (sx > 0 ? 0.008 : 0), yc - 0.022, sz0, sx * sw / 2 + (sx > 0 ? 0 : 0.008), yc + 0.022, sz1, 0x1d1e1b, 'strap'));
      straps.push(...plainBox(-sw / 2, yc - 0.022, sz0, sw / 2, yc + 0.022, sz0 + 0.008, 0x1d1e1b, 'strap'));
    }
    await png(perspective([...truck, ...stack, ...straps], S, 35, 18), S, path.join(OUT, 'B-stacked-cans-3q.png'));
    // the rule-5 sheet: the crate (shut) on the truck beside a runtime-scaled standing zombie (scale 1: the game's 0.95 .. 1.05 middle)
    const body = [...truck, ...shut];
    const contact = sc.contactOf(body, 0), surf = sc.surfacesOf(body);
    const z = await sc.loadZombie('lastshift', 1);
    const fmt3 = (a: number[]) => a.map(v => v.toFixed(2)).join('×');
    const zobj = {label: `zombie ${z.id}`, lines: [`zombie ${z.id} (reference)`, `${z.heightM.toFixed(2)} m tall · runtime scale ${z.scale.toFixed(2)}`], side: `zombie ${z.id}`,
      body: z.tris, loose: [], full: z.bounds, bb: null, plates: [], contact: null};
    const cobj = {label: 'wheeled ammo crate', lines: ['wheeled ammo crate (hand truck + authored crate)', `${fmt3(full.size)} m (W×H×D) overall`,
      `crate ${fmt3(cb.size)} · ${contact.state} · ${contact.clusterCount} contacts`], side: 'wheeled ammo crate',
      body, loose: [], full, bb: cb, plates: surf.plateaus.filter((p: {share: number; y: number}) => p.share >= 0.1 && p.y > 0.03).slice(0, 3), contact};
    const sheet = await sc.renderSheet([zobj, cobj], path.join(OUT, 'scale-check-ammo-crate.png'), {ppm: 200, refs: true, title: 'scale check — wheeled ammo crate beside zombie lastshift'});
    const report = {
      look: {...AMMO_CRATE_LOOK, lidOpenDeg: Math.round((AMMO_CRATE_LOOK.lidOpen * 180) / Math.PI)}, bounds: AMMO_CRATE_BOUNDS,
      overall: {size: full.size.map(r3), min: full.min.map(r3), max: full.max.map(r3)},
      crate: {size: cb.size.map(r3), min: cb.min.map(r3), max: cb.max.map(r3)},
      crateLidOpen: {size: ob.size.map(r3), min: ob.min.map(r3), max: ob.max.map(r3)},
      truck: {size: tb.size.map(r3), min: tb.min.map(r3), max: tb.max.map(r3), truckZ: r3(CART_LOOK.truckZ), plateTop: CART_LOOK.plateTop},
      truckParts: partBounds, contact, surfaces: surf.plateaus, footprint: {radius: 0.36, height: 1.25},
      cans: {canSize: kb.size.map(r3), turned: turn, stack: '2 x 1 x 3'},
      zombie: {heightM: z.heightM, size: z.bounds.size.map(r3)}, sheet: sheet.file,
    };
    fs.writeFileSync(path.join(OUT, 'scale-check-ammo-crate.json'), JSON.stringify(report, null, 1));
    console.log(JSON.stringify({overall: report.overall, crate: report.crate, contact: {state: contact.state, clusters: contact.clusterCount}, truckParts: partBounds}, null, 1));
    expect(contact.state).toBe('grounded');
  }, 300000);
});
