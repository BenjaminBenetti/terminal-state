// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): THE WHEELED AMMO CRATE's LOAD — what stands on the fuel dolly's hand
// truck for the train-equipment kind 'ammo-crate' (craft/equipment.ts; world/trainEquipmentModel.ts places it on the nose plate and keeps
// the truck exactly as the fuel dolly draws it). Lead's asset plan (2026-11-28): no new model or image — the crate's FINAL look is composed
// from approved existing assets: an AUTHORED pressed-steel ammunition crate in the drawing style of the Surface Run checkpoint's military
// crate (world/openablesSpec.ts srMilitaryCrate: a carcass of plain boxes, steel corner brackets, end grips, a hasp / latches, a lid on a
// back hinge), in EXISTING approved surface sets (world/canvasTextures.ts; no new static art):
//  - 'olive'  — the painted-panel set tinted olive drab: exactly the Surface kit's olive enamel (world/surface/kit.ts KIT_MATERIALS.olive:
//               the field radio's case, the map table's steel), the crate's sheet steel, lid and pressed beads;
//  - 'steel'  — the painted-steel set in the openables' accent steel (world/openables.ts role 'accent'): corner brackets, runners, hinge
//               knuckles, latches, the ratchet buckle;
//  - 'strap'  — the moulded-plastic set near black (rubber / webbing): the ratchet strap round the crate and the uprights, the end grips,
//               the lid's carry handle, the dark cavity liner.
// The sets are UV-MAPPED per box face at their own span (metres per repeat), NOT world-mapped: the crate rolls about, and a world-mapped
// set would swim over a moving body. One geometry per (part, set) — merged boxes — and one material per set, shared by every crate.
//
// FRAME (crate-local, metres): origin = the bottom centre of the crate's BACK face, +Y up, +Z = the front (the latches; the dolly's front),
// X across. The view puts it at (0, CART_LOOK.plateTop, AMMO_CRATE_LOOK.back) in the dolly frame: standing on the nose plate, its back
// 2 mm in front of the hand truck's wheels (TRUCK_ENVELOPE, measured from the model), the ratchet strap round it and the uprights above the
// wheels. The LID is its own part on a back hinge along X at the lid plate's top-back edge (AMMO_CRATE_LOOK.hinge): rotation.x from 0 (shut)
// to -lidOpen (up and over, nothing of it swinging back into the uprights) — the store view opens it (world/trainEquipment.ts setLid; the
// Lockbox lid's stroke). Clearance against the truck model (shut and open) is pinned in tests/ammo-crate-look.test.ts.
//
// Prop rules (root CLAUDE.md): rule 1 — the crate is storage and OPENS (the hinged lid over the cavity; its finite contents are its slots,
// the store view); rule 4 — nothing loose is baked in (the cavity is empty: the ammunition is the unit's real stacks, never drawn boxes);
// rule 5 — real size, checked beside a runtime-scaled zombie (tests/ammo-crate-look.preview.test.ts through tools/asset-pipeline/props/
// scale-check.mjs; docs/prop-affordances.md).

import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {surface, type SurfaceName} from './canvasTextures';
import {CART_LOOK} from './fuelCartModel';

