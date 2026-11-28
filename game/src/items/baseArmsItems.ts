// Task studio-surface-military-base-20261128-204709-01 (lane ARMS): the Military Base's BASE-ONLY items — the three guns (WeaponDefs:
// weapons/baseArms.ts) and the hand cannon's .50 AE rounds (caliber '.50AE', items/calibers.ts BASE_CALIBER_IDS). items.ts spreads them into
// ITEMS after every existing item (catalogue order of the others unchanged). Ids: items/militaryBaseIds.ts.
// Ordinary items in every common path: the guns are kind 'weapon' (one per slot, `weaponId` the def; inventory / quick slots, bags, the
// Lockbox, train cargo, trades priced from their WeaponDef, save validation and uid cloning classify them by kind + WeaponDef, never by
// id); the rounds are kind 'ammo' (pockets first; reload / reserve / dry-fire / labels / prompts resolve them through their caliber).
// FOUND ONLY AT THE BASE: one of each gun lies in a version-3 district's Military Base as a layout pickup (lane GEN: SurfaceBase.finds, each
// with its matching box BASE_FIND_AMMO), and the .50 rounds also come in its ammo crates (lane CRATE). None of them is ever in a general
// loot table, genericAmmo, a weapon-find pool / variety identity, a merchant's stock draws, a recipe, the starter kit or the 1337 dev drop
// (market/trade/stock.ts weaponRows and items/devGrant.ts exclude BASE_ONLY_ITEM_IDS; tests/base-arms.test.ts walks every table). A player
// may still SELL one to a trader (priced from its def like every weapon).
// A leaf module: import only TYPES from items.ts.
import type {ItemDef, ItemDims} from './items';
import type {DamageClass, ItemPhysics} from '../damage/materials';
import {BASE_AMMO_50_ID, BASE_HANDCANNON_ID, BASE_LMG_ID, BASE_SHOTGUN_ID, BASE_WEAPON_IDS, type BaseWeaponId} from './militaryBaseIds';
import {BASE_ARMS_MODELS} from '../assets/baseArmsModels.generated';

/** HUD icon keys (ui/baseArmsIcons.ts): the gun ids themselves + the .50 AE box. */
export type BaseArmsIconKey = BaseWeaponId | 'ammo50ae';

/** Every base-only item id: the three guns, then their special ammunition. */
export const BASE_ONLY_ITEM_IDS: readonly string[] = [...BASE_WEAPON_IDS, BASE_AMMO_50_ID];
export const isBaseOnlyItem = (id: string | null | undefined): boolean => !!id && BASE_ONLY_ITEM_IDS.includes(id);

/** The .50 AE stack limit: three full Magistrate magazines. */
export const AMMO_50AE_STACK = 21;

const ISSUE = 'Military issue: found only at the base.';
const G = (id: BaseWeaponId, name: string, short: string, description: string): ItemDef =>
  ({id, name, short, kind: 'weapon', stackMax: 1, weaponId: id, icon: id, description: `${description} ${ISSUE}`});

export const BASE_ARMS_ITEMS: Readonly<Record<string, ItemDef>> = {
  [BASE_LMG_ID]: G(BASE_LMG_ID, 'Barrage — "Keeps their heads down"', 'Barrage',
    'Belt-fed 5.56×45mm light machine gun with a 100-round box, a heavy barrel and a folded bipod. Fully automatic for seconds at a time and hard-hitting through body armour — but it climbs if you hold it, it is heavy to carry and slow to raise, and changing the box takes a long time. Loads the same 5.56mm rounds as the automatic rifle.'),
  [BASE_SHOTGUN_ID]: G(BASE_SHOTGUN_ID, 'Breacher — "Door kicker"', 'Breacher',
    'Sawed-off semi-automatic 12-gauge combat shotgun with a pistol grip: four shells in a short box magazine and one in the chamber. It fires as fast as you can pull with the widest, shortest-reaching spread of any shotgun — devastating across a room, wasted down a corridor. Topped up shell by shell, quickly. Takes the same 12-gauge shells as the pump shotgun.'),
  [BASE_HANDCANNON_ID]: G(BASE_HANDCANNON_ID, 'Magistrate — "Final ruling"', 'Magistrate',
    'Heavy .50 Action Express hand cannon with a 7-round magazine. Every round hits harder than any other single shot and drives through body armour — and it kicks like a mule. Loads only .50 AE rounds.'),
  [BASE_AMMO_50_ID]: {id: BASE_AMMO_50_ID, name: '.50 AE rounds (.50 Action Express)', short: '.50 AE', kind: 'ammo', stackMax: AMMO_50AE_STACK, icon: 'ammo50ae', caliber: '.50AE',
    description: `Heavy .50 Action Express pistol cartridges in a small stencilled ammo can. They load the Magistrate hand cannon only. ${ISSUE}`},
};

