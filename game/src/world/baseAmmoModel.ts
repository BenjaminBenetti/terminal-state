// Task studio-surface-military-base-20261128-204709-01 (lane ARMS): the pickup / lot / icon look of the base-only .50 AE rounds
// (items/baseArmsItems.ts, item ammo_50ae). No new asset: the approved 5.56 ammo can (lane AMMO's Meshy T2.5 model, manifest key
// item_ammo_556, its own maps kept) fitted smaller (items.ts ITEM_DIMS.ammo_50ae: 0.8 of the 5.56 can), its materials cloned with a warm
// brown tint so it does not read as the green 5.56 can, and a RUNTIME ".50 AE" label (dynamic text, a canvas label like the procedural
// supply boxes' — world/canvasTextures.ts pickupLabel) laid over the can's two caliber stencil panels, front (+Z) and back (-Z).
// The label needs a DOM canvas: without one (Node tests) the can is drawn without it. Without the can model (not loaded) the fallback is
// a labelled procedural box at the same size. Origin bottom-centre, front +Z, metres (the item-model convention of world/pickups.ts).
import * as THREE from 'three';
import {pickupLabel} from './canvasTextures';

/** The can's tint (multiplies its own base colour map): olive green -> a warm drab brown. */
export const BASE_50_TINT = 0xc8a070;
/** The label colours: dark stencil field, brass lettering. */
const LABEL_BG = '#2a271d', LABEL_FG = '#d8b04a';
/**
 * The 5.56 can's stencil panel (measured on the can model at its runtime size, items.ts ITEM_DIMS.ammo_556: centre y 0.084 m, 0.115 x
 * 0.085 m, on its +Z / -Z faces at z +-0.0381) — scaled with the can (0.8): where the ".50 AE" labels lie.
 */
const PANEL = {w: 0.115, h: 0.085, y: 0.084, z: 0.0381};
const CAN_SCALE = 0.8;
export const BASE_50_SOURCE = 'models.item_ammo_556 (generated) at 0.8 scale + a warm tint and a runtime ".50 AE" label (lane ARMS)';

const canDraw = (): boolean => typeof document !== 'undefined' && typeof document.createElement === 'function';

/** The two runtime label planes over the can's caliber panels (none without a DOM canvas). */
function labels(): THREE.Object3D[] {
  if (!canDraw()) return [];
  const map = pickupLabel('.50 AE', LABEL_BG, LABEL_FG, 50);
  const mat = new THREE.MeshStandardMaterial({map, roughness: 0.75, metalness: 0.1});
  const geo = new THREE.PlaneGeometry(PANEL.w * CAN_SCALE, PANEL.h * CAN_SCALE);
  const out: THREE.Object3D[] = [];
  for (const side of [1, -1]) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, PANEL.y * CAN_SCALE, side * (PANEL.z * CAN_SCALE + 0.0008));
    if (side < 0) m.rotation.y = Math.PI;
    m.name = side > 0 ? 'label50Front' : 'label50Back';
    out.push(m);
  }
  return out;
}

/**
 * The .50 AE can: `can` = the 5.56 can model already fitted to ITEM_DIMS.ammo_50ae (world/pickups.ts fitItemModel), or null for the
 * fallback box. Returns a new group (the can's materials are cloned and tinted, its geometry shared).
 */
export function base50AmmoModel(can: THREE.Object3D | null): THREE.Object3D {
  const g = new THREE.Group();
  g.name = 'ammo_50ae';
  if (can) {
    can.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const tint = (x: THREE.Material) => {
        const c = x.clone() as THREE.MeshStandardMaterial;
        if (c.color) c.color.multiply(new THREE.Color(BASE_50_TINT));
        return c;
      };
      m.material = Array.isArray(m.material) ? m.material.map(tint) : tint(m.material);
    });
    g.add(can);
  } else {
    const side = new THREE.MeshStandardMaterial({color: 0x5a4a32, roughness: 0.6, metalness: 0.3});
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.1316, 0.14, 0.061), side);
    box.position.y = 0.07;
    g.add(box);
  }
  for (const l of labels()) g.add(l);
  return g;
}