/** The crate's three finishes (existing sets; see the header). */
export type CrateSet = 'olive' | 'steel' | 'strap';
/** One authored box: its set, its part (the body, or the lid in the hinge's frame) and its extent (crate-local / hinge-local, m). */
export interface CrateBox { set: CrateSet; part: 'body' | 'lid'; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

/**
 * The hand truck model's measured envelope next to the load (tools: the scale check / tests/ammo-crate-look.test.ts measure p7-hand-truck-
 * t25.glb, model frame = the dolly frame minus CART_LOOK.truckZ in z): the WHEELS' front reaches z -0.0487 at axle height (|x| 0.17-0.26,
 * up to y 0.295); the UPRIGHTS' back face is at z -0.0967 (|x| 0.123-0.164).
 */
export const TRUCK_ENVELOPE = Object.freeze({wheelFront: -0.0487, wheelTop: 0.295, wheelX: [0.17, 0.26] as const, uprightBack: -0.0967});

/**
 * The crate's measured layout: w across, h tall (runners to the lid's top), d deep (back face to front face, sheet only); the lid's
 * thickness (`lidT`; its plate `lidPlate`); the body's top (`top`); the lid's HINGE axis along X at the lid plate's top-back edge (`hinge`,
 * crate-local: opening it swings everything of the lid up and forward, nothing back into the uprights); the back face's z in the DOLLY
 * frame (`back`: 2 mm in front of the truck's wheels, ~2 cm in front of its uprights); the lid's opening stroke (rad). A steel ammunition
 * crate of a few cans' size, 0.50 x 0.46 x 0.32 m (every part inside the dolly's 0.36 m footprint circle).
 */
export const AMMO_CRATE_LOOK = (() => {
  const w = 0.5, h = 0.46, d = 0.32, lidT = 0.05, lidPlate = 0.0275, skid = 0.022, wall = 0.018;
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  return Object.freeze({
    w, h, d, lidT, lidPlate, skid, wall, top: r4(h - lidT),
    hinge: Object.freeze({y: r4(h - lidT + lidPlate), z: -0.008}),
    /**
     * The crate's back face in the dolly frame (z): its back corner brackets (12 mm proud of it) 2 mm in front of the hand truck's wheels
     * (TRUCK_ENVELOPE).
     */
    back: r4(CART_LOOK.truckZ + TRUCK_ENVELOPE.wheelFront + 0.002 + 0.012),
    /** The lid's stroke: up and forward-over to 78 degrees (rad). */
    lidOpen: (78 * Math.PI) / 180,
  });
})();

/** The crate's boxes (crate-local; lid boxes in the hinge frame). Pure data: the view, the aim box and the scale check read the same list. */
export const AMMO_CRATE_BOXES: readonly CrateBox[] = (() => {
  const {w, d, lidT, lidPlate: pt, skid, wall, top, hinge, back} = AMMO_CRATE_LOOK, hw = w / 2, out: CrateBox[] = [];
  const B = (set: CrateSet, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, part: 'body' | 'lid' = 'body') => {
    // (a lid box is authored from the body's top-back edge, like the body; stored in the hinge frame)
    const dy = part === 'lid' ? top - hinge.y : 0, dz = part === 'lid' ? -hinge.z : 0, r5 = (v: number) => Math.round(v * 1e5) / 1e5;
    out.push({set, part, x0: r5(Math.min(x0, x1)), y0: r5(Math.min(y0, y1) + dy), z0: r5(Math.min(z0, z1) + dz),
      x1: r5(Math.max(x0, x1)), y1: r5(Math.max(y0, y1) + dy), z1: r5(Math.max(z0, z1) + dz)});
  };
  // the carcass: two steel runners, the floor, four walls (sheet steel)
  for (const sx of [-1, 1]) B('steel', sx * (hw - 0.1), 0, 0.012, sx * (hw - 0.04), skid, d - 0.012);
  B('olive', -hw, skid, 0, hw, skid + wall, d);
  B('olive', -hw, skid + wall, d - wall, hw, top, d); // front
  B('olive', -hw, skid + wall, 0, hw, top, wall); // back
  for (const sx of [-1, 1]) B('olive', sx * hw, skid + wall, wall, sx * (hw - wall), top, d - wall); // ends
  // the dark cavity liner on the floor (what an open lid shows: an empty lined box; the stock is the unit's slots, never drawn)
  B('strap', -hw + wall, skid + wall, wall, hw - wall, skid + wall + 0.003, d - wall);
  // pressed stiffening beads round the body (two bands, 8 mm proud)
  for (const [y0, y1] of [[0.135, 0.16], [0.3, 0.325]] as const) {
    B('olive', -hw, y0, d, hw, y1, d + 0.008);
    B('olive', -hw, y0, -0.008, hw, y1, 0);
    for (const sx of [-1, 1]) B('olive', sx * hw, y0, 0, sx * (hw + 0.008), y1, d);
  }
  // steel corner brackets on the four vertical edges (an L of two plates each)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const zf = sz > 0 ? d : 0, out1 = sz > 0 ? d + 0.012 : -0.012;
    B('steel', sx * (hw + 0.012), skid, zf, sx * (hw - 0.05), top, out1);
    B('steel', sx * hw, skid, sz > 0 ? d - 0.05 : 0.05, sx * (hw + 0.012), top, out1);
  }
  // the end grips (above the strap): two steel cleats and a black grip bar on each end
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) B('steel', sx * (hw + 0.008), 0.335, d / 2 + sz * 0.1 - 0.015, sx * (hw + 0.034), 0.37, d / 2 + sz * 0.1 + 0.015);
    B('strap', sx * (hw + 0.016), 0.344, d / 2 - 0.085, sx * (hw + 0.034), 0.362, d / 2 + 0.085);
  }
  // the two front latches (clasp bodies just under the lid's catches)
  for (const sx of [-1, 1]) B('steel', sx * 0.13, top - 0.07, d + 0.012, sx * 0.19, top - 0.012, d + 0.024);
  // the ratchet strap round the crate and the truck's uprights — front, both ends, the band just behind the uprights' back face — above
  // the wheels' tops (TRUCK_ENVELOPE.wheelTop), between the two beads; its buckle on the front
  const sy0 = 0.235, sy1 = 0.28, bandZ = CART_LOOK.truckZ + TRUCK_ENVELOPE.uprightBack - back; // (the uprights' back face, crate-local)
  B('strap', -hw - 0.02, sy0, d + 0.012, hw + 0.02, sy1, d + 0.02);
  for (const sx of [-1, 1]) B('strap', sx * (hw + 0.012), sy0, bandZ - 0.008, sx * (hw + 0.02), sy1, d + 0.02);
  B('strap', -hw - 0.02, sy0, bandZ - 0.008, hw + 0.02, sy1, bandZ - 0.001);
  B('steel', -0.04, sy0 - 0.006, d + 0.02, 0.04, sy1 + 0.006, d + 0.038);
  // THE LID (authored from the body's top-back edge, stored in the hinge frame): the plate, its skirt over the walls, two beads, the
  // hinge knuckles (outboard of the uprights), the catches over the latches and a folding carry handle (between the uprights)
  B('olive', -hw - 0.008, 0, -0.008, hw + 0.008, pt, d + 0.008, 'lid');
  B('olive', -hw - 0.008, -0.034, d + 0.012, hw + 0.008, 0, d + 0.02, 'lid'); // front skirt (outside the corner brackets)
  for (const sx of [-1, 1]) B('olive', sx * (hw + 0.012), -0.034, -0.008, sx * (hw + 0.02), 0, d + 0.02, 'lid'); // end skirts
  for (const zc of [d * 0.3, d * 0.7]) B('olive', -hw + 0.04, pt, zc - 0.022, hw - 0.04, lidT, zc + 0.022, 'lid');
  for (const sx of [-1, 1]) B('steel', sx * 0.175, -0.012, -0.016, sx * 0.235, pt, 0.002, 'lid');
  for (const sx of [-1, 1]) B('steel', sx * 0.135, -0.03, d + 0.02, sx * 0.185, 0.012, d + 0.03, 'lid');
  for (const sx of [-1, 1]) B('steel', sx * 0.1, lidT, d / 2 - 0.012, sx * 0.085, lidT + 0.02, d / 2 + 0.012, 'lid');
  B('strap', -0.1, lidT + 0.02, d / 2 - 0.013, 0.1, lidT + 0.034, d / 2 + 0.013, 'lid');
  return Object.freeze(out);
})();

