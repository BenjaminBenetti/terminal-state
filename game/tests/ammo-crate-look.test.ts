// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): THE WHEELED AMMO CRATE's LOOK (world/ammoCrateLook.ts, composed by
// world/trainEquipmentModel.ts for the 'ammo-crate' kind): the authored crate stands on the hand truck's nose plate inside the dolly's
// footprint and CLEARS the cooked hand-truck model — wheels, uprights, frame — shut AND with the lid open (a triangle / box separating-axis
// test against every triangle of p7-hand-truck-t25.glb); the lid opens on the chest's lid seam; the existing sets keep their own repeat;
// a face never crosses a set's repeat edge (the painted panel's seam); no model key (never a stand-in); clones share geometry / materials.
import {beforeAll, describe, expect, it} from 'vitest';
import * as THREE from 'three';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {installCanvasShim} from './helpers/canvas2d';
import {AMMO_CRATE_BOUNDS, AMMO_CRATE_BOXES, AMMO_CRATE_LOOK, AMMO_CRATE_SETS, TRUCK_ENVELOPE, ammoCrateMaterials, buildAmmoCrate, type CrateBox} from '../src/world/ammoCrateLook';
import {CART_LOOK} from '../src/world/fuelCartModel';
import {surface} from '../src/world/canvasTextures';
import {EQUIPMENT} from '../src/craft/equipment';
import {EquipmentLook, equipmentBox, equipmentModelKey, isAuthoredCrate, poseEquipmentLid} from '../src/world/trainEquipmentModel';

installCanvasShim(false);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEF = EQUIPMENT['ammo-crate'];
type V3 = [number, number, number];

/** Triangle vs axis-aligned box overlap (separating axes: the box's 3, the triangle normal, the 9 edge cross products). */
function triBox(t: V3[], c: V3, h: V3): boolean {
  const v = t.map(p => [p[0] - c[0], p[1] - c[1], p[2] - c[2]] as V3);
  for (let k = 0; k < 3; k++) if (Math.min(v[0][k], v[1][k], v[2][k]) > h[k] || Math.max(v[0][k], v[1][k], v[2][k]) < -h[k]) return false;
  const e = [0, 1, 2].map(i => [v[(i + 1) % 3][0] - v[i][0], v[(i + 1) % 3][1] - v[i][1], v[(i + 1) % 3][2] - v[i][2]] as V3);
  const axes: V3[] = [];
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  axes.push(cross(e[0], e[1]));
  const U: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (const u of U) for (const ed of e) axes.push(cross(u, ed));
  for (const a of axes) {
    if (Math.abs(a[0]) + Math.abs(a[1]) + Math.abs(a[2]) < 1e-12) continue;
    const p = v.map(q => q[0] * a[0] + q[1] * a[1] + q[2] * a[2]);
    const r = h[0] * Math.abs(a[0]) + h[1] * Math.abs(a[1]) + h[2] * Math.abs(a[2]);
    if (Math.min(...p) > r || Math.max(...p) < -r) return false;
  }
  return true;
}

let truck: V3[][] = [];
beforeAll(async () => {
  const sc = await import(pathToFileURL(path.join(ROOT, 'tools/asset-pipeline/props/scale-check.mjs')).href);
  const m = await sc.loadModel(path.join(ROOT, 'game/public/assets/models/p7-hand-truck-t25.glb'));
  // the model as buildTruckBody places it: at CART_LOOK.truckZ in the dolly frame
  truck = (m.tris as {p: V3[]}[]).map(t => t.p.map(q => [q[0], q[1], q[2] + CART_LOOK.truckZ] as V3));
}, 60000);

/** The crate boxes touching the truck model, the lid at `angle` (rotation.x about the hinge); boxes shrunk by `tol` on every side. */
function clashes(angle: number, tol = 0.0005): string[] {
  const L = AMMO_CRATE_LOOK, out: string[] = [];
  const c = Math.cos(-angle), s = Math.sin(-angle);
  for (const b of AMMO_CRATE_BOXES) {
    const toLocal = (q: V3): V3 => {
      // dolly frame -> crate frame -> (a lid box) the hinge frame rotated back by the lid's angle
      const x = q[0], y = q[1] - CART_LOOK.plateTop, z = q[2] - L.back;
      if (b.part !== 'lid') return [x, y, z];
      const hy = y - L.hinge.y, hz = z - L.hinge.z;
      return [x, hy * c - hz * s, hy * s + hz * c];
    };
    const ctr: V3 = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2];
    const half: V3 = [(b.x1 - b.x0) / 2 - tol, (b.y1 - b.y0) / 2 - tol, (b.z1 - b.z0) / 2 - tol];
    if (truck.some(t => triBox(t.map(toLocal), ctr, half))) out.push(`${b.part}:${b.set} [${b.x0},${b.y0},${b.z0}]-[${b.x1},${b.y1},${b.z1}]`);
  }
  return out;
}

