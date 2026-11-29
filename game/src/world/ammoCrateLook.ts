// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): THE WHEELED AMMO CRATE's LOAD — what stands on the fuel dolly's hand
// truck for the train-equipment kind 'ammo-crate' (craft/equipment.ts; world/trainEquipmentModel.ts keeps the truck exactly as the fuel
// dolly draws it and places this on its nose plate).
//
// Task studio-surface-military-base-meshy-auth-recovery-20261128-235333-01 (lane CRATE; user: "re-work any hand made items"): the crate is
// the accepted MESHY model (assets/ammoCrate.generated.ts AMMO_CRATE_MODEL: Meshy T2.5 image-to-3D of a Codex initial design, its own PBR
// maps kept; cooked by tools/asset-pipeline/props/build-ammo-crate.mjs) — an olive-drab steel ammunition crate with two front draw latches,
// side handles and corner guards. It replaces the earlier authored pressed-steel crate (no box drawing is left here). The model loads
// through the prop library with the car's other models (world/playerTrain.ts PLAYER_TRAIN_MODEL_FILES: every station that parks the train)
// and with the district cargo (world/surface/cargo.ts cargoModelKeys) — wherever a crate can stand. Until it is there (Node tests, a
// failed fetch) world/trainEquipmentModel.ts draws the measured stand-in box, as for every module, and rebuilds the view when it arrives.
//
// FRAME (the model's, metres): origin = the bottom centre of its bounds, +Y up, +Z = the front (the latches; the dolly's front), X across.
// The view puts it at (0, AMMO_CRATE_LOOK.y, AMMO_CRATE_LOOK.z) in the dolly frame — measured by the cook against the hand truck's cooked
// model: its body's floor on the nose plate (the bottom runners straddle the plate), every part 4 mm in front of the truck's wheels and
// uprights shut and through the lid's whole stroke, inside the dolly's 0.36 m footprint circle. The LID is the model's own node
// 'ammo-crate-lid' (its origin on the hinge line along X at the lid's top-back edge): rotation.x from 0 (shut) to -lidOpen (up and over,
// nothing of it behind the hinge plane) — the store view opens it (world/trainEquipment.ts setLid; the Lockbox lid's stroke). A plain dark
// LINER lines the open-topped body's cavity (untextured, as the train Lockbox's: the open lid never shows the model's inside faces).
//
// Prop rules (root CLAUDE.md): rule 1 — the crate is storage and OPENS (its finite contents are its slots, the store view); rule 4 —
// nothing loose is baked in (the cavity is empty: the ammunition is the unit's real stacks, never drawn); rule 5 — real size, checked
// beside a runtime-scaled zombie (tests/ammo-crate-look.preview.test.ts through tools/asset-pipeline/props/scale-check.mjs;
// docs/prop-affordances.md).

import * as THREE from 'three';
import {AMMO_CRATE_MEASURED, AMMO_CRATE_MODEL} from '../assets/ammoCrate.generated';

/** The crate model's prop-library key (world/trainEquipmentModel.ts equipmentModelKey). */
export const AMMO_CRATE_MODEL_KEY = AMMO_CRATE_MODEL.key;

/**
 * Where the model stands on the hand truck (the cook's measure): its origin in the DOLLY frame (y, z), its lid's hinge (model frame: the
 * lid node's origin), the lid's stroke (rad; the cook checks the clearance through it), the cavity the liner lines (model frame).
 */
export const AMMO_CRATE_LOOK = Object.freeze({
  y: AMMO_CRATE_MEASURED.mountY,
  z: AMMO_CRATE_MEASURED.mountZ,
  hinge: AMMO_CRATE_MEASURED.hinge,
  lidOpen: (AMMO_CRATE_MEASURED.lidOpenDeg * Math.PI) / 180,
  cavity: AMMO_CRATE_MEASURED.cavity,
});

/**
 * The crate's plan / height bounds in the DOLLY frame, the lid shut (everything of it: handles, latches, corner guards): the aim and
 * bullet box (world/trainEquipmentModel.ts equipmentBox) and the scale check read it.
 */