/**
 * The matching box beside each base gun find (lane GEN places it next to the gun, like gen/weaponFinds.ts WEAPON_FIND_AMMO; the gun itself
 * comes with a full magazine): a full 100-round box for the Barrage, two reloads for the Breacher, two magazines for the Magistrate.
 */
export const BASE_FIND_AMMO: Readonly<Record<BaseWeaponId, readonly [itemId: string, count: number]>> = {
  [BASE_LMG_ID]: ['ammo_556', 100], [BASE_SHOTGUN_ID]: ['ammo_12ga', 10], [BASE_HANDCANNON_ID]: [BASE_AMMO_50_ID, 14],
};

/** Impact class of each as a loose item (damage/materials.ts ITEM_CLASS): steel guns; the .50 rounds come in a small steel can (the 5.56 can's). */
export const BASE_ARMS_CLASS: Readonly<Record<string, DamageClass>> = {
  [BASE_LMG_ID]: 'steel', [BASE_SHOTGUN_ID]: 'steel', [BASE_HANDCANNON_ID]: 'steel', [BASE_AMMO_50_ID]: 'sheetMetal',
};

/**
 * Rigid body of each as a loose item (damage/materials.ts ITEM_PHYSICS): real masses (kg) on a box collider like every gun — a loaded
 * belt-fed LMG ~8.2 (the heaviest loose weapon), a sawed-off semi-auto ~2.9, a .50 hand cannon ~2.0; a small steel can of .50 AE ~0.75.
 */
export const BASE_ARMS_PHYSICS: Readonly<Record<string, ItemPhysics>> = {
  [BASE_LMG_ID]: {mass: 8.2, shape: 'box', mat: 'heavy'}, [BASE_SHOTGUN_ID]: {mass: 2.9, shape: 'box', mat: 'heavy'},
  [BASE_HANDCANNON_ID]: {mass: 2.0, shape: 'box', mat: 'heavy'}, [BASE_AMMO_50_ID]: {mass: 0.75, shape: 'box', mat: 'metal'},
};

/** Design sizes (m) lying on its side (length x height x width) until the cooked model's bounds exist. */
export const BASE_GUN_DESIGN_DIMS: Readonly<Record<BaseWeaponId, ItemDims>> = {
  [BASE_LMG_ID]: {w: 1.04, d: 0.3, h: 0.13, shape: 'flat'},
  [BASE_SHOTGUN_ID]: {w: 0.62, d: 0.22, h: 0.07, shape: 'flat'},
  [BASE_HANDCANNON_ID]: {w: 0.27, d: 0.16, h: 0.04, shape: 'flat'},
};

/** A gun's resting size lying on its side (world/pickups.ts lays weapons down: length along X, its height across Z, its width up). */
function lyingDims(id: BaseWeaponId): ItemDims {
  const m = BASE_ARMS_MODELS[id];
  if (!m) return BASE_GUN_DESIGN_DIMS[id];
  const ext = (k: number) => +(m.bounds.max[k] - m.bounds.min[k]).toFixed(4);
  return {w: ext(2), d: ext(1), h: ext(0), shape: 'flat'};
}

/**
 * Resting sizes (m): each gun lying on its side = its cooked model's bounds (else the design size above); the .50 AE can = 0.8 of the 5.56
 * can's measured runtime size (items.ts ITEM_DIMS.ammo_556 0.1645 x 0.175 x 0.0762: its model is that can fitted smaller, a distinct tint
 * and label — world/baseAmmoModel.ts; ammo dims read w = X, h = Y, d = Z), standing upright ('flat': never laid down), < 0.176 m tall like
 * every ammo box.
 */
export const BASE_ARMS_DIMS: Readonly<Record<string, ItemDims>> = {
  ...Object.fromEntries(BASE_WEAPON_IDS.map(id => [id, lyingDims(id)])),
  [BASE_AMMO_50_ID]: {w: 0.1316, d: 0.061, h: 0.14, shape: 'flat'},
};