describe('the wheeled ammo crate on the hand truck (authored, existing sets)', () => {
  it('is the kind\'s look by trait: no model key (never a stand-in), the crate on the nose plate, the lid on the chest\'s lid seam', () => {
    expect(isAuthoredCrate(DEF)).toBe(true);
    for (const k of ['radar', 'sentry', 'scanner', 'armor-kit', 'chest'] as const) expect(isAuthoredCrate(EQUIPMENT[k]), k).toBe(false);
    expect(equipmentModelKey(DEF)).toBeNull();
    const look = new EquipmentLook(() => null);
    const v = look.build(DEF);
    expect(v.standIn).toBe(false);
    const mod = v.group.getObjectByName('train-equipment-module:ammo-crate')!;
    expect([mod.position.x, mod.position.y, mod.position.z]).toEqual([0, CART_LOOK.plateTop, AMMO_CRATE_LOOK.back]);
    expect(v.lid).toBe(mod.getObjectByName('ammo-crate-lid'));
    expect([v.lid!.position.y, v.lid!.position.z]).toEqual([AMMO_CRATE_LOOK.hinge.y, AMMO_CRATE_LOOK.hinge.z]);
    expect([v.lidRest, v.lidOpen]).toEqual([0, AMMO_CRATE_LOOK.lidOpen]);
    poseEquipmentLid(v, 1);
    expect(v.lid!.rotation.x).toBeCloseTo(-AMMO_CRATE_LOOK.lidOpen, 9);
    poseEquipmentLid(v, 0);
    expect(v.lid!.rotation.x).toBe(0);
    // the hand truck is the fuel dolly's (its stand-in here: no models in Node), the crate is real geometry
    expect(v.body.getObjectByName('fuel-cart-truck-body')).toBeTruthy();
    expect(v.body.getObjectByName('train-equipment-stand-in')).toBeUndefined();
    // a second view shares the crate's geometry and materials (one program per set)
    const w = look.build(DEF), meshes = (o: THREE.Object3D) => { const a: THREE.Mesh[] = []; o.traverse(x => { if ((x as THREE.Mesh).isMesh && x.name.startsWith('ammo-crate')) a.push(x as THREE.Mesh); }); return a; };
    const a = meshes(v.group), b = meshes(w.group);
    expect(a.length).toBe(b.length);
    expect(a.length).toBeGreaterThanOrEqual(5);
    a.forEach((m, i) => { expect(b[i].geometry).toBe(m.geometry); expect(b[i].material).toBe(m.material); });
    expect(new Set(a.map(m => m.material)).size).toBe(3);
  });

  it('stands inside the dolly\'s footprint, on the nose plate, under the handle; the aim box is the crate', () => {
    const B = AMMO_CRATE_BOUNDS;
    expect(B.y0).toBe(CART_LOOK.plateTop);
    expect(B.y1).toBeLessThan(CART_LOOK.handle.y - 0.4);
    // every box of it (shut) inside the footprint circle the dolly's body keeps clear (craft/equipment.ts radius)
    for (const b of AMMO_CRATE_BOXES) {
      const dz = b.part === 'lid' ? AMMO_CRATE_LOOK.hinge.z : 0;
      for (const x of [b.x0, b.x1]) for (const z of [b.z0 + dz, b.z1 + dz]) expect(Math.hypot(x, z + AMMO_CRATE_LOOK.back), `${b.part}:${b.set} ${x},${z}`).toBeLessThan(DEF.radius);
    }
    const K = equipmentBox(DEF).body;
    expect(K.y0).toBe(CART_LOOK.plateTop);
    expect(K.y1).toBeCloseTo(B.y1, 4);
    expect(K.x - K.hw).toBeCloseTo(B.x0, 4);
    expect(K.x + K.hw).toBeCloseTo(B.x1, 4);
    expect(K.z - K.hd).toBeCloseTo(B.z0, 4);
    expect(K.z + K.hd).toBeCloseTo(B.z1, 4);
    // the authored crate itself: 0.50 x 0.46 x 0.32 m of sheet (runners to lid top), every box a real box
    expect([AMMO_CRATE_LOOK.w, AMMO_CRATE_LOOK.h, AMMO_CRATE_LOOK.d]).toEqual([0.5, 0.46, 0.32]);
    for (const b of AMMO_CRATE_BOXES) for (const k of ['x', 'y', 'z'] as const) expect(b[`${k}1`] - b[`${k}0`], JSON.stringify(b)).toBeGreaterThan(0.002);
  });

  it('clears the cooked hand-truck model — shut, half open and open (wheels, uprights, frame): no crate box meets a truck triangle', () => {
    expect(truck.length).toBeGreaterThan(1000);
    expect(clashes(0)).toEqual([]);
    expect(clashes(-AMMO_CRATE_LOOK.lidOpen / 2)).toEqual([]);
    expect(clashes(-AMMO_CRATE_LOOK.lidOpen)).toEqual([]);
    // the recorded envelope the placement reads is the model's (the wheels' front, their top, the uprights' back face)
    let wheelFront = -Infinity, wheelTop = -Infinity, uprightBack = Infinity;
    for (const t of truck) for (const q of t) {
      const ax = Math.abs(q[0]), mz = q[2] - CART_LOOK.truckZ;
      if (ax >= TRUCK_ENVELOPE.wheelX[0] && ax <= TRUCK_ENVELOPE.wheelX[1] && q[1] > 0.08 && q[1] < 0.3) wheelFront = Math.max(wheelFront, mz);
      if (ax >= TRUCK_ENVELOPE.wheelX[0] + 0.03 && q[1] < 0.32) wheelTop = Math.max(wheelTop, q[1]);
      if (ax > 0.12 && ax < 0.17 && q[1] > 0.5 && q[1] < 0.9) uprightBack = Math.min(uprightBack, mz);
    }
    expect(wheelFront).toBeCloseTo(TRUCK_ENVELOPE.wheelFront, 2);
    expect(wheelTop).toBeLessThanOrEqual(TRUCK_ENVELOPE.wheelTop + 0.002);
    expect(uprightBack).toBeCloseTo(TRUCK_ENVELOPE.uprightBack, 2);
  });

  it('wears existing approved sets at their own repeat; no olive / steel face crosses a repeat edge (the panel seam)', () => {
    for (const [k, S] of Object.entries(AMMO_CRATE_SETS)) expect(surface(S.set).span, k).toEqual([...S.span]);
    const M = ammoCrateMaterials();
    for (const k of ['olive', 'steel', 'strap'] as const) {
      expect(M[k].color.getHex(), k).toBe(new THREE.Color(AMMO_CRATE_SETS[k].color).getHex());
      expect(M[k].map, k).toBe(surface(AMMO_CRATE_SETS[k].set).map);
    }
    const {group} = buildAmmoCrate();
    group.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.name.endsWith(':strap')) return;
      const uv = m.geometry.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) for (const x of [uv.getX(i), uv.getY(i)]) {
        expect(x, m.name).toBeGreaterThanOrEqual(0.04 - 1e-9);
        expect(x, m.name).toBeLessThanOrEqual(0.96 + 1e-9);
      }
    });
  });

  it('has nothing loose baked in: an empty cavity (the stock is the unit\'s slots), every box a structural part of crate, strap or lid', () => {
    const L = AMMO_CRATE_LOOK, inner = {x: L.w / 2 - L.wall, y0: L.skid + L.wall + 0.003, y1: L.top, z0: L.wall, z1: L.d - L.wall};
    const inside = (b: CrateBox) => b.part === 'body' && b.x0 > -inner.x && b.x1 < inner.x && b.y0 >= inner.y0 && b.y1 <= inner.y1 && b.z0 >= inner.z0 && b.z1 <= inner.z1;
    expect(AMMO_CRATE_BOXES.filter(inside)).toEqual([]);
  });
});
