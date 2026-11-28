// Task studio-station-city-level-20261128-205735-01 (lane ARCH): WHAT LIES AROUND THE GRAND TERMINAL — the daylit overcast sky seen
// through the canopy, the gables and from the roof terraces, and the ruined city round the terminal (scenery only: nothing here is
// walkable or collides):
//  - the SKY DOME over the hall (unlit, fog off, drawn first: world/terminalMaterials.ts);
//  - the GROUND RING round the terminal's grid (outdoor-lit), the SOUTH BUILDING'S ROOF (it has no walkable roof storey: a membrane with
//    parapets, plant housings and a lift overrun) and the OUTER SHELLS of both buildings (a facade with window bands on the grid's
//    outer faces, from the ground to the parapets: seen over the parapets from the roof garden and through the gables);
//  - the FAR SKYLINE: the approved city models reused as they are (the Reactor surface's Meshy ruined-city kit and the Office ruins:
//    world/reactor/surfaceKit.ts SURFACE_KIT entries, maps kept; no new art), in two rings round the terminal — mid-rise ruins near,
//    tall towers far out in the haze — instanced per model part, front toward the terminal. A model not delivered drops out.
// Every exterior mesh renders with every storey (userData.levels) and is never occluded (userData.noOcclusion): the Mall exterior's
// rule — the culler's fog distance still drops what the haze hides. The plan is PURE and deterministic from the layout seed.

import * as THREE from 'three';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import type {StationLayout} from '../gen/stationTypes';
import {CELL} from '../gen/grid';
import {mulberry32} from '../core/rng';
import {SURFACE_KIT, type SurfaceKitEntry} from './reactor/surfaceKit';
import {modelParts} from './exterior';
import {OUTDOOR_ALBEDO, TERMINAL_ORDER, TERMINAL_SKY, TERMINAL_U, terminalMaterials} from './terminalMaterials';
import {TMesh} from './terminalMesh';
import type {WorldMaterials} from './materials';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {Fn, abs, float, mix, normalWorld, positionWorld, smoothstep, texture, uv, vec3, vec4} from 'three/tsl';
import {wmNoise} from './surfaceNodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const n = (x: unknown): N => x;

/** Skyline rings (m outside the grid footprint), cell size, fill share, scale band, triangle budgets. */
export const TERMINAL_SKYLINE = {
  near: {from: 22, to: 70, cell: 34, fill: 0.62, tris: 150_000, ids: ['cityApartment', 'ruinedMidrise', 'cityGarage'] as const},
  far: {from: 85, to: 240, cell: 48, fill: 0.5, tris: 260_000, ids: ['skyHighrise', 'skyTower', 'skyApartment', 'skyMidrise'] as const},
  groundR: 420,
} as const;

/** Every lazy-library key the skyline may draw (game.ts sectionModelKeys on a terminal layout). */
export const TERMINAL_SKYLINE_KEYS: readonly string[] = [...new Set([...TERMINAL_SKYLINE.near.ids, ...TERMINAL_SKYLINE.far.ids]
  .map(id => SURFACE_KIT.find(e => e.id === id)).filter((e): e is SurfaceKitEntry => !!e && !!e.url).map(e => e.key))];

/** game.ts sectionModelKeys hook: the skyline's models on a terminal layout, none elsewhere. */
export const terminalModelKeysFor = (layout: {terminal?: unknown}): readonly string[] => (layout.terminal ? TERMINAL_SKYLINE_KEYS : []);

export interface SkylinePlacement { entry: string; key: string; x: number; y: number; z: number; yaw: number; s: number; band: 'near' | 'far' }

export interface SkylinePlan { centre: {x: number; z: number}; foot: {x0: number; z0: number; x1: number; z1: number}; placements: SkylinePlacement[]; tris: number }

/** Distance from (x, z) to rect r (0 inside). */
const outside = (r: {x0: number; z0: number; x1: number; z1: number}, x: number, z: number) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

