// Task studio-surface-run-opus-rebuild-20261116-020827-01 (lane KIT): the SURFACE RUN district's own street / checkpoint / wreck PROP
// KINDS — one registry, spread into every shared table by one tagged line each (gen/props.ts PropKind + PROP_DEFS, damage/materials.ts
// PROP_DAMAGE, damage/physicsAudit.ts PROP_PHYSICS_AUDIT, world/openablesSpec.ts OPENABLE_AUDIT; the crate's openable spec / loot table
// in world/openablesSpec.ts + items/lootTables.ts). Pure data (no three.js). Placed by lanes GEN (streets, checkpoint, wrecks) and ROOMS
// (interiors); drawn by world/surface/kit.ts (procedural parts, gen/surface/kitMesh.ts) and the lazy library (wreck models).
//
// The NAMES and the PropDef boxes below are the published contract (front +Z, w along X, d along Z, origin bottom centre, metres).
// Classified for the prop rules (root CLAUDE.md "Props — core design rules"; docs/prop-affordances.md):
//  - rule 1: the only storage is the lidded military crate (srMilitaryCrate): a real openable (authored lid on a back hinge) whose finite
//    contents come from the loot foundation (items/lootTables.ts MILITARY_SUPPLY_ROWS, an ADDITIVE own table). Nothing else reads as
//    storage (the radio's case, the hydrant's caps, the lamp's hand-hole cover are sealed equipment: OPEN audit rows below);
//  - rule 2: the light loose kinds are dynamic contact bodies (cone 3.2 kg, radio 7 kg on its host, cot 9 kg); the heavy / anchored ones
//    are static with an honest reason (SURFACE_PHYS);
//  - rule 4: nothing loose is part of any kind (the radio's handset is on its cord; the cot has no bedding; the map table is bare —
//    lane LIFE draws the dynamic map onto its top);
//  - rule 5: SURFACE_SCALE (scale-check renders beside the runtime-scaled zombie, viewed).
// (Task studio-surface-military-base-20261128-204709-01, lane KIT: + SURFACE_BASE_KINDS, the Military Base's kinds — all static, none
// storage; the same shared-table spreads carry them. Auth-recovery continuation: the model-backed ones (SURFACE_BASE_MODEL_KINDS) draw the
// accepted Meshy models of assets/surfaceBaseKit.generated.ts — Codex initial design -> Meshy T2.5, Meshy maps kept — and their boxes /
// shapes are the cooked models' MEASURED ones; the concertina and the flagpole stay procedural, the windsock is the model's head on a
// procedural mast.)
// Wrecks reuse EXISTING models only (no generation): the Skyways street wrecks (assets/skywaysProps.generated.ts, user-supplied community
// Meshy sources, provenance in assets/derivatives/) and the Office's car / bus wrecks (assets/officeAssets.ts). Their boxes are the
// models' MEASURED runtime bounds (w = length along X, nose +X): instanced at scale 1 by the builder's non-uniform fit.

import type {PropDef} from '../props';
import type {DamageClass, PhysMat, StaticWhy} from '../../damage/materials';
import {SKYWAYS_PROP_MODELS} from '../../assets/skywaysProps.generated';
import {SURFACE_BASE_KIT, SURFACE_BASE_KIT_SHAPE, type SurfaceBaseKitModel} from '../../assets/surfaceBaseKit.generated';

export const SURFACE_STREET_KINDS = ['srSandbagWall', 'srJerseyBarrier', 'srTrafficCone', 'srFireHydrant', 'srStreetLamp', 'srTrafficSignal', 'srStreetSign',
  'srChainFence', 'srBollard'] as const;
export const SURFACE_CHECKPOINT_KINDS = ['srMapTable', 'srFieldRadio', 'srCot', 'srMilitaryCrate'] as const;
export const SURFACE_WRECK_KINDS = ['srWreckSedanStripped', 'srWreckSedanRust', 'srWreckSedanBurnt', 'srWreckSuv', 'srWreckArmyTruck', 'srWreckCar', 'srWreckBus'] as const;
/**
 * (task studio-surface-military-base-20261128-204709-01, lane KIT) THE MILITARY BASE kinds (district v3: docs/surface-military-base.md, the
 * contract's names; + srWindsock, the helipad's windsock; + the auth-recovery continuation's srHeliWreck / srWreckHumvee, appended). The
 * model-backed ones are SURFACE_BASE_MODEL_KINDS; srConcertina / srFlagpole stay procedural (gen/surface/kitMesh.ts), srWindsock draws its
 * model head on a procedural mast.
 */
export const SURFACE_BASE_KINDS = ['srHesco', 'srConcertina', 'srWatchtower', 'srBoomGate', 'srGuardBooth', 'srFlagpole', 'srWeaponRack', 'srBunkBed',
  'srWindsock', 'srHeliWreck', 'srWreckHumvee'] as const;
/**
 * (auth-recovery continuation, lane KIT) The base kinds drawn from an accepted Meshy model (assets/surfaceBaseKit.generated.ts; world/surface/
 * kit.ts instances it at scale 1 in the cooked prop frame; the lazy library's 'surface' family). srWindsock: only its head (+ the procedural
 * mast).
 */
export const SURFACE_BASE_MODEL_KINDS = ['srHesco', 'srWatchtower', 'srBoomGate', 'srGuardBooth', 'srWeaponRack', 'srBunkBed', 'srWindsock', 'srHeliWreck',
  'srWreckHumvee'] as const;
