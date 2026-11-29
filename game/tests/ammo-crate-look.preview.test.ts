// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): REVIEW PICTURES + the prop rule-5 SCALE CHECK of the wheeled ammo
// crate (craft/equipment.ts kind 'ammo-crate') as the runtime composes it — the fuel dolly's hand truck (the cooked p7-hand-truck model at
// CART_LOOK.truckZ, as world/fuelCartModel.ts buildTruckBody places it) + the crate. Task
// studio-surface-military-base-meshy-auth-recovery-20261128-235333-01 (user: "re-work any hand made items"): the crate is the accepted
// Meshy model (assets/models/train-ammo-crate.glb, its own maps) at (0, AMMO_CRATE_LOOK.y, AMMO_CRATE_LOOK.z), its lid node turned about
// its hinge — beside a runtime-scaled standing zombie through tools/asset-pipeline/props/scale-check.mjs's own loaders / measures / sheet
// renderer. Nothing new is generated or drawn; the pictures are QA captures (never committed).
// Off by default:  CRATE_PICTURES=<out dir> vitest run tests/ammo-crate-look.preview.test.ts
import {describe, expect, it} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import sharp from 'sharp';
import {AMMO_CRATE_BOUNDS, AMMO_CRATE_LOOK} from '../src/world/ammoCrateLook';
import {AMMO_CRATE_MEASURED, AMMO_CRATE_MODEL} from '../src/assets/ammoCrate.generated';
import {CART_LOOK} from '../src/world/fuelCartModel';

const OUT = process.env.CRATE_PICTURES ?? '';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODELS = path.join(ROOT, 'game/public/assets/models');

type V3 = [number, number, number];
interface Img { data: Uint8Array; w: number; h: number }
interface Tri { p: V3[]; uv: [number, number][] | null; img: Img | null; bc: number[]; blend: boolean; name: string; flipY?: boolean }

/**
 * The crate model's triangles (scale-check loadModel: its own base-colour map) as the view places them on the nose plate, the lid node's
 * triangles turned about its hinge by `open` rad (rotation.x = -open).
 */
function crateTris(model: {tris: Tri[]}, open: number): Tri[] {
  const c = Math.cos(-open), s = Math.sin(-open), H = AMMO_CRATE_LOOK.hinge, L = AMMO_CRATE_LOOK;
  return model.tris.map(t => ({...t, name: `crate/${t.name}`, p: t.p.map(q => {
    let [x, y, z] = q;
    if (t.name.startsWith('ammo-crate-lid')) { const hy = y - H.y, hz = z - H.z; y = H.y + hy * c - hz * s; z = H.z + hy * s + hz * c; }
    return [x, y + L.y, z + L.z] as V3;
  })}));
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
  it('renders the Meshy crate on the hand truck (shut / open / back) and the rule-5 sheet beside a zombie', async () => {
    fs.mkdirSync(OUT, {recursive: true});
    const sc = await import(pathToFileURL(path.join(ROOT, 'tools/asset-pipeline/props/scale-check.mjs')).href);
    const truckModel = await sc.loadModel(path.join(MODELS, 'p7-hand-truck-t25.glb'));
    const truck: Tri[] = truckModel.tris.map((t: Tri) => ({...t, name: `truck/${t.name}`, p: t.p.map(q => [q[0], q[1], q[2] + CART_LOOK.truckZ] as V3)}));
    const model = await sc.loadModel(path.join(ROOT, 'game/public', AMMO_CRATE_MODEL.url));
    const shut = crateTris(model, 0), open = crateTris(model, AMMO_CRATE_LOOK.lidOpen);
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const tb = sc.boundsOf(truck), cb = sc.boundsOf(shut), ob = sc.boundsOf(open), full = sc.boundsOf([...truck, ...shut]);
    // A: the crate on the truck (3/4 front-left, front-right, the lid open, the back with the handle)
    const S = 900;
    await png(perspective([...truck, ...shut], S, 35, 18), S, path.join(OUT, 'A-meshy-crate-3q.png'));
    await png(perspective([...truck, ...shut], S, -40, 22), S, path.join(OUT, 'A-meshy-crate-3q-right.png'));
    await png(perspective([...truck, ...open], S, 28, 34), S, path.join(OUT, 'A-meshy-crate-lid-open.png'));
    await png(perspective([...truck, ...shut], S, 150, 20), S, path.join(OUT, 'A-meshy-crate-back.png'));
    // the rule-5 sheet: the crate (shut) on the truck beside a runtime-scaled standing zombie (scale 1: the game's 0.95 .. 1.05 middle)
    const body = [...truck, ...shut];
    const contact = sc.contactOf(body, 0), surf = sc.surfacesOf(body);
    const z = await sc.loadZombie('lastshift', 1);
    const fmt3 = (a: number[]) => a.map(v => v.toFixed(2)).join('×');
    const zobj = {label: `zombie ${z.id}`, lines: [`zombie ${z.id} (reference)`, `${z.heightM.toFixed(2)} m tall · runtime scale ${z.scale.toFixed(2)}`], side: `zombie ${z.id}`,
      body: z.tris, loose: [], full: z.bounds, bb: null, plates: [], contact: null};
    const cobj = {label: 'wheeled ammo crate', lines: ['wheeled ammo crate (hand truck + Meshy crate)', `${fmt3(full.size)} m (W×H×D) overall`,
      `crate ${fmt3(cb.size)} · ${contact.state} · ${contact.clusterCount} contacts`], side: 'wheeled ammo crate',
      body, loose: [], full, bb: cb, plates: surf.plateaus.filter((p: {share: number; y: number}) => p.share >= 0.1 && p.y > 0.03).slice(0, 3), contact};
    const sheet = await sc.renderSheet([zobj, cobj], path.join(OUT, 'scale-check-ammo-crate.png'), {ppm: 200, refs: true, title: 'scale check — wheeled ammo crate (Meshy) beside zombie lastshift'});
    const report = {
      model: {url: AMMO_CRATE_MODEL.url, bytes: AMMO_CRATE_MODEL.bytes, tris: AMMO_CRATE_MODEL.tris, dims: AMMO_CRATE_MODEL.dims, textures: AMMO_CRATE_MODEL.textures},
      look: {...AMMO_CRATE_LOOK, lidOpenDeg: Math.round((AMMO_CRATE_LOOK.lidOpen * 180) / Math.PI)}, bounds: AMMO_CRATE_BOUNDS, measured: AMMO_CRATE_MEASURED,
      overall: {size: full.size.map(r3), min: full.min.map(r3), max: full.max.map(r3)},
      crate: {size: cb.size.map(r3), min: cb.min.map(r3), max: cb.max.map(r3)},
      crateLidOpen: {size: ob.size.map(r3), min: ob.min.map(r3), max: ob.max.map(r3)},
      truck: {size: tb.size.map(r3), min: tb.min.map(r3), max: tb.max.map(r3), truckZ: r3(CART_LOOK.truckZ), plateTop: CART_LOOK.plateTop},
      contact, surfaces: surf.plateaus, footprint: {radius: 0.36, height: 1.25},
      zombie: {heightM: z.heightM, size: z.bounds.size.map(r3)}, sheet: sheet.file,
    };
    fs.writeFileSync(path.join(OUT, 'scale-check-ammo-crate.json'), JSON.stringify(report, null, 1));
    console.log(JSON.stringify({overall: report.overall, crate: report.crate, crateLidOpen: report.crateLidOpen, contact: {state: contact.state, clusters: contact.clusterCount, points: contact.clusters ?? null}}, null, 1));
    expect(contact.state).toBe('grounded');
  }, 300000);
});