/**
 * The crate's plan / height bounds in the DOLLY frame, the lid shut (everything of it: strap, grips, latches): the aim and bullet box
 * (world/trainEquipmentModel.ts equipmentBox) and the scale check read it.
 */
export const AMMO_CRATE_BOUNDS = (() => {
  const L = AMMO_CRATE_LOOK, at = {y: CART_LOOK.plateTop, z: L.back};
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const b of AMMO_CRATE_BOXES) {
    const dy = b.part === 'lid' ? L.hinge.y : 0, dz = b.part === 'lid' ? L.hinge.z : 0;
    x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); y0 = Math.min(y0, b.y0 + dy); y1 = Math.max(y1, b.y1 + dy); z0 = Math.min(z0, b.z0 + dz); z1 = Math.max(z1, b.z1 + dz);
  }
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  return Object.freeze({x0: r4(x0), x1: r4(x1), y0: r4(y0 + at.y), y1: r4(y1 + at.y), z0: r4(z0 + at.z), z1: r4(z1 + at.z)});
})();

// ---------------------------------------------------------------------------------------------------------------------
// Materials (one per set, shared by every crate)

/**
 * Each finish: its existing set, tint and response, and the set's own real-world repeat (`span`, metres u x v: world/canvasTextures.ts
 * SurfaceSet.span — a unit test holds them equal) the box faces are UV-mapped at, so the sets' detail is at its authored size.
 */
export const AMMO_CRATE_SETS: Readonly<Record<CrateSet, {set: SurfaceName; color: number; roughness: number; metalness: number; span: readonly [number, number]}>> = Object.freeze({
  // the Surface kit's olive enamel (world/surface/kit.ts KIT_MATERIALS.olive): the painted-panel set tinted olive drab
  olive: {set: 'paintedPanel', color: 0x666b4c, roughness: 1, metalness: 0.1, span: [1.2, 1.2]},
  // the openables' accent steel (world/openables.ts role 'accent': the painted-steel set tinted the purpose shapes' default accent,
  // gen/purposeShapes.ts PURPOSE_ACCENT 0x8a8f94 — the charcoal set under the darker steelDark tint drew near black on the brackets)
  steel: {set: 'paintedSteel', color: 0x8a8f94, roughness: 0.6, metalness: 0.3, span: [1, 1]},
  // black webbing / rubber (the moulded-plastic set, near black, rough)
  strap: {set: 'plastic', color: 0x1d1e1b, roughness: 0.95, metalness: 0, span: [0.5, 0.5]},
});
const SET_OF = AMMO_CRATE_SETS;