export const SURFACE_KINDS = [...SURFACE_STREET_KINDS, ...SURFACE_CHECKPOINT_KINDS, ...SURFACE_WRECK_KINDS, ...SURFACE_BASE_KINDS] as const;
export type SurfaceWreckKind = (typeof SURFACE_WRECK_KINDS)[number];
export type SurfaceBaseKind = (typeof SURFACE_BASE_KINDS)[number];
export type SurfaceBaseModelKind = (typeof SURFACE_BASE_MODEL_KINDS)[number];
export type SurfaceKind = (typeof SURFACE_KINDS)[number];
/**
 * The procedurally drawn kinds (gen/surface/kitMesh.ts): everything but the wrecks (models), the base's model kinds (except the windsock's
 * mast) and the crate (world/openables.ts draws it).
 */
export type SurfaceDrawnKind = Exclude<SurfaceKind, SurfaceWreckKind | Exclude<SurfaceBaseModelKind, 'srWindsock'> | 'srMilitaryCrate'>;

const KIND_SET: ReadonlySet<string> = new Set(SURFACE_KINDS);
const WRECK_SET: ReadonlySet<string> = new Set(SURFACE_WRECK_KINDS);
const BASE_SET: ReadonlySet<string> = new Set(SURFACE_BASE_KINDS);
const BASE_MODEL_SET: ReadonlySet<string> = new Set(SURFACE_BASE_MODEL_KINDS);
export const isSurfaceKind = (k: string): k is SurfaceKind => KIND_SET.has(k);
export const isSurfaceWreckKind = (k: string): k is SurfaceWreckKind => WRECK_SET.has(k);
export const isSurfaceBaseKind = (k: string): k is SurfaceBaseKind => BASE_SET.has(k);
export const isSurfaceBaseModelKind = (k: string): k is SurfaceBaseModelKind => BASE_MODEL_SET.has(k);
export const isSurfaceDrawnKind = (k: string): k is SurfaceDrawnKind =>
  KIND_SET.has(k) && !WRECK_SET.has(k) && k !== 'srMilitaryCrate' && (!BASE_MODEL_SET.has(k) || k === 'srWindsock');

// ---------------------------------------------------------------------------------------------------------------------------
// Shapes the other lanes read (prop frame, metres)

/**
 * The checkpoint's planning-map table: a plywood top on two welded steel trestles. `top` = its bare work surface (prop frame) — lane LIFE
 * lays its code-drawn dynamic map there (a quad at y = top.y + ~2 mm over x0..x1 / z0..z1) and adds the [E] read; the reader stands at
 * the +Z (front) long side.
 */
export const SR_MAP_TABLE = {w: 2.0, d: 1.2, h: 0.95, topT: 0.028, top: {y: 0.95, x0: -0.98, x1: 0.98, z0: -0.58, z1: 0.58}} as const;
/**
 * The military crate (holder-local, closed pose): footprint w x d (rope grips / brackets included), carcass bodyW x bodyD on three battens
 * (`skid` high), board `wall` thickness, the lid (`lidT`, hinged on the back top edge, opens toward -Z), the compartment floor.
 */
export const SR_CRATE = {w: 1.2, d: 0.6, h: 0.55, bodyW: 1.14, bodyD: 0.564, skid: 0.05, wall: 0.022, lidT: 0.05, floorY: 0.075} as const;
/**
 * Street-sign variants: blade A (along the placement's local X, faces +-Z) names street `a`, blade B (along local Z, 15 cm higher) street
 * `b` — SurfaceStreet ids in layout.surface.streets. GEN encodes them with srStreetSignVariant; the builder draws the names at runtime
 * (world/surface/kit.ts: a code-drawn dynamic atlas, root CLAUDE.md dynamic-text exemption).
 */
export const SR_SIGN = {w: 0.3, d: 0.3, h: 3.0, bladeL: 0.76, bladeH: 0.152, bladeT: 0.012, bladeAY: 2.62, bladeBY: 2.79, poleR: 0.03} as const;
const SIGN_SPAN = 4096;
/** Street-sign variant for blade A naming street `a` and (optional) blade B naming street `b`. */
export const srStreetSignVariant = (a: number, b?: number): number => (a + 1) + (b === undefined || b < 0 ? 0 : (b + 1) * SIGN_SPAN);
/** The street ids a street-sign variant names (-1 = none). */
export const srStreetSignStreets = (variant: number): {a: number; b: number} => ({a: (variant % SIGN_SPAN) - 1, b: Math.floor(variant / SIGN_SPAN) - 1});

// (task studio-surface-military-base-20261128-204709-01, lane KIT) the Military Base kinds' shapes other lanes read (prop frame, metres).
// Auth-recovery continuation: the model-backed kinds' boxes and shapes are what the cook MEASURED on the accepted models
// (SURFACE_BASE_KIT_SHAPE / SURFACE_BASE_KIT dims, tools/asset-pipeline/props/build-military-base-kit.mjs): a box = the model's footprint
// rounded up to the centimetre, its height the model's (parts above head height may overhang it: recorded in SURFACE_SCALE).

const KS = SURFACE_BASE_KIT_SHAPE, KM = SURFACE_BASE_KIT;
/** A measured size rounded UP to the centimetre (a collision / placement box never smaller than the drawn model). */
const cm = (v: number) => Math.ceil(v * 100 - 1e-6) / 100;
/** The symmetric box size of a measured footprint span (the cooked models are centred on their bounds, a PropDef box on the origin). */
const span = (a0: number, a1: number) => cm(2 * Math.max(Math.abs(a0), Math.abs(a1)));

/**
 * HESCO bastion section: TWO model cells side by side along local X (the accepted model is ONE welded-mesh / geotextile cell filled to a
 * sand top: srHesco instances it twice per section, at x = +-cell / 2). w = two cells; d / h = the cell's.
 */