export const AMMO_CRATE_BOUNDS = (() => {
  const B = AMMO_CRATE_MEASURED.bounds, L = AMMO_CRATE_LOOK, r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  return Object.freeze({x0: B.x0, x1: B.x1, y0: r4(L.y + B.y0), y1: r4(L.y + B.y1), z0: r4(L.z + B.z0), z1: r4(L.z + B.z1)});
})();

// ---------------------------------------------------------------------------------------------------------------------
// The liner (one geometry, one plain material: shared by every crate)

let linerMat: THREE.MeshStandardMaterial | null = null;
let linerGeo: THREE.BufferGeometry | null = null;

/** The liner's material: dark, untextured (the train Lockbox liner's finish). */
export function ammoCrateLinerMaterial(): THREE.MeshStandardMaterial {
  if (linerMat) return linerMat;
  linerMat = new THREE.MeshStandardMaterial({color: 0x17150f, roughness: 0.95, metalness: 0.1});
  linerMat.name = 'ammo-crate-liner';
  return linerMat;
}

/**
 * The open cavity's lining (model frame): four inner walls facing in, the floor facing up and a rim at the body's top from the cavity's
 * edge out to the walls (hidden under the shut lid).
 */
export function ammoCrateLinerGeometry(): THREE.BufferGeometry {
  if (linerGeo) return linerGeo;
  const {x0, x1, y0, y1, z0, z1} = AMMO_CRATE_LOOK.cavity, B = AMMO_CRATE_MEASURED.body;
  const ox0 = B.x0 + 0.002, ox1 = B.x1 - 0.002, oz0 = B.z0 + 0.002, oz1 = B.z1 - 0.002;
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]) => {
    const i = pos.length / 3;
    for (const p of [a, b, c, d]) pos.push(p[0], p[1], p[2]);
    for (let k = 0; k < 4; k++) nor.push(n[0], n[1], n[2]);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  // (windings: counter-clockwise seen from inside the cavity / from above)
  quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, 1]); // back wall, faces +Z
  quad([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [0, 0, -1]); // front wall, faces -Z
  quad([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [1, 0, 0]); // left, faces +X
  quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [-1, 0, 0]); // right, faces -X
  quad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [0, 1, 0]); // floor
  quad([ox0, y1, z0], [ox1, y1, z0], [ox1, y1, oz0], [ox0, y1, oz0], [0, 1, 0]); // rim: back strip
  quad([ox0, y1, oz1], [ox1, y1, oz1], [ox1, y1, z1], [ox0, y1, z1], [0, 1, 0]); // front strip
  quad([ox0, y1, z1], [x0, y1, z1], [x0, y1, z0], [ox0, y1, z0], [0, 1, 0]); // left strip
  quad([x1, y1, z1], [ox1, y1, z1], [ox1, y1, z0], [x1, y1, z0], [0, 1, 0]); // right strip
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  linerGeo = g;
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// The view

const templates = new WeakMap<THREE.Object3D, THREE.Group>();

/**
 * The crate's view template for a loaded model scene (model frame; built once per scene, cloned per crate: the model's geometry /
 * material shared). Children: the model (its 'ammo-crate-body' and 'ammo-crate-lid' nodes) and the liner 'ammo-crate-liner'.
 */
function crateTemplate(scene: THREE.Object3D): THREE.Group {
  let g = templates.get(scene);
  if (g) return g;
  g = new THREE.Group();
  g.name = 'ammo-crate';
  const model = scene.clone(true);
  model.name = 'ammo-crate-model';
  g.add(model);
  const liner = new THREE.Mesh(ammoCrateLinerGeometry(), ammoCrateLinerMaterial());
  liner.name = 'ammo-crate-liner';
  g.add(liner);
  templates.set(scene, g);
  return g;
}

/**
 * One crate's load from the loaded model scene (a clone of the template: shared geometry / materials) and its lid pivot (null: the scene
 * lacks the 'ammo-crate-lid' node — it is then drawn shut, never a crash).
 */
export function buildAmmoCrate(scene: THREE.Object3D): {group: THREE.Group; lid: THREE.Object3D | null} {
  const group = crateTemplate(scene).clone(true);
  const lid = group.getObjectByName('ammo-crate-lid') ?? null;
  if (lid) lid.rotation.set(0, 0, 0);
  return {group, lid};
}