/** The skyline round a terminal (`available(key)`: the model is loaded). Deterministic from the layout seed. */
export function skylinePlan(layout: Pick<StationLayout, 'seed' | 'grid'>, available: (key: string) => boolean = () => true): SkylinePlan {
  const foot = {x0: 0, z0: 0, x1: layout.grid.w * CELL, z1: layout.grid.h * CELL};
  const cx = (foot.x0 + foot.x1) / 2, cz = (foot.z0 + foot.z1) / 2;
  const rng = mulberry32(((layout.seed >>> 0) ^ 0x5ca11e) >>> 0 || 1);
  const placements: SkylinePlacement[] = [];
  let tris = 0;
  for (const band of ['near', 'far'] as const) {
    const R = TERMINAL_SKYLINE[band];
    const list = R.ids.map(id => SURFACE_KIT.find(e => e.id === id)).filter((e): e is SurfaceKitEntry => !!e && !!e.url && available(e.key));
    if (!list.length) continue;
    let left: number = R.tris;
    const cells: [number, number][] = [];
    for (let z = foot.z0 - R.to; z < foot.z1 + R.to; z += R.cell) for (let x = foot.x0 - R.to; x < foot.x1 + R.to; x += R.cell) {
      const px = x + R.cell * (0.25 + rng() * 0.5), pz = z + R.cell * (0.25 + rng() * 0.5), d = outside(foot, px, pz);
      if (d >= R.from && d <= R.to) cells.push([px, pz]);
    }
    cells.sort((a, b) => Math.floor(outside(foot, a[0], a[1]) / 25) - Math.floor(outside(foot, b[0], b[1]) / 25) || rng() - 0.5);
    for (const [px, pz] of cells) {
      if (rng() > R.fill) continue;
      const e = list[Math.floor(rng() * list.length)];
      if (e.tris > left) continue;
      left -= e.tris;
      tris += e.tris;
      const s = e.scale[0] + rng() * (e.scale[1] - e.scale[0]);
      const yaw = Math.atan2(cx - px, cz - pz) + (e.front === 1 ? 0 : Math.PI) + (rng() - 0.5) * 0.6;
      placements.push({entry: e.id, key: e.key, x: px, y: band === 'near' ? -0.15 * e.dims[1] * s * rng() : 0, z: pz, yaw, s, band});
    }
  }
  return {centre: {x: cx, z: cz}, foot, placements, tris};
}

const modelMats = new Map<string, MeshBasicNodeMaterial>();
/** A skyline model's material: its own base colour map x the overcast hemisphere (unlit), a little darker with distance, fog on. */
function skylineMaterial(src: THREE.Material): MeshBasicNodeMaterial {
  const std = src as THREE.MeshStandardMaterial;
  const map = std.map ?? null, side = src.side ?? THREE.FrontSide;
  const key = `${side}:${map ? map.uuid : (std.color ?? new THREE.Color(0x777777)).getHexString()}`;
  let m = modelMats.get(key);
  if (m) return m;
  const tint = std.color ?? new THREE.Color(0xffffff);
  m = new MeshBasicNodeMaterial({name: 'terminal-skyline', side});
  m.color = tint.clone();
  m.colorNode = Fn(() => {
    const albedo = n(map ? n(texture(map, uv())).rgb.mul(vec3(tint.r, tint.g, tint.b)) : vec3(tint.r, tint.g, tint.b));
    const nn = n(normalWorld);
    const vert = n(float(1).sub(abs(n(nn).y)));
    const streak = n(smoothstep(0.55, 0.85, n(wmNoise(n(vec3(n(positionWorld).x.add(n(positionWorld).z).mul(1.7), n(positionWorld).y.mul(0.08), 2.1)))))).mul(vert).mul(0.28);
    return vec4(n(albedo).mul(float(0.88).sub(streak)).mul(mix(TERMINAL_U.hemiBottom, TERMINAL_U.hemiTop, n(nn).y.mul(0.5).add(0.5))), 1);
  })();
  modelMats.set(key, m);
  m.addEventListener('dispose', () => { if (modelMats.get(key) === m) modelMats.delete(key); });
  return m;
}

export interface ExteriorStats { dome: number; shellTris: number; roofTris: number; groundTris: number; skylineModels: number; skylineInstances: number; skylineTris: number; missing: string[] }

/**
 * Builds the exterior into `add` (meshes tagged with every storey, never occluded). `models`: the builder's loaded model record.
 * `south`: the south building's roof rect (m) and its roof height; `tops`: the outer shell tops per side (m).
 */