export const SR_HESCO = {w: 2 * KS.hesco.cell[0], d: cm(KS.hesco.cell[2]), h: cm(KS.hesco.cell[1]), cell: KS.hesco.cell[0]} as const;
/** Concertina coil run along local X: loops of radius `r` (centre at y = r + 0.02), `loops` of them; two end pickets. */
export const SR_CONCERTINA = {w: 3.0, d: 0.9, h: 0.9, r: 0.43, loops: 17} as const;
/**
 * Steel-leg watchtower (the model): four braced legs on footing pads, the sandbagged platform (deck top `deckTop`), a corrugated roof (to
 * `h`); its ladder climbs the back (-Z) face. The box (w x d) is the FOOTPRINT below `foot.below` (the legs, their pads and bracing: the
 * collider; the platform rail and the roof overhang it above 5 m). `legs` = the four footing pads (prop frame: x, z, half size).
 */
export const SR_WATCHTOWER = {
  w: span(KS.watchtower.foot.x0, KS.watchtower.foot.x1), d: span(KS.watchtower.foot.z0, KS.watchtower.foot.z1), h: cm(KM.watchtower.dims[1]),
  deckTop: KS.watchtower.deckTop, roof: KS.watchtower.roof, legs: KS.watchtower.legs, foot: KS.watchtower.foot,
} as const;
/**
 * Boom gate post (the model, origin on its base plate's centre): the yellow housing, the hub and counterweight; the red / white double-bar
 * arm swings in the local XY plane toward +X. Variant 0 = the arm RAISED (the model as generated), variant 1 = BROKEN (the same model's two
 * arm bars clipped short: a processed second node of the same file). The box is the post (housing + hub + counterweight, `post`); the arm
 * is VISUAL ONLY (no collider beyond the post's box) and leaves its footprint only above `armExitY`.
 */
export const SR_BOOM_GATE = {
  w: cm(KS.boomGate.post.w), d: cm(KS.boomGate.post.d), h: cm(KS.boomGate.post.h), plate: KS.boomGate.plate, armExitY: KS.boomGate.armExitY,
  armTop: KS.boomGate.armTop, armReachX: KS.boomGate.armReachX, brokenTop: KS.boomGate.broken.top,
} as const;
export const SR_BOOM_RAISED = 0;
export const SR_BOOM_BROKEN = 1;
/**
 * Sentry booth (the model): an olive prefab booth on a concrete plinth, its door on the front (+Z), window bands, a roof overhang. The box
 * is its footprint below `foot.below` (plinth + walls; the roof slab overhangs it at the top).
 */
export const SR_GUARD_BOOTH = {
  w: span(KS.guardBooth.foot.x0, KS.guardBooth.foot.x1), d: span(KS.guardBooth.foot.z0, KS.guardBooth.foot.z1), h: cm(KM.guardBooth.dims[1]), foot: KS.guardBooth.foot,
} as const;
/** Flagpole: concrete footing, tapered pole to `h`, the tattered flag hoisted on its +X side between flagY0 and flagY1, flying toward +X. */
export const SR_FLAGPOLE = {w: 0.5, d: 0.5, h: 10, base: 0.35, flagY0: 8.25, flagY1: 9.55, flagL: 2.1} as const;
/**
 * Armory weapon rack (the model): an empty olive steel rack, four posts, three open shelves under a top shelf, a back X brace; the front
 * (+Z) open. The `shelves` are its MEASURED open support surfaces (PropDef.shelves: each board's top, x between the posts, z clear of the
 * brace, `clear` to the board above): the base-only guns lie on them as pickups (lanes ARMS / GEN), never baked in.
 */
export const SR_WEAPON_RACK = {
  w: cm(KM.weaponRack.dims[0]), d: cm(KM.weaponRack.dims[2]), h: cm(KM.weaponRack.dims[1]), shelves: KS.weaponRack.shelves, topShelf: KS.weaponRack.topShelf,
} as const;
/**
 * Steel double bunk (the model): two bare canvas mattresses (tops `lowerTop` / `upperTop`), the side ladder and the upper guard rail; no
 * loose bedding. The model came out squat at its real 2 m length, so the cook gives it a recorded vertical-only stretch to 1.60 m
 * (provenance `ops.verticalStretch`; SURFACE_SCALE).
 */
export const SR_BUNK_BED = {w: cm(KM.bunkBed.dims[0]), d: cm(KM.bunkBed.dims[2]), h: cm(KM.bunkBed.dims[1]), lowerTop: KS.bunkBed.lowerTop, upperTop: KS.bunkBed.upperTop} as const;
/**
 * Helipad windsock: a procedural steel mast (concrete footing, tapered pole: gen/surface/kitMesh.ts) to `mount`, where the model head's
 * spindle stands (the accepted model: swivel spindle, mouth hoop, the orange / white sock streaming toward +X to `sockX1`). The box is the
 * mast's footing; the head overhangs it above 4.9 m.
 */
export const SR_WINDSOCK = {
  w: 0.5, d: 0.5, mount: 4.9, h: cm(4.9 + KM.windsockHead.dims[1]), base: 0.3, spindleR: KS.windsockHead.spindle.r, sockX1: KS.windsockHead.sock.x1,
} as const;

/** (auth-recovery continuation, lane KIT) The model-backed base kinds' registry rows (lazy library key, file, bytes, tris per node, dims). */
export const SURFACE_BASE_MODEL: Readonly<Record<SurfaceBaseModelKind, SurfaceBaseKitModel>> = {
  srHesco: KM.hesco, srWatchtower: KM.watchtower, srBoomGate: KM.boomGate, srGuardBooth: KM.guardBooth, srWeaponRack: KM.weaponRack,
  srBunkBed: KM.bunkBed, srWindsock: KM.windsockHead, srHeliWreck: KM.heliWreck, srWreckHumvee: KM.utilityTruckWreck,
};
/**
 * How a model-backed base kind instances its model (world/surface/kit.ts and the scale check share this): the GLB node drawn for the
 * placement's variant, its offsets in the prop frame (one instance each, scale 1), and the InstancedMesh name tag (`prop-<kind>[-tag]`).
 */
