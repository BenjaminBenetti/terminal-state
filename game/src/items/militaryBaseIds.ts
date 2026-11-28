// Task studio-surface-military-base-20261128-204709-01 (primary, contract): the MILITARY BASE's own item / unit ids — fixed here so every
// lane (GEN places, ARMS defines, CRATE stocks, ARMOR reads) names them the same before any lane's module exists. Pure data.
//
// The three base-only weapons are found ONLY inside a version-3 district's Military Base (gen/surface/base*: one of each per base): never in
// a general loot table, a weapon-find pool, a merchant's stock or the dev Lockbox drop (lane ARMS's exclusivity tests). Their ammunition:
// the LMG takes the common 5.56 and the combat shotgun 12 gauge; the hand cannon's .50 rounds exist only at the base (its armory and ammo
// crates), outside the generic ammo weights (items/calibers.ts genericAmmo) so no other table moves.

/** The light machine gun (belt-fed 5.56, a 100-round box). */
export const BASE_LMG_ID = 'barrage';
/** The sawed-off semi-automatic combat shotgun (12 gauge). */
export const BASE_SHOTGUN_ID = 'breacher';
/** The .50 hand cannon. */
export const BASE_HANDCANNON_ID = 'magistrate';
export const BASE_WEAPON_IDS = [BASE_LMG_ID, BASE_SHOTGUN_ID, BASE_HANDCANNON_ID] as const;
export type BaseWeaponId = (typeof BASE_WEAPON_IDS)[number];

/** The hand cannon's .50 rounds (an ammo item of its own caliber; base-only). */
export const BASE_AMMO_50_ID = 'ammo_50ae';

/** The wheeled ammo crate's train-equipment kind (craft/equipment.ts EQUIPMENT_KINDS, lane CRATE). */
export const AMMO_CRATE_KIND = 'ammo-crate';
/** The ammo crate's finite contents tables (items/lootTables.ts, lane CRATE): an armory crate and a motor-pool crate. */
export const AMMO_CRATE_TABLES = ['base-armory-crate', 'base-motorpool-crate'] as const;

export const isBaseWeaponId = (id: string): id is BaseWeaponId => (BASE_WEAPON_IDS as readonly string[]).includes(id);