export function buildTerminalExterior(layout: StationLayout, mats: WorldMaterials, models: Readonly<Record<string, GLTF | undefined>>, add: (m: THREE.Mesh | null) => void,
  o: {levels: readonly number[]; south: {x0: number; z0: number; x1: number; z1: number; y: number} | null; northTop: number; southTop: number; hall: {x0: number; x1: number; z0: number; z1: number};
    foot: {x0: number; z0: number; x1: number; z1: number}; gableBase: number}): ExteriorStats {
  const M = terminalMaterials(mats);
  const tag = (m: THREE.Mesh | null) => { if (m) { m.userData.levels = [...o.levels]; m.userData.noOcclusion = true; } return m; };
  const st: ExteriorStats = {dome: 0, shellTris: 0, roofTris: 0, groundTris: 0, skylineModels: 0, skylineInstances: 0, skylineTris: 0, missing: []};
  const W = layout.grid.w * CELL, H = layout.grid.h * CELL;
  // --- the sky dome (fixed over the hall's centre: the camera far plane covers it from anywhere in the grid) ---
  {
    const g = new THREE.SphereGeometry(TERMINAL_SKY.dome, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
    g.deleteAttribute('uv');
    const dome = new THREE.Mesh(g, M.sky);
    dome.position.set(W / 2, 0, H / 2);
    dome.name = 'terminal-sky';
    dome.renderOrder = TERMINAL_ORDER.sky;
    dome.frustumCulled = false;
    dome.matrixAutoUpdate = false;
    dome.updateMatrix();
    add(tag(dome));
    st.dome = 1;
  }
  // --- the ground ring (outside the terminal's footprint) ---
  const F = o.foot;
  {
    const q = new TMesh();
    q.color = OUTDOOR_ALBEDO.ground;
    const R = TERMINAL_SKYLINE.groundR, y = -0.05, cx = W / 2, cz = H / 2;
    const O = {x0: cx - R, z0: cz - R, x1: cx + R, z1: cz + R};
    const up = [0, 1, 0];
    for (const [ax, az, bx, bz] of [[O.x0, O.z0, O.x1, F.z0], [O.x0, F.z1, O.x1, O.z1], [O.x0, F.z0, F.x0, F.z1], [F.x1, F.z0, O.x1, F.z1]]) {
      q.quad([[ax, y, az], [bx, y, az], [bx, y, bz], [ax, y, bz]], up, [[ax, az], [bx, az], [bx, bz], [ax, bz]]);
    }
    st.groundTris = q.triangles;
    add(tag(q.mesh(M.outdoor, 'terminal-ground', {})));
  }
  // --- the outer shells: the footprint's four outer faces (just outside them), ground to the parapet line, window bands every storey ---
  {
    const q = new TMesh();
    const band = (axis: 'x' | 'z', c: number, nrm: number, s0: number, s1: number, top: number) => {
      const P = (s: number, y: number): [number, number, number] => (axis === 'x' ? [c, y, s] : [s, y, c]);
      const nn = axis === 'x' ? [nrm, 0, 0] : [0, 0, nrm];
      // storey bands: a solid spandrel and a dark window band per 6 m storey, a plain parapet on top
      for (let y = 0; y < top - 0.01;) {
        const win = y + 1.1 < top - 1.5;
        const y1 = Math.min(top, win ? y + 1.1 : top);
        q.color = OUTDOOR_ALBEDO.shell;
        q.quad([P(s0, y), P(s1, y), P(s1, y1), P(s0, y1)], nn, [[s0, y], [s1, y], [s1, y1], [s0, y1]]);
        if (!win) break;
        const y2 = Math.min(top, y + 6);
        q.color = OUTDOOR_ALBEDO.shellBand;
        q.quad([P(s0, y1), P(s1, y1), P(s1, y2 - 0.9), P(s0, y2 - 0.9)], nn, [[s0, y1], [s1, y1], [s1, y2 - 0.9], [s0, y2 - 0.9]]);
        q.color = OUTDOOR_ALBEDO.shell;
        q.quad([P(s0, y2 - 0.9), P(s1, y2 - 0.9), P(s1, y2), P(s0, y2)], nn, [[s0, y2 - 0.9], [s1, y2 - 0.9], [s1, y2], [s0, y2]]);
        y = y2;
      }
    };
    const hz0 = o.hall.z0, hz1 = o.hall.z1, e = 0.03;
    // north face, south face, the building ends beside the gables (outside the hall's z span)
    band('z', F.z0 - e, -1, F.x0 - e, F.x1 + e, o.northTop);
    band('z', F.z1 + e, 1, F.x0 - e, F.x1 + e, o.southTop);
    for (const [x, nx] of [[F.x0 - e, -1], [F.x1 + e, 1]] as const) {
      band('x', x, nx, F.z0 - e, hz0, o.northTop);
      band('x', x, nx, hz1, F.z1 + e, o.southTop);
      // the gable ends: the concrete base below the glazing (seen from outside only)
      q.color = OUTDOOR_ALBEDO.coping;
      q.quad([[x, 0, hz0], [x, 0, hz1], [x, o.gableBase, hz1], [x, o.gableBase, hz0]], [nx, 0, 0], [[hz0, 0], [hz1, 0], [hz1, o.gableBase], [hz0, o.gableBase]]);
    }
    st.shellTris = q.triangles;
    add(tag(q.mesh(M.outdoor, 'terminal-shells', {})));
  }
  // --- the south building's roof: membrane, parapets, plant housings, a lift overrun ---
  if (o.south) {
    const S = o.south, q = new TMesh(), up = [0, 1, 0];
    q.color = OUTDOOR_ALBEDO.membrane;
    q.quad([[S.x0, S.y, S.z0], [S.x1, S.y, S.z0], [S.x1, S.y, S.z1], [S.x0, S.y, S.z1]], up, [[S.x0, S.z0], [S.x1, S.z0], [S.x1, S.z1], [S.x0, S.z1]]);
    q.color = OUTDOOR_ALBEDO.coping;
    const ph = 1.1, pt = 0.3;
    q.box((S.x0 + S.x1) / 2, S.y + ph / 2, S.z0 + pt / 2, S.x1 - S.x0, ph, pt);
    q.box((S.x0 + S.x1) / 2, S.y + ph / 2, S.z1 - pt / 2, S.x1 - S.x0, ph, pt);
    q.box(S.x0 + pt / 2, S.y + ph / 2, (S.z0 + S.z1) / 2, pt, ph, S.z1 - S.z0);
    q.box(S.x1 - pt / 2, S.y + ph / 2, (S.z0 + S.z1) / 2, pt, ph, S.z1 - S.z0);
    const rng = mulberry32(((layout.seed >>> 0) ^ 0x50f7) >>> 0 || 1);
    q.color = OUTDOOR_ALBEDO.shell;
    for (let k = 0; k < 7; k++) {
      const w = 3 + rng() * 5, d = 2.5 + rng() * 3, h = 1.4 + rng() * 2.2;
      const x = S.x0 + 4 + w / 2 + rng() * (S.x1 - S.x0 - 8 - w), z = S.z0 + 5 + d / 2 + rng() * (S.z1 - S.z0 - 9 - d);
      q.box(x, S.y + h / 2, z, w, h, d);
    }
    q.box(S.x0 + (S.x1 - S.x0) * 0.62, S.y + 2.4, S.z0 + (S.z1 - S.z0) * 0.55, 4.5, 4.8, 4.5);
    st.roofTris = q.triangles;
    add(tag(q.mesh(M.outdoor, 'terminal-south-roof', {})));
  }
  // --- the far skyline: instanced per model part ---
  const plan = skylinePlan(layout, k => !!models[k]);
  const byKey = new Map<string, SkylinePlacement[]>();
  for (const p of plan.placements) { let l = byKey.get(p.key); if (!l) byKey.set(p.key, (l = [])); l.push(p); }
  for (const id of new Set([...TERMINAL_SKYLINE.near.ids, ...TERMINAL_SKYLINE.far.ids])) { const e = SURFACE_KIT.find(q => q.id === id); if (e && !models[e.key]) st.missing.push(e.key); }
  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), sv = new THREE.Vector3(), tv = new THREE.Vector3(), upV = new THREE.Vector3(0, 1, 0);
  for (const [key, list] of byKey) {
    const gltf = models[key];
    if (!gltf) continue;
    st.skylineModels++;
    for (const [pi, part] of modelParts(gltf).entries()) {
      const im = new THREE.InstancedMesh(part.geometry, skylineMaterial(part.material), list.length);
      list.forEach((p, i) => im.setMatrixAt(i, m4.compose(tv.set(p.x, p.y, p.z), qt.setFromAxisAngle(upV, p.yaw), sv.set(p.s, p.s, p.s)).clone().multiply(part.matrix)));
      im.instanceMatrix.needsUpdate = true;
      im.name = `terminal-skyline-${key}-${pi}`;
      im.renderOrder = TERMINAL_ORDER.skyline;
      im.castShadow = im.receiveShadow = false;
      im.computeBoundingSphere();
      im.computeBoundingBox();
      im.matrixAutoUpdate = false;
      add(tag(im));
      st.skylineInstances += list.length;
      st.skylineTris += ((part.geometry.index ? part.geometry.index.count : part.geometry.attributes.position.count) / 3) * list.length;
    }
  }
  return st;
}