export function surfaceBaseModelParts(kind: SurfaceBaseModelKind, variant = 0): {node: string; at: readonly (readonly [number, number, number])[]; tag: string} {
  const key = SURFACE_BASE_MODEL[kind].key;
  if (kind === 'srHesco') return {node: key, at: [[-SR_HESCO.cell / 2, 0, 0], [SR_HESCO.cell / 2, 0, 0]], tag: ''};
  if (kind === 'srBoomGate') {
    const broken = (variant & 1) === SR_BOOM_BROKEN;
    return {node: `${key}-${broken ? 'broken' : 'raised'}`, at: [[0, 0, 0]], tag: broken ? 'broken' : ''};
  }
  if (kind === 'srWindsock') return {node: key, at: [[0, SR_WINDSOCK.mount, 0]], tag: 'head'};
  return {node: key, at: [[0, 0, 0]], tag: ''};
}

// ---------------------------------------------------------------------------------------------------------------------------
// Wreck models (existing files only)

/**
 * A wreck kind's lazy library key, its file, cooked size (bytes; the catalogue) and runtime bounds (w along X = length, nose +X): the
 * file's measured bounds x `k` (a uniform real-size correction; 1 = drawn as measured).
 */
export interface SurfaceWreckModel { key: string; url: string; bytes: number; k: number; w: number; h: number; d: number; tris: number; source: string }
const sky = (id: keyof typeof SKYWAYS_PROP_MODELS, bytes: number): SurfaceWreckModel => {
  const m = SKYWAYS_PROP_MODELS[id];
  return {key: m.url.replace(/^assets\/models\//, '').replace(/\.glb$/, ''), url: m.url, bytes, k: 1, w: m.w, h: m.h, d: m.d, tris: m.tris, source: `assets/skywaysProps.generated.ts ${id}`};
};
/**
 * The wreck kinds' models. Skyways rows: SKYWAYS_PROP_MODELS (bytes = the cooked GLB sizes; tests/surface-kinds.test.ts checks them
 * against the files). Office rows: assets/officeAssets.ts OFFICE_ASSETS car-wreck / bus-wreck (library keys office-<id>, already in the
 * catalogue; dims copied here — this module stays three-free — and checked against OFFICE_ASSETS by the same test).
 */
export const SURFACE_WRECK_MODEL: Readonly<Record<SurfaceWreckKind, SurfaceWreckModel>> = {
  srWreckSedanStripped: sky('skyways_wreck_sedan_stripped', 570260),
  srWreckSedanRust: sky('skyways_wreck_sedan_rust', 1240512),
  srWreckSedanBurnt: sky('skyways_wreck_sedan_burnt', 1444400),
  srWreckSuv: sky('skyways_wreck_suv', 1102820),
  srWreckArmyTruck: sky('skyways_wreck_army_truck', 958140),
  srWreckCar: {key: 'office-car-wreck', url: 'assets/models/office-car-wreck.glb', bytes: 831852, k: 1, w: 4.6, h: 1.3055, d: 1.7809, tris: 7762, source: 'assets/officeAssets.ts car-wreck'},
  // the Office bus file at its catalogue 12 m stands 4.34 m tall / 3.76 m wide on ~1.4 m wheels (the proportions of a shorter bus scaled up,
  // 1.3x a real coach): k 0.78 draws it at real size beside the zombie (scale check 2026-11-16) — 9.36 m long, roof ~3.2 m, wheels ~1.1 m
  srWreckBus: {key: 'office-bus-wreck', url: 'assets/models/office-bus-wreck.glb', bytes: 757148, k: 0.78, w: 9.36, h: 3.3865, d: 2.9337, tris: 9565, source: 'assets/officeAssets.ts bus-wreck [12, 4.3417, 3.7612] x 0.78'},
};
/**
 * Lazy library files the Surface kit adds (game.ts propModels catalogue): the Skyways wrecks (the Office wrecks are catalogued already) and
 * (lane KIT, Military Base) the base's models, surface-base-*.glb.
 */
export const SURFACE_KIT_MODEL_FILES: Readonly<Record<string, {url: string; bytes: number}>> = Object.fromEntries([
  ...Object.values(SURFACE_WRECK_MODEL).filter(m => !m.key.startsWith('office-')).map(m => [m.key, {url: m.url, bytes: m.bytes}] as const),
  ...Object.values(SURFACE_BASE_KIT).map(m => [m.key, {url: m.url, bytes: m.bytes}] as const),
]);
/** Game.sectionModelKeys: the wreck / base models a layout placed (fetched under its asset family; the Skyways files allow 'surface'). */
export function surfaceKitModelKeysFor(layout: {props?: readonly {kind: string}[]}): string[] {
  const s = new Set<string>();
  for (const p of layout.props ?? []) {
    if (isSurfaceWreckKind(p.kind)) s.add(SURFACE_WRECK_MODEL[p.kind].key);
    else if (isSurfaceBaseModelKind(p.kind)) s.add(SURFACE_BASE_MODEL[p.kind].key);
  }
  return [...s].sort();
}

// ---------------------------------------------------------------------------------------------------------------------------
// The specs

/** Rigid-body row (the live physics come from `def.physics`) or the static reason. */
export type SurfacePhys =
  | {dynamic: true; mass: number; mat: PhysMat; shape: 'box' | 'cylinder'; onHost?: boolean; how: string}
  | {dynamic: false; why: StaticWhy; how: string};
/** Openables audit row ('openable' only with the real openable spec: the crate). */
export interface SurfaceOpen { cls: 'openable' | 'exception' | 'none'; role: 'equipment' | 'decor' | 'surface' | 'storage'; how: string }
export interface SurfaceKindSpec { def: PropDef; phys: SurfacePhys; damage: DamageClass; open: SurfaceOpen }

const wreckDef = (k: SurfaceWreckKind): PropDef => { const m = SURFACE_WRECK_MODEL[k]; return {w: m.w, d: m.d, h: m.h, blocksSight: m.h >= 1.7}; };
const wreck = (k: SurfaceWreckKind, what: string, kg: string): SurfaceKindSpec => ({
  def: wreckDef(k),
  phys: {dynamic: false, why: 'too heavy', how: `${what} (${kg}) sitting on its rims / axles: never shoved by a walker or a bullet; its collision box is the model's measured runtime bounds`},
  damage: 'sheetMetal',
  open: {cls: 'exception', role: 'decor', how: `${what}: its doors / bonnet are rusted shut or gone in the model (no separable leaf, nothing stored inside); not storage`},
});

export const SURFACE_SPECS: Readonly<Record<SurfaceKind, SurfaceKindSpec>> = {
  srSandbagWall: {
    def: {w: 1.6, d: 0.6, h: 0.9, blocksSight: false},
    phys: {dynamic: false, why: 'too heavy', how: 'stacked sandbag wall: six staggered rows of filled woven bags (~36 bags, ~600 kg) — bullets bury in it, a walker never shifts it'},
    damage: 'fabric',
    open: {cls: 'none', role: 'decor', how: 'stacked filled sandbags: nothing to open'},
  },
  srJerseyBarrier: {
    def: {w: 2.0, d: 0.6, h: 0.81, blocksSight: false},
    phys: {dynamic: false, why: 'too heavy', how: 'precast concrete jersey barrier segment (2 m, ~1.4 t): immovable by hand or bullet'},
    damage: 'concrete',
    open: {cls: 'none', role: 'decor', how: 'solid precast concrete: nothing to open'},
  },
  srTrafficCone: {
    def: {w: 0.36, d: 0.36, h: 0.7, blocksSight: false, physics: {mass: 3.2, dynamic: true, shape: 'box', mat: 'pad', contact: true}},
    phys: {dynamic: true, mass: 3.2, mat: 'pad', shape: 'box', how: '70 cm PVC traffic cone on its square rubber base (~3.2 kg): a walker (or a vehicle) knocks it aside, a shot tips it over'},
    damage: 'plastic',
    open: {cls: 'none', role: 'decor', how: 'hollow traffic cone: nothing to open'},
  },
  srFireHydrant: {
    def: {w: 0.4, d: 0.4, h: 0.8, blocksSight: false},
    phys: {dynamic: false, why: 'anchored', how: 'cast-iron fire hydrant (~80 kg) bolted to its riser on the buried water main'},
    damage: 'steel',
    open: {cls: 'exception', role: 'equipment', how: 'hydrant outlet caps are threaded hose connections (no storage; there is no water service to simulate)'},
  },
  srStreetLamp: {
    def: {w: 0.4, d: 0.4, h: 7.5, blocksSight: false},
    phys: {dynamic: false, why: 'anchored', how: 'steel street-light pole (~150 kg) bolted to its concrete footing; the arm and dead cobra-head luminaire overhang the street at 7 m'},
    damage: 'steel',
    open: {cls: 'exception', role: 'equipment', how: 'the base hand-hole cover hides the pole wiring (screwed shut; equipment, not storage)'},
  },
  srTrafficSignal: {
    def: {w: 0.5, d: 0.5, h: 5.5, blocksSight: false},
    phys: {dynamic: false, why: 'anchored', how: 'traffic-signal pole (~200 kg) bolted to its footing, a short mast arm with a dead three-lens head and a side head'},
    damage: 'sheetMetal',
    open: {cls: 'exception', role: 'equipment', how: 'signal heads and the pole hand-hole are sealed equipment (no storage)'},
  },
  srStreetSign: {
    def: {w: SR_SIGN.w, d: SR_SIGN.d, h: SR_SIGN.h, blocksSight: false},
    phys: {dynamic: false, why: 'anchored', how: 'galvanised sign post set in a concrete footing with one or two street-name blades bolted at its top'},
    damage: 'sheetMetal',
    open: {cls: 'none', role: 'decor', how: 'sign post and blades: nothing to open'},
  },
  srChainFence: {
    def: {w: 3.0, d: 0.2, h: 2.2, blocksSight: false},
    phys: {dynamic: false, why: 'anchored', how: 'temporary chain-link fence panel (~15 kg) clamped to its neighbours, its posts standing in two ~30 kg concrete feet: a bump or a bullet does not tip it'},
    damage: 'steel',
    open: {cls: 'none', role: 'decor', how: 'fence panel (no gate leaf): nothing to open'},
  },
  srBollard: {
    def: {w: 0.25, d: 0.25, h: 1.0, blocksSight: false},
    phys: {dynamic: false, why: 'anchored', how: 'concrete-filled steel pipe bollard set in the pavement'},
    damage: 'steel',
    open: {cls: 'none', role: 'decor', how: 'solid bollard: nothing to open'},
  },
  srMapTable: {
    def: {w: SR_MAP_TABLE.w, d: SR_MAP_TABLE.d, h: SR_MAP_TABLE.h, blocksSight: false},
    phys: {dynamic: false, why: 'too heavy', how: 'military planning table: a 28 mm plywood top on two welded steel trestles (~70 kg), the checkpoint map station; a bump or a bullet does not shift it'},
    damage: 'wood',
    open: {cls: 'none', role: 'surface', how: 'open trestle table (no drawer): its bare top carries the planning map (lane LIFE) and any loose kit placed on it'},
  },
  srFieldRadio: {
    def: {w: 0.45, d: 0.3, h: 0.3, blocksSight: false, physics: {mass: 7, dynamic: true, shape: 'box', mat: 'pad', onHost: true, contact: true}},
    phys: {dynamic: true, mass: 7, mat: 'pad', shape: 'box', onHost: true, how: 'military field radio set (~7 kg, rubber feet) standing on a table or crate top: knocked off its host by a shot, shoved when walked into on the floor (handset on its cord, antenna stowed: part of the set)'},
    damage: 'plastic',
    open: {cls: 'exception', role: 'equipment', how: 'radio set: the battery box is a sealed equipment compartment (no storage; the set is dead)'},
  },
  srCot: {
    def: {w: 1.9, d: 0.7, h: 0.45, blocksSight: false, physics: {mass: 9, dynamic: true, shape: 'box', mat: 'pad', contact: true}},
    phys: {dynamic: true, mass: 9, mat: 'pad', shape: 'box', how: 'folding military camp cot (aluminium tube frame, olive canvas bed, ~9 kg) on rubber-capped legs: walked into it slides, shot it skids / tips'},
    damage: 'fabric',
    open: {cls: 'none', role: 'decor', how: 'camp cot: a canvas bed on a tube frame, nothing to open'},
  },
  srMilitaryCrate: {
    def: {w: SR_CRATE.w, d: SR_CRATE.d, h: SR_CRATE.h, blocksSight: false},
    phys: {dynamic: false, why: 'holder', how: 'loot holder: stays put so its finite lots never float'},
    damage: 'wood',
    open: {cls: 'openable', role: 'storage', how: 'lidded military supply crate: the authored lid lifts on its back hinge (world/openablesSpec.ts srMilitaryCrate); finite seeded contents from items/lootTables.ts MILITARY_SUPPLY_ROWS'},
  },
  srWreckSedanStripped: wreck('srWreckSedanStripped', 'stripped sedan wreck: shell without wheels or glass', '~900 kg'),
  srWreckSedanRust: wreck('srWreckSedanRust', 'rusted sedan wreck', '~1.2 t'),
  srWreckSedanBurnt: wreck('srWreckSedanBurnt', 'burnt-out sedan wreck', '~1 t'),
  srWreckSuv: wreck('srWreckSuv', 'abandoned SUV wreck', '~1.8 t'),
  srWreckArmyTruck: wreck('srWreckArmyTruck', 'wrecked military cargo truck', '~9 t'),
  srWreckCar: wreck('srWreckCar', 'abandoned car wreck', '~1.2 t'),
  srWreckBus: wreck('srWreckBus', 'wrecked city bus', '~11 t'),
  // (task studio-surface-military-base-20261128-204709-01, lane KIT) the Military Base kinds: nothing here is storage; none is loose
  srHesco: {
    def: {w: SR_HESCO.w, d: SR_HESCO.d, h: SR_HESCO.h, blocksSight: true},
    phys: {dynamic: false, why: 'too heavy', how: 'HESCO bastion section: two 1.05 m welded-mesh cells lined with geotextile and filled with sand / earth (~2.5 t): bullets bury in it, nothing shifts it'},
    damage: 'fabric',
    open: {cls: 'none', role: 'decor', how: 'filled earthwork bastion (open-topped cells full of fill): nothing to open'},
  },
  srConcertina: {
    def: {w: SR_CONCERTINA.w, d: SR_CONCERTINA.d, h: SR_CONCERTINA.h, blocksSight: false},
    phys: {dynamic: false, why: 'anchored', how: 'concertina razor-wire coil staked to the ground on steel pickets at both ends (and clipped to its neighbours): a walker snags on it, a shot passes through the loops'},
    damage: 'steel',
    open: {cls: 'none', role: 'decor', how: 'razor-wire coil: nothing to open'},
  },
  srWatchtower: {
    def: {w: SR_WATCHTOWER.w, d: SR_WATCHTOWER.d, h: SR_WATCHTOWER.h, blocksSight: false},
    phys: {dynamic: false, why: 'structure', how: 'steel-leg guard tower (~2.5 t): four braced legs on footing pads, the sandbagged platform at ~5.2 m and a corrugated roof — an anchored structure; its collision box is the legs\' footprint (the ladder is not climbable)'},
    damage: 'steel',
    open: {cls: 'none', role: 'decor', how: 'open steel tower (ladder, platform, sandbag rail): nothing to open'},
  },
  srBoomGate: {
    def: {w: SR_BOOM_GATE.w, d: SR_BOOM_GATE.d, h: SR_BOOM_GATE.h, blocksSight: false},
    phys: {dynamic: false, why: 'anchored', how: 'vehicle barrier post: a steel housing bolted down on its base plate, the counterweighted arm on its hub stood raised or snapped short (visual only: no collider beyond the post)'},
    damage: 'sheetMetal',
    open: {cls: 'exception', role: 'equipment', how: 'barrier post: the housing hides the dead arm motor / counterweight linkage (sealed equipment; no storage)'},
  },
  srGuardBooth: {
    def: {w: SR_GUARD_BOOTH.w, d: SR_GUARD_BOOTH.d, h: SR_GUARD_BOOTH.h, blocksSight: true},
    phys: {dynamic: false, why: 'structure', how: 'prefab steel sentry booth (~900 kg) bolted to its concrete plinth at the gate'},
    damage: 'sheetMetal',
    open: {cls: 'exception', role: 'decor', how: 'sentry booth: a small closed structure, not storage; its door is jammed in a buckled frame (no separable leaf) and the booth is bare inside'},
  },
  srFlagpole: {
    def: {w: SR_FLAGPOLE.w, d: SR_FLAGPOLE.d, h: SR_FLAGPOLE.h, blocksSight: false},
    phys: {dynamic: false, why: 'anchored', how: 'tapered aluminium flagpole (~60 kg) set in its concrete footing; the tattered flag flies from its halyard above 8 m'},
    damage: 'steel',
    open: {cls: 'none', role: 'decor', how: 'flagpole and flag: nothing to open'},
  },
  srWeaponRack: {
    def: {w: SR_WEAPON_RACK.w, d: SR_WEAPON_RACK.d, h: SR_WEAPON_RACK.h, blocksSight: false, shelves: SR_WEAPON_RACK.shelves},
    phys: {dynamic: false, why: 'anchored', how: 'steel armory weapon rack (~45 kg) bolted to the vault wall and floor (arms racks are fastened to the structure); its guns lie on its shelves as separate pickups'},
    damage: 'steel',
    open: {cls: 'none', role: 'surface', how: 'open shelving rack (no doors, bars or locks left): the base-only guns lie on its rubber-matted shelves as layout pickups, never part of the rack'},
  },
  srBunkBed: {
    def: {w: SR_BUNK_BED.w, d: SR_BUNK_BED.d, h: SR_BUNK_BED.h, blocksSight: false},
    phys: {dynamic: false, why: 'too heavy', how: 'welded steel double bunk (~65 kg with its two canvas mattresses, the side ladder welded on) standing in a barracks row: a walker or a bullet does not shift it'},
    damage: 'steel',
    open: {cls: 'none', role: 'decor', how: 'steel double bunk: two bare mattresses fixed on the frame (no drawers, no loose bedding baked in)'},
  },
  srWindsock: {
    def: {w: SR_WINDSOCK.w, d: SR_WINDSOCK.d, h: SR_WINDSOCK.h, blocksSight: false},
    phys: {dynamic: false, why: 'anchored', how: 'helipad windsock: a steel mast (~40 kg) bolted to its concrete footing; the canvas sock streams from its swivel above 5 m'},
    damage: 'steel',
    open: {cls: 'none', role: 'decor', how: 'windsock mast and sock: nothing to open'},
  },
  // (auth-recovery continuation, lane KIT) the Meshy wrecks: static like every wreck, their boxes the cooked models' measured bounds
  srHeliWreck: {
    def: {w: cm(KM.heliWreck.dims[0]), d: cm(KM.heliWreck.dims[2]), h: cm(KM.heliWreck.dims[1]), blocksSight: KM.heliWreck.dims[1] >= 1.7},
    phys: {dynamic: false, why: 'too heavy', how: 'crashed twin-engine utility helicopter (~5 t) down on its collapsed wheels beside the pad, the broken blades drooping to the ground: never shoved by a walker or a bullet; its collision box is the model\'s measured bounds'},
    damage: 'sheetMetal',
    open: {cls: 'exception', role: 'decor', how: 'crashed helicopter: the open cabin door is a fixed gap in the wreck (no separable leaf), the cabin bare; the engine / avionics bays are sealed equipment; not storage'},
  },
  srWreckHumvee: {
    def: {w: cm(KM.utilityTruckWreck.dims[0]), d: cm(KM.utilityTruckWreck.dims[2]), h: cm(KM.utilityTruckWreck.dims[1]), blocksSight: KM.utilityTruckWreck.dims[1] >= 1.7},
    phys: {dynamic: false, why: 'too heavy', how: 'wrecked four-door military utility truck (~2.5 t) on a flat tyre: never shoved by a walker or a bullet; its collision box is the model\'s measured bounds'},
    damage: 'sheetMetal',
    open: {cls: 'exception', role: 'decor', how: 'wrecked utility truck: its doors and short bed are rusted shut in the model (no separable leaf, nothing stored inside); not storage'},
  },
};

// ---------------------------------------------------------------------------------------------------------------------------
// Shared-table views (one spread line each)

const map = <T>(f: (s: SurfaceKindSpec, k: SurfaceKind) => T): Record<SurfaceKind, T> =>
  Object.fromEntries(SURFACE_KINDS.map(k => [k, f(SURFACE_SPECS[k], k)])) as Record<SurfaceKind, T>;

/** gen/props.ts PROP_DEFS spread. */
export const SURFACE_PROP_DEFS: Readonly<Record<SurfaceKind, PropDef>> = map(s => s.def);
/** damage/materials.ts PROP_DAMAGE spread (marks only: nothing breaks). */
export const SURFACE_DAMAGE_CLASS: Readonly<Record<SurfaceKind, DamageClass>> = map(s => s.damage);
/** damage/physicsAudit.ts rows (surfaceRow: class / body from the live physics, the reason from here). */
export const SURFACE_PHYS: Readonly<Record<SurfaceKind, SurfacePhys>> = map(s => s.phys);
/** world/openablesSpec.ts OPENABLE_AUDIT spread (the crate's 'openable' row comes from its spec there, so it is left out here). */
export const SURFACE_OPEN_AUDIT: readonly {kind: SurfaceKind; cls: 'exception' | 'none'; role: SurfaceOpen['role']; how: string}[] =
  SURFACE_KINDS.flatMap(k => { const o = SURFACE_SPECS[k].open; return o.cls === 'openable' ? [] : [{kind: k, cls: o.cls, role: o.role, how: o.how}]; });

/**
 * Scale-check records (rule 5: tools/asset-pipeline/props/scale-check.mjs --kind <kind> beside zombie lastshift x 1.0, front + side views
 * looked at; renders in the task's private qa folder): W x H x D as rendered, grounded contact, notes.
 */
export const SURFACE_SCALE: Readonly<Record<SurfaceKind, string>> = {
  srSandbagWall: '1.58 x 0.886 x 0.586 m (in the 1.6 x 0.9 x 0.6 box); grounded (47 bag contacts over 1.48 x 0.53, base 0); six staggered courses, top 0.87 m: waist-high cover',
  srJerseyBarrier: '2.00 x 0.81 x 0.60 m; grounded (full 2.0 x 0.6 base); NJ profile, the 0.81 m standard barrier height',
  srTrafficCone: '0.36 x 0.70 x 0.36 m; grounded (square base 0.36); knee-high on the zombie',
  srFireHydrant: '0.40 x 0.785 x 0.33 m; grounded (base flange 0.28 x 0.27); widest flat top 0.58 m',
  srStreetLamp: '0.40 x 7.46 x 2.55 m (arm + head reach +Z above 7 m); grounded (0.4 base plate); 7.4 m cobra-head lamp',
  srTrafficSignal: '0.78 x 5.50 x 2.07 m (mast arm +Z above 5 m, pole head +X at 3.2-4.0 m); grounded (0.5 base plate); top 5.5 m',
  srStreetSign: '0.76 x 3.00 x 0.76 m (two blades); grounded (post 0.1); blades 2.62 / 2.79 m, above head height',
  srChainFence: '3.00 x 2.20 x 0.20 m; grounded (two 0.6 x 0.2 concrete feet); 2.2 m chain-link panel',
  srBollard: '0.23 x 1.00 x 0.22 m; grounded (round base 0.22); hip-high',
  srMapTable: '2.00 x 0.95 x 1.20 m; grounded (two trestle feet, span 1.50 x 1.14); top 0.95 m: a standing map table',
  srFieldRadio: '0.41 x 0.30 x 0.27 m; grounded (four feet, span 0.38 x 0.25); case top 0.25 m, stowed whip to 0.30 m',
  srCot: '1.88 x 0.447 x 0.69 m; grounded (six leg feet, span 1.60 x 0.69); canvas 0.43 m: seat height',
  srMilitaryCrate: '1.20 x 0.55 x 0.60 m (closed); grounded (three battens / skids, span 1.07 x 0.56); lid top 0.535 m',
  srWreckSedanStripped: '4.60 x 1.367 x 1.825 m; grounded (rims / sills, base 0.002)',
  srWreckSedanRust: '4.75 x 1.625 x 2.053 m; grounded (tyres, base 0.001)',
  srWreckSedanBurnt: '4.75 x 1.483 x 1.999 m; grounded (rims, base 0.0001)',
  srWreckSuv: '4.90 x 1.660 x 2.139 m; grounded (tyres, base 0.001)',
  srWreckCar: '4.60 x 1.306 x 1.781 m; grounded (rims / sills, base 0)',
  srWreckArmyTruck: '7.60 x 3.259 x 2.867 m; grounded (tyres, base 0.003); canvas top 3.13 m',
  srWreckBus: '9.36 x 3.387 x 2.934 m (the 12 m catalogue file x 0.78); grounded (tyres, base 0); ~1 m wheels, roof 3.2 m',
  // (task studio-surface-military-base-20261128-204709-01, lane KIT; auth-recovery continuation: the Meshy models, scale check 2026-11-29
  // beside zombie lastshift x 1.0, front + side viewed)
  srHesco: '2.10 x 1.26 x 1.05 m (two 1.05 x 1.26 x 1.046 model cells); grounded (8 contacts, span 2.10 x 1.05, base 0); sand top 1.25 m: chest-high cover on the zombie',
  srConcertina: '2.93 x 0.88 x 0.86 m inside the 3.00 x 0.90 x 0.90 m box (procedural); grounded (2 picket contacts, span 2.55 m, base 0); 0.86 m coil, knee-to-hip on the zombie',
  srWatchtower: '3.61 x 8.00 x 3.43 m with the roof (the leg footprint = the box 3.21 x 3.00); grounded (40 contacts on the four footing pads, span 3.21 x 3.00); platform deck 5.22 m, sandbag rail to ~6.1 m, roof 7.9-8.0 m; ladder on the back face',
  srBoomGate: 'post box 0.63 x 1.39 x 0.49 m; raised 1.10 x 3.87 x 0.49 m, broken 0.78 x 2.20 x 0.49 m (the arm visual only: out of the post footprint above 1.37 m); grounded (4 contacts, base plate 0.49 x 0.49); housing top 1.10 m, hub 1.27-1.37 m',
  srGuardBooth: '2.60 x 2.80 x 2.62 m with the roof overhang (plinth / walls = the box 2.41 x 2.51); grounded (5 contacts, span 2.40 x 2.46); door ~2.1 m beside the zombie, roof 2.79 m',
  srFlagpole: '2.31 x 10.00 x 0.50 m with the flag (the box = the 0.50 x 0.50 footing, procedural); grounded (4 contacts, footing top 0.35 m); flag 8.25-9.55 m reaching 2.06 m toward +X',
  srWeaponRack: '1.60 x 1.63 x 0.79 m; grounded (4 post feet, span 1.60 x 0.79); open shelves 0.24 / 0.68 / 1.24 m (clear 0.40 / 0.52 / 0.35 m), top 1.63 m',
  srBunkBed: '2.00 x 1.60 x 0.88 m (the model with the cook\'s recorded vertical-only stretch x 1.395: generated squat, 1.15 m at its real 2 m length); grounded (4 post feet, span 2.00 x 0.87); mattress tops 0.41 / 1.38 m, 0.79 m between; the upper mattress at the zombie\'s chest (re-checked 2026-11-29, kit-b2)',
  srWindsock: '3.14 x 6.00 x 0.87 m (the head streams +X above 5 m; the box = the mast footing 0.50 x 0.50); grounded (4 contacts); spindle on the 4.9 m mast, the sock 5.2-6.0 m streaming 2.5 m',
  srHeliWreck: '16.00 x 4.08 x 7.05 m; grounded (27 contacts: collapsed wheels / belly, span 6.19 x 3.11, base 0); cabin door ~1.9 m, rotor head ~3.6-4.1 m, blades drooping',
  srWreckHumvee: '4.90 x 1.87 x 2.18 m; grounded (12 contacts on the four tyres incl. the flat front one, span 3.39 x 1.74); roof 1.87 m, bed floor ~0.77 m, wheels ~0.9 m',
};