let mats: Record<CrateSet, THREE.MeshStandardMaterial> | null = null;

/** The crate's materials (the sets' maps when a canvas exists; plain colours of the same finish otherwise — Node tests). */
export function ammoCrateMaterials(): Readonly<Record<CrateSet, THREE.MeshStandardMaterial>> {
  if (mats) return mats;
  const make = (k: CrateSet): THREE.MeshStandardMaterial => {
    const S = SET_OF[k];
    let maps: {map?: THREE.Texture; roughnessMap?: THREE.Texture; normalMap?: THREE.Texture} = {};
    if (typeof document !== 'undefined' && typeof (document as {createElement?: unknown}).createElement === 'function') {
      try {
        const s = surface(S.set);
        maps = {map: s.map, ...(s.roughnessMap ? {roughnessMap: s.roughnessMap} : {}), ...(s.normalMap ? {normalMap: s.normalMap} : {})};
      } catch { maps = {}; }
    }
    const m = new THREE.MeshStandardMaterial({color: S.color, roughness: S.roughness, metalness: S.metalness, ...maps});
    m.name = `ammo-crate-${k}`;
    return m;
  };
  mats = {olive: make('olive'), steel: make('steel'), strap: make('strap')};
  return mats;
}

// ---------------------------------------------------------------------------------------------------------------------
// Geometry

/**
 * A box's geometry at its place, its UVs in set repeats (span metres per repeat). Each face sits inside ONE repeat, offset per face (so
 * faces do not tile in step): a set's repeat edge — the painted panel's seam and fasteners at u = 0 — never crosses a crate face.
 */
function boxGeometry(b: CrateBox, span: readonly [number, number]): THREE.BufferGeometry {
  const sx = b.x1 - b.x0, sy = b.y1 - b.y0, sz = b.z1 - b.z0;
  const g = new THREE.BoxGeometry(sx, sy, sz);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // BoxGeometry's faces, 4 vertices each: +x, -x (u: z, v: y), +y, -y (u: x, v: z), +z, -z (u: x, v: y)
  const dims: [number, number][] = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  const frac = (v: number) => ((v % 1) + 1) % 1;
  for (let f = 0; f < 6; f++) {
    const U = dims[f][0] / span[0], V = dims[f][1] / span[1];
    const ou = 0.04 + frac(b.x0 * 7.31 + b.z0 * 3.17 + f * 0.37) * Math.max(0, 0.92 - U);
    const ov = 0.04 + frac(b.y0 * 5.13 + b.z1 * 2.71 + f * 0.61) * Math.max(0, 0.92 - V);
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, ou + uv.getX(i) * U, ov + uv.getY(i) * V);
    }
  }
  uv.needsUpdate = true;
  g.translate((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
  return g;
}

let template: THREE.Group | null = null;

/**
 * The crate's view template (crate frame; built once: geometry and materials shared by every clone). Children: the body's meshes and
 * the lid pivot 'ammo-crate-lid' (at the hinge line) with the lid's meshes.
 */
function crateTemplate(): THREE.Group {
  if (template) return template;
  const L = AMMO_CRATE_LOOK, M = ammoCrateMaterials();
  const g = new THREE.Group();
  g.name = 'ammo-crate';
  const lid = new THREE.Group();
  lid.name = 'ammo-crate-lid';
  lid.position.set(0, L.hinge.y, L.hinge.z);
  g.add(lid);
  for (const part of ['body', 'lid'] as const) for (const set of ['olive', 'steel', 'strap'] as const) {
    const list = AMMO_CRATE_BOXES.filter(b => b.part === part && b.set === set);
    if (!list.length) continue;
    const geos = list.map(b => boxGeometry(b, SET_OF[set].span));
    const merged = mergeGeometries(geos, false)!;
    for (const x of geos) x.dispose();
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, M[set]);
    mesh.name = `ammo-crate-${part}:${set}`;
    (part === 'lid' ? lid : g).add(mesh);
  }
  template = g;
  return g;
}

/** One crate's load (a clone of the template: shared geometry / materials) and its lid pivot. */
export function buildAmmoCrate(): {group: THREE.Group; lid: THREE.Object3D} {
  const group = crateTemplate().clone(true);
  return {group, lid: group.getObjectByName('ammo-crate-lid')!};
}
