// Task studio-surface-military-base-20261128-204709-01 (lane GEN): the MILITARY BASE's interior planner (district version 3 only:
// gen/surface/baseLayout.ts calls it for the compound's buildings through cityInteriors.ts planInteriors; the city's planner never sees
// these programmes). The InteriorBuilder helpers and EXISTING prop kinds only (+ lane KIT's srWeaponRack / srBunkBed):
//  - 'base-gatehouse': the guard room by the gate (monitor desk, desk, gun locker, field radio) and its store;
//  - 'base-motor-pool': the garage — one vehicle bay behind a roller door onto the hardstand (a parked army truck, tool chests, parts
//    shelves, work lights), the parts store, shop office and tool room behind; one wheeled ammo crate ('base-motorpool-crate') on the bay
//    floor beside the roller door's kept lane;
//  - 'base-barracks': the entry hall (the duty desk), bunk rooms (bunks, footlockers, lockers), the NCO room (barracks A: the Breacher on
//    its weapon rack) or a day room, showers and the kit store; more bunk rooms upstairs (the dog-leg core);
//  - 'base-command': the command post — reception, the operations room (map table, radio console), comms, the duty office, records;
//    upstairs the CO's office (the Magistrate and its .50 boxes on the CO's rack, a safe), the briefing room, the XO's office, the archive.
//    Its one-storey operations ANNEX (the same programme on a plot with a roof: GEN's BuildingPlan.roof) is the radio room and the
//    dog-leg up to a reachable roof (the deep stores' bulkhead and roof door: rooms/deepStores.ts carveRoof);
//  - 'base-armory': the issue room and the VAULT behind its double door (weapon racks, gun lockers, a gun safe, military crates): the
//    Barrage and the 5.56 / 12-gauge extras on the racks, two wheeled ammo crates ('base-armory-crate') on the vault floor either side of
//    the kept lane from the main door.
// Enemies: each building's ARMORED permanent interior enemies (ZombieSpawn.armored: lane ARMOR's soldier) and a few ordinary ones.
// The base-only finds carry PickupPlacement.reward = BASE_FIND_KEY (items/weaponVariety.ts never re-rolls a reward). An item id lane ARMS
// has not defined yet is PENDING: planned, not emitted (like an undefined outdoor kind). The planner reports its finds / armored spawns /
// crates (plan-local indices) in InteriorPlan.features.base. Own forks only.

import type {Rng} from '../../../core/rng';
import {CELL, FLOOR} from '../../grid';
import type {PropPlacement} from '../../props';
import {rowAlongWall, tryPlaceProp} from '../../placeKit';
import type {PickupPlacement, Side, ZombieSpawn} from '../../stationTypes';
import {ITEMS} from '../../../items/items';
import {AMMO_CRATE_TABLES, BASE_AMMO_50_ID, BASE_HANDCANNON_ID, BASE_LMG_ID, BASE_SHOTGUN_ID, isBaseWeaponId} from '../../../items/militaryBaseIds';
import {SR_WEAPON_RACK} from '../kinds';
import type {SPose, SurfaceBaseCrate} from '../surfaceTypes';
import type {InteriorPlan, InteriorPlot} from './api';
import {InteriorBuilder, type LRect, type RoomInfo} from './builder';
import {BULKHEAD, DOGLEG, carveDogLeg, dogLegLength} from './deepCore';
import {carveRoof} from './deepStores';
import {deepFinish} from './deepFinish';
import {againstWall, backOffice, centre, copyRoom, crewRoom, deskDecor, finishProps, lobby, meetingRoom, privateOffice, stockRoom, wallRow, washroom} from './dress';
import {planEntrances, planLights, planLoose, planWindows, spawnIn} from './finish';
import {assignLootKeys} from './lootKeys';
import {corridorFrame, frontAround, openOnto, rowRooms, type CorridorFrame, type RoomDef} from './office';

/** The base programmes (GEN's ids; kept out of rooms/programmes.ts SURFACE_PROGRAMMES: the city never draws them). */
export const BASE_PROGRAMMES = ['base-gatehouse', 'base-motor-pool', 'base-barracks', 'base-command', 'base-armory'] as const;
export type BaseProgramme = (typeof BASE_PROGRAMMES)[number];
export const isBaseProgramme = (id: string): id is BaseProgramme => (BASE_PROGRAMMES as readonly string[]).includes(id);
/** PickupPlacement.reward of every base-only find (its weapons and their ammo). */
export const BASE_FIND_KEY = 'military-base';

/** Armored / ordinary interior enemies per plan ([lo, hi]; 'annex' = the command post's operations annex). */
export const BASE_ENEMIES: Readonly<Record<string, {armored: readonly [number, number]; plain: readonly [number, number]}>> = {
  'base-gatehouse': {armored: [1, 1], plain: [0, 1]},
  'base-motor-pool': {armored: [1, 2], plain: [1, 2]},
  'base-barracks': {armored: [2, 3], plain: [1, 2]},
  'base-command': {armored: [2, 3], plain: [1, 1]},
  annex: {armored: [1, 1], plain: [0, 1]},
  'base-armory': {armored: [2, 2], plain: [0, 0]},
};
/** Rounds per base ammo box: the armory's 5.56 / 12-gauge extras (two boxes each) and the CO's .50 boxes (three). */
export const BASE_AMMO: Readonly<Record<string, readonly [number, number]>> = {ammo_556: [24, 36], ammo_12ga: [6, 10], [BASE_AMMO_50_ID]: [5, 7]};

/** What the base planner reports to GEN (InteriorPlan.features.base; plan-local pickup / zombie indices). */
export interface BasePlanFeatures {
  finds: number[];
  armored: number[];
  crates: SurfaceBaseCrate[];
  /** Planned base-only item ids not emitted because lane ARMS has not defined them yet (QA / the report). */
  pending: string[];
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const D_ = (role: string, label: string, type: RoomDef['type'], w: number, o: Partial<RoomDef> = {}): RoomDef => ({role, label, type, w, ...o});
const known = (id: string): boolean => Object.prototype.hasOwnProperty.call(ITEMS, id);
const YAW: Record<Side, number> = {N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2};

type RackOwner = 'nco' | 'co' | 'vault';
interface Find { owner: RackOwner; itemId: string; count: number; shelf: number; lx: number }
interface Ctx {
  b: InteriorBuilder; rng: Rng; feat: BasePlanFeatures;
  racks: {p: PropPlacement; storey: number; owner: RackOwner}[];
  finds: Find[];
  crateSquares: {cells: LRect; storey: number; table: string}[];
  armoredRooms: RoomInfo[];
}

export function planBaseInterior(plot: InteriorPlot): InteriorPlan {
  const first = plot.kit.areas.length;
  const b = new InteriorBuilder(plot);
  const c: Ctx = {b, rng: b.rng.fork('base'), feat: {finds: [], armored: [], crates: [], pending: []}, racks: [], finds: [], crateSquares: [], armoredRooms: []};
  const prog = b.b.programme;
  const annex = prog === 'base-command' && !!b.deep?.roof && b.storeys.length === 1;
  if (b.W >= 8 && b.D >= 8 && b.storeys.length) {
    if (prog === 'base-gatehouse') gatehouse(c);
    else if (prog === 'base-motor-pool') motorPool(c);
    else if (prog === 'base-barracks') barracks(c);
    else if (prog === 'base-command') { if (annex) annexPlan(c); else command(c); }
    else if (prog === 'base-armory') armory(c);
  }
  if (!b.rooms.length && b.W >= 2 && b.D >= 2) b.room(0, {u: 0, v: 0, du: b.W, dv: b.D}, {type: 'office-room', label: 'Ground floor', role: 'plain', front: true, windows: 'office', enemies: 1});
  deskDecor(b);
  finishProps(b);
  assignLootKeys(b);
  planWindows(b);
  planLights(b);
  placeFinds(c);
  placeEnemies(c, annex ? 'annex' : prog);
  planLoose(b);
  if (b.deep) deepFinish(b);
  const entrances = planEntrances(b).filter(e => entranceOk(b, e.cells, e.side));
  for (const e of entrances) {
    // the garage's roller door: vehicle height (cityInteriors.ts TALL_MAIN carves the doorway for it); the armory's door shut
    if (prog === 'base-motor-pool' && e.width >= 4) e.height = r3(Math.min(4.2, b.storeys[0].ceil - b.storeys[0].y - 0.2));
    if (prog === 'base-armory') e.door = 'closed';
  }
  const areas = plot.kit.areas.slice(first).map(a => a.id);
  return {
    areas, entrances, props: b.stub.props, lights: b.stub.lights, signs: b.stub.signs, pickups: b.stub.pickups, zombies: b.stub.zombies,
    windows: b.windows, links: b.links, features: {...(b.features ?? {}), base: c.feat},
  };
}

/** rooms/index.ts's rule: every cell just inside a kept entrance is the street storey's floor of one of the plan's rooms (no stair). */
function entranceOk(b: InteriorBuilder, cells: readonly number[], side: string): boolean {
  const g = b.kit.g;
  const inward: Record<string, number> = {N: g.w, S: -g.w, W: 1, E: -1};
  return cells.every(ci => {
    const i = ci + inward[side];
    if (g.cells[i] !== FLOOR || g.rampIdx[i] >= 0) return false;
    const r = b.info(g.area[i]);
    return !!r && r.role !== 'stair-run' && r.role !== 'stair' && r.storey === 0;
  });
}

// ---------------------------------------------------------------------------------------------------------------------------
// Shared pieces

/** Up to `n` weapon racks along a room's walls (anchored: the base guns lie on their shelves); remembered for the finds. */
function racks(c: Ctx, r: RoomInfo, owner: RackOwner, n: number, sides?: readonly Side[]): PropPlacement[] {
  const out = wallRow(c.b.ctx(r.storey), r.area, 'srWeaponRack', n, c.rng.fork(`racks:${r.area.id}`), {front: 1.0, ...(sides ? {sides} : {})});
  for (const p of out) c.racks.push({p, storey: r.storey, owner});
  return out;
}
/** Bunk room: KIT's steel bunks along the two long walls, footlockers, lockers (the loot purpose of a locker room). */
function bunkRoom(c: Ctx, r: RoomInfo): void {
  const ctx = c.b.ctx(r.storey), rng = c.rng.fork(`bunks:${r.area.id}`);
  r.area.purpose = 'locker-room';
  const long: Side[] = r.area.w >= r.area.h ? ['N', 'S'] : ['W', 'E'];
  const sides = rng.chance(0.5) ? long : [long[1], long[0]];
  rowAlongWall(ctx, r.area, sides[0], 'srBunkBed', {max: 6, front: 1.0});
  rowAlongWall(ctx, r.area, sides[1], 'srBunkBed', {max: 5, front: 1.0});
  wallRow(ctx, r.area, 'footlocker', rng.int(2, 4), rng, {front: 0.6});
  wallRow(ctx, r.area, 'staffLockers', rng.int(1, 2), rng);
}
/** The cells of a local rect on storey k (grid indices). */
function cellsOf(b: InteriorBuilder, k: number, L: LRect): number[] {
  const g = b.grid(k), w = b.rect(L), out: number[] = [];
  for (let y = w.y; y < w.y + w.h; y++) for (let x = w.x; x < w.x + w.w; x++) if (g.inBounds(x, y)) out.push(g.idx(x, y));
  return out;
}
/** Keeps a free floor square for a wheeled ammo crate (kept clear before any dressing: never a prop on it). */
function crateSquare(c: Ctx, r: RoomInfo, L: LRect, table: string): void {
  c.b.keepCells(r.storey, cellsOf(c.b, r.storey, L));
  c.crateSquares.push({cells: L, storey: r.storey, table});
}
/** The main entrance's span on the front wall (local u, inclusive), or the middle. */
function mainSpan(b: InteriorBuilder): [number, number] {
  const m = b.ents.find(e => e.e.main && e.local === 'F') ?? b.ents.find(e => e.local === 'F');
  return m ? [m.s0, m.s1] : [Math.floor(b.W / 2) - 2, Math.floor(b.W / 2) + 1];
}
/** A back row's rooms: the first zone takes `first`, the second `rest` (one zone: all of them). */
function backRow(b: InteriorBuilder, k: number, f: CorridorFrame, first: readonly RoomDef[], rest: readonly RoomDef[]): RoomInfo[] {
  const out: RoomInfo[] = [];
  f.backZones.forEach((Z, j) => out.push(...rowRooms(b, k, Z, f.backZones.length === 1 ? [...first, ...rest] : j === 0 ? first : rest, 7)));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Gatehouse

function gatehouse(c: Ctx): void {
  const b = c.b, {W, D} = b;
  const [s0, s1] = mainSpan(b);
  // the store on the side of the main door with more room (its wall clear of the door)
  const right = W - 1 - s1 >= s0;
  const cut = right ? Math.min(W - 7, s1 + Math.max(6, Math.floor((W - s1) / 2))) : Math.max(6, s0 - Math.max(7, Math.floor(s0 / 2)));
  const guardL: LRect = right ? {u: 0, v: 0, du: cut, dv: D} : {u: cut + 1, v: 0, du: W - cut - 1, dv: D};
  const storeL: LRect = right ? {u: cut + 1, v: 0, du: W - cut - 1, dv: D} : {u: 0, v: 0, du: cut, dv: D};
  const guard = b.room(0, guardL, {type: 'office-room', label: 'Guard room', role: 'guard', front: true, windows: 'office', enemies: 1.5});
  const store = storeL.du >= 4 ? b.room(0, storeL, {type: 'storage', label: 'Gate store', role: 'store', windows: 'small', enemies: 0.5}) : null;
  b.door(guard, store, 2, {at: 'mid', staff: true});
  b.connectAll(0, guard);
  if (guard) {
    const ctx = b.ctx(0), rng = c.rng.fork('guard');
    guard.area.purpose = 'security-office';
    wallRow(ctx, guard.area, 'monitorDesk', 1, rng);
    wallRow(ctx, guard.area, 'desk', 1, rng);
    wallRow(ctx, guard.area, 'gunLocker', 1, rng);
    if (rng.chance(0.7)) againstWall(b, ctx, guard.area, 'srFieldRadio');
    if (rng.chance(0.5)) wallRow(ctx, guard.area, 'keyCabinet', 1, rng);
    c.armoredRooms.push(guard);
  }
  if (store) stockRoom(b, store, 'security-office', 'cartons');
}

// ---------------------------------------------------------------------------------------------------------------------------
// Motor pool garage

function motorPool(c: Ctx): void {
  const b = c.b, {W, D} = b;
  const back = Math.max(8, Math.min(12, Math.round(D * 0.26)));
  const bayD = D - back - 1;
  const bay = b.room(0, {u: 0, v: 0, du: W, dv: bayD}, {type: 'utility', label: 'Vehicle bay', role: 'bay', front: true, windows: 'high', enemies: 2.4});
  const defs = [['Parts store', 'parts', 'stock-room'], ['Shop office', 'office', 'office-room'], ['Tool room', 'tools', 'utility']] as const;
  const backs: RoomInfo[] = [];
  b.split('u', 0, W, [1.3, 0.8, 0.9], 8, [bayD + 1, D - 1]).forEach(([s, e], j) => {
    const q = defs[j];
    const r = b.room(0, {u: s, v: bayD + 1, du: e - s, dv: back}, {type: q[2], label: q[0], role: q[1], windows: 'small', enemies: 0.8});
    if (r) { backs.push(r); b.door(bay, r, j === 0 ? 4 : 2, {at: 'mid', staff: true}); }
  });
  b.connectAll(0, bay);
  if (!bay) return;
  // the roller door's lane kept clear the bay's whole depth, the crate's 2 m square beside it
  const [s0, s1] = mainSpan(b);
  const l0 = Math.max(0, s0 - 1), l1 = Math.min(W, s1 + 2);
  b.keepCells(0, cellsOf(b, 0, {u: l0, v: 0, du: l1 - l0, dv: bayD}));
  const right = l1 + 4 <= W - 1;
  crateSquare(c, bay, right ? {u: l1, v: 3, du: 4, dv: 4} : {u: Math.max(0, l0 - 4), v: 3, du: 4, dv: 4}, AMMO_CRATE_TABLES[1]);
  const ctx = b.ctx(0), rng = c.rng.fork('bay');
  bay.area.purpose = 'workshop';
  // a parked army truck in the bay on the far side of the lane, nose to the back wall (anchored wreck: the garage reads as a motor pool)
  const far = right ? Math.round(l0 / 2) : Math.round((l1 + W) / 2);
  const rot = b.front === 'N' || b.front === 'S' ? Math.PI / 2 : 0;
  if (far >= 4 && far <= W - 4) for (const v of [0.55, 0.5, 0.6, 0.45].map(t => Math.round(bayD * t))) {
    const p = b.world(far, v);
    if (tryPlaceProp(ctx, bay.area, 'srWreckArmyTruck', r3(p.x), r3(p.z), rot, {ring: 0.6})) break;
  }
  wallRow(ctx, bay.area, 'rollingToolChest', rng.int(2, 3), rng);
  wallRow(ctx, bay.area, 'shelf', rng.int(2, 3), rng);
  wallRow(ctx, bay.area, 'partsBinRack', 1, rng);
  for (const k of ['tripodWorkLight', 'gasCylinderCart', 'portableGenerator', 'stepLadder'] as const) if (rng.chance(0.6)) againstWall(b, ctx, bay.area, k);
  for (const r of backs) {
    if (r.role === 'office') backOffice(b, r, 'agent-office', false);
    else stockRoom(b, r, 'workshop', 'parts');
  }
  c.armoredRooms.push(bay);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Barracks

function barracks(c: Ctx): void {
  const b = c.b;
  const nco = !b.b.name.endsWith(' B');
  const f = corridorFrame(b, 2);
  const all: RoomInfo[] = [];
  for (let k = 0; k < f.n; k++) {
    const rooms: RoomInfo[] = [];
    if (k === 0) {
      const fr = frontAround(b, 0, f, D_('lobby', 'Entry hall', 'office-lobby', 1, {front: true}), 14,
        [D_('bunks', 'Bunk room 1', 'crew-room', 1.0, {windows: 'office', enemies: 1.4})], [D_('bunks', 'Bunk room 2', 'crew-room', 1.0, {windows: 'office', enemies: 1.4})]);
      if (fr.centre) rooms.push(fr.centre);
      rooms.push(...fr.rooms);
      const first = nco ? D_('nco', 'NCO room', 'office-room', 0.8, {windows: 'small', enemies: 1.2}) : D_('day', 'Day room', 'crew-room', 1.0);
      rooms.push(...backRow(b, 0, f, [first], [D_('washroom', 'Showers', 'washroom', 0.8, {windows: 'small', enemies: 0.3}), D_('store', 'Kit store', 'storage', 0.7, {windows: 'none'})]));
    } else {
      rooms.push(...rowRooms(b, k, {u: 0, v: 0, du: b.W, dv: f.cv - 1}, [D_('bunks', 'Bunk room 3', 'crew-room', 1.0, {front: true, enemies: 1.4}),
        D_('bunks', 'Bunk room 4', 'crew-room', 1.0, {front: true, enemies: 1.4}), D_('bunks', 'Bunk room 5', 'crew-room', 1.0, {front: true, enemies: 1.2})], 10));
      rooms.push(...backRow(b, k, f, [D_('day', 'Day room', 'crew-room', 1.0)], [D_('washroom', 'Washrooms', 'washroom', 0.7, {windows: 'small', enemies: 0.3})]));
    }
    openOnto(b, k, f.corridors[k], rooms);
    all.push(...rooms);
  }
  // the NCO room is always on the street storey (its back row too narrow: another street-storey room serves)
  if (nco && !all.some(r => r.role === 'nco')) {
    const q = all.find(r => r.storey === 0 && r.role !== 'lobby' && r.role !== 'corridor');
    if (q) { q.role = 'nco'; q.area.label = `${b.b.name} · NCO room`; }
  }
  for (const r of all) {
    switch (r.role) {
      case 'lobby': lobby(b, r, 'office-reception'); break;
      case 'bunks': bunkRoom(c, r); break;
      case 'nco': ncoRoom(c, r); break;
      case 'day': crewRoom(b, r, 'staff-room'); break;
      case 'washroom': washroom(b, r); break;
      case 'store': stockRoom(b, r, 'storage', 'cartons'); break;
      default: break;
    }
    if (r.role === 'bunks' || r.role === 'nco' || r.role === 'lobby') c.armoredRooms.push(r);
  }
}
/** The NCO's room: his weapon rack (the Breacher), a desk, a footlocker, a locker. */
function ncoRoom(c: Ctx, r: RoomInfo): void {
  const b = c.b, ctx = b.ctx(r.storey), rng = c.rng.fork(`nco:${r.area.id}`);
  r.area.purpose = 'security-office';
  racks(c, r, 'nco', 1);
  wallRow(ctx, r.area, 'desk', 1, rng);
  wallRow(ctx, r.area, 'footlocker', 1, rng, {front: 0.6});
  wallRow(ctx, r.area, 'staffLockers', 1, rng);
  c.finds.push({owner: 'nco', itemId: BASE_SHOTGUN_ID, count: 1, shelf: 1, lx: 0});
}

// ---------------------------------------------------------------------------------------------------------------------------
// Command post and its operations annex

function command(c: Ctx): void {
  const b = c.b;
  const f = corridorFrame(b, 2);
  const all: RoomInfo[] = [];
  for (let k = 0; k < f.n; k++) {
    const rooms: RoomInfo[] = [];
    if (k === 0) {
      const fr = frontAround(b, 0, f, D_('lobby', 'Reception', 'office-lobby', 1, {front: true}), 16,
        [D_('ops', 'Operations room', 'office-room', 1.4, {enemies: 1.6})], [D_('comms', 'Comms room', 'office-room', 1.0, {windows: 'small'})]);
      if (fr.centre) rooms.push(fr.centre);
      rooms.push(...fr.rooms);
      rooms.push(...backRow(b, 0, f, [D_('private', 'Duty office', 'office-room', 0.9)],
        [D_('washroom', 'Washrooms', 'washroom', 0.6, {windows: 'small', enemies: 0.3}), D_('records', 'Records', 'office-room', 0.8, {windows: 'none'})]));
    } else {
      rooms.push(...rowRooms(b, k, {u: 0, v: 0, du: b.W, dv: f.cv - 1}, [D_('co', 'Commanding officer', 'office-room', 1.1, {front: true, enemies: 1.2}),
        D_('meeting', 'Briefing room', 'office-room', 1.2, {front: true}), D_('xo', 'Executive officer', 'office-room', 0.9, {front: true})], 10));
      rooms.push(...backRow(b, k, f, [D_('records', 'Archive', 'office-room', 0.9, {windows: 'none'})], [D_('washroom', 'Washrooms', 'washroom', 0.6, {windows: 'small', enemies: 0.3})]));
    }
    openOnto(b, k, f.corridors[k], rooms);
    all.push(...rooms);
  }
  // the CO's office: on the upper floor when it was carved, else the duty office stands in for it (the Magistrate is always found)
  const co = all.find(r => r.role === 'co') ?? all.find(r => r.role === 'private') ?? all.find(r => r.storey === 0 && r.role !== 'lobby' && r.role !== 'corridor') ?? null;
  if (co) co.role = 'co';
  for (const r of all) {
    switch (r.role) {
      case 'lobby': lobby(b, r, 'office-reception'); break;
      case 'ops': opsRoom(c, r); break;
      case 'comms': commsRoom(c, r); break;
      case 'meeting': meetingRoom(b, r); break;
      case 'washroom': washroom(b, r); break;
      case 'records': copyRoom(b, r, true); break;
      case 'xo': case 'private': privateOffice(b, r); break;
      case 'co': coOffice(c, r); break;
      default: break;
    }
    if (r.role === 'ops' || r.role === 'comms' || r.role === 'co' || r.role === 'meeting' || r.role === 'lobby') c.armoredRooms.push(r);
  }
}
function opsRoom(c: Ctx, r: RoomInfo): void {
  const b = c.b, ctx = b.ctx(r.storey), rng = c.rng.fork(`ops:${r.area.id}`);
  r.area.purpose = 'security-office';
  centre(ctx, r.area, 'srMapTable', r.area.w >= r.area.h ? 0 : Math.PI / 2, 1.0);
  wallRow(ctx, r.area, 'radioConsole', 1, rng);
  wallRow(ctx, r.area, 'desk', rng.int(1, 2), rng);
  if (rng.chance(0.8)) againstWall(b, ctx, r.area, 'srFieldRadio');
  wallRow(ctx, r.area, 'filingCabinet', 1, rng);
}
function commsRoom(c: Ctx, r: RoomInfo): void {
  const b = c.b, ctx = b.ctx(r.storey), rng = c.rng.fork(`comms:${r.area.id}`);
  r.area.purpose = 'security-office';
  wallRow(ctx, r.area, 'radioConsole', 1, rng);
  wallRow(ctx, r.area, 'serverRack', rng.int(1, 2), rng);
  wallRow(ctx, r.area, 'desk', 1, rng);
  if (rng.chance(0.6)) againstWall(b, ctx, r.area, 'srFieldRadio');
}
/** The CO's office: his weapon rack (the Magistrate and its .50 rounds), the executive desk, a safe, a filing cabinet. */
function coOffice(c: Ctx, r: RoomInfo): void {
  const b = c.b, ctx = b.ctx(r.storey), rng = c.rng.fork(`co:${r.area.id}`);
  r.area.purpose = 'office-exec';
  racks(c, r, 'co', 1);
  if (!wallRow(ctx, r.area, 'executiveDesk', 1, rng).length) wallRow(ctx, r.area, 'desk', 1, rng);
  wallRow(ctx, r.area, 'safe', 1, rng);
  wallRow(ctx, r.area, 'filingCabinet', 1, rng);
  if (rng.chance(0.5)) wallRow(ctx, r.area, 'officeShelf', 1, rng);
  const n = rng.fork('ammo'), [lo, hi] = BASE_AMMO[BASE_AMMO_50_ID];
  c.finds.push({owner: 'co', itemId: BASE_HANDCANNON_ID, count: 1, shelf: 1, lx: -0.35});
  for (const [shelf, lx] of [[1, 0.42], [0, -0.4], [0, 0.4]] as const) c.finds.push({owner: 'co', itemId: BASE_AMMO_50_ID, count: n.int(lo, hi), shelf, lx});
}

/** The operations annex: the radio room and the dog-leg up to its reachable roof (the deep stores' bulkhead and roof door). */
function annexPlan(c: Ctx): void {
  const b = c.b, {W, D} = b, roof = b.deep!.roof!;
  const top = {level: roof.level, y: r3(roof.y), ceil: r3(roof.y + BULKHEAD.inner)};
  const Lc = dogLegLength(b.storeys[0].y, top.y);
  const fits = D - Lc - 2 >= 8 && W >= DOGLEG.width + 6;
  const bz = fits ? D - Lc : D;
  const [, s1] = mainSpan(b);
  // the core on the side away from the main door (rooms/deepStores.ts carveRoof: the core at u = 0 or flush with the far wall)
  const cu = s1 < W - DOGLEG.width - 2 ? W - DOGLEG.width : 0;
  const room = b.room(0, {u: 0, v: 0, du: W, dv: fits ? bz - 1 : D}, {type: 'office-room', label: 'Radio room', role: 'radio', front: true, windows: 'office', enemies: 1.4});
  let store: RoomInfo | null = null;
  if (fits && room) {
    const side: LRect = cu === 0 ? {u: DOGLEG.width + 1, v: bz, du: W - DOGLEG.width - 1, dv: D - bz} : {u: 0, v: bz, du: W - DOGLEG.width - 1, dv: D - bz};
    store = side.du >= 4 ? b.room(0, side, {type: 'storage', label: 'Signals store', role: 'store', windows: 'none', enemies: 0.4}) : null;
    if (store) b.door(room, store, 2, {at: 'mid', staff: true});
    b.storeys.push(top);
    const core: LRect = {u: cu, v: bz, du: DOGLEG.width, dv: Lc};
    const dl = carveDogLeg(b, core, 'v', 'lo', top.ceil, 'Stairs · Roof');
    if (dl) {
      b.landingDoor(dl.landings[0], room);
      carveRoof(b, dl.landings[1], core, c.rng.fork('roof'));
    } else b.storeys.pop();
  }
  b.connectAll(0, room);
  if (store) stockRoom(b, store, 'security-office', 'cartons');
  if (room) {
    const ctx = b.ctx(0), rng = c.rng.fork('radio');
    room.area.purpose = 'security-office';
    wallRow(ctx, room.area, 'radioConsole', 1, rng);
    wallRow(ctx, room.area, 'desk', 1, rng);
    centre(ctx, room.area, 'srMapTable', room.area.w >= room.area.h ? 0 : Math.PI / 2, 1.0);
    if (rng.chance(0.8)) againstWall(b, ctx, room.area, 'srFieldRadio');
    c.armoredRooms.push(room);
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Armory

function armory(c: Ctx): void {
  const b = c.b, {W, D} = b;
  const issueD = Math.max(6, Math.min(9, Math.round(D * 0.3)));
  const issue = b.room(0, {u: 0, v: 0, du: W, dv: issueD}, {type: 'office-room', label: 'Issue room', role: 'issue', front: true, windows: 'none', enemies: 1});
  const vault = b.room(0, {u: 0, v: issueD + 1, du: W, dv: D - issueD - 1}, {type: 'storage', label: 'Vault', role: 'vault', windows: 'none', enemies: 1.6});
  const [s0, s1] = mainSpan(b);
  const mid = Math.round((s0 + s1 + 1) / 2);
  // the vault's double door (3 m) straight behind the main door, the lane through both kept clear (the crates' dolly route)
  b.door(issue, vault, 6, {at: Math.max(0, Math.min(1, (mid - 3 - 1) / Math.max(1, W - 8))), staff: true});
  b.connectAll(0, issue);
  if (!vault || !issue) return;
  const lu0 = Math.max(0, mid - 4), lu1 = Math.min(W, mid + 4);
  b.keepCells(0, cellsOf(b, 0, {u: lu0, v: 0, du: lu1 - lu0, dv: D}));
  // the two armory crates: on the vault floor either side of the lane, just inside the double door (else one deeper by the lane)
  const v0 = issueD + 2;
  const squares: LRect[] = [];
  if (lu0 - 4 >= 0) squares.push({u: lu0 - 4, v: v0, du: 4, dv: 4});
  if (lu1 + 4 <= W) squares.push({u: lu1, v: v0, du: 4, dv: 4});
  if (squares.length < 2 && v0 + 10 <= D) squares.push({u: squares.length && squares[0].u < lu0 ? lu1 : Math.max(0, lu0 - 4), v: v0 + 5, du: 4, dv: 4});
  for (const q of squares.slice(0, 2)) crateSquare(c, vault, q, AMMO_CRATE_TABLES[0]);
  const ctx = b.ctx(0), rng = c.rng.fork('vault');
  vault.area.purpose = 'mall-security';
  racks(c, vault, 'vault', 4, [b.side('B'), b.side('L'), b.side('R')]);
  wallRow(ctx, vault.area, 'gunLocker', 2, rng);
  wallRow(ctx, vault.area, 'gunSafeTall', 1, rng);
  for (let k = rng.int(2, 3); k > 0; k--) againstWall(b, ctx, vault.area, 'srMilitaryCrate');
  issue.area.purpose = 'mall-security';
  wallRow(ctx, issue.area, 'desk', 1, rng);
  wallRow(ctx, issue.area, 'gunLocker', 1, rng);
  if (rng.chance(0.6)) wallRow(ctx, issue.area, 'shelf', 1, rng);
  const n = rng.fork('ammo');
  const box = (id: string) => n.int(BASE_AMMO[id][0], BASE_AMMO[id][1]);
  c.finds.push({owner: 'vault', itemId: BASE_LMG_ID, count: 1, shelf: 1, lx: 0});
  c.finds.push({owner: 'vault', itemId: 'ammo_556', count: box('ammo_556'), shelf: 0, lx: -0.4});
  c.finds.push({owner: 'vault', itemId: 'ammo_556', count: box('ammo_556'), shelf: 2, lx: 0.4});
  c.finds.push({owner: 'vault', itemId: 'ammo_12ga', count: box('ammo_12ga'), shelf: 0, lx: 0.4});
  c.finds.push({owner: 'vault', itemId: 'ammo_12ga', count: box('ammo_12ga'), shelf: 2, lx: -0.4});
  c.armoredRooms.push(vault, issue);
}

// ---------------------------------------------------------------------------------------------------------------------------
// After the dressing: the finds on their racks, the crates' poses, the enemies

/** World point of a prop's local (lx, lz) (three.js rotation about +Y: gen/mall/shopsWeapons.ts local). */
const onProp = (p: PropPlacement, lx: number, lz: number): [number, number] => [p.x + lx * Math.cos(p.rot) + lz * Math.sin(p.rot), p.z - lx * Math.sin(p.rot) + lz * Math.cos(p.rot)];

function placeFinds(c: Ctx): void {
  const b = c.b;
  const ammoOn = new Map<RackOwner, number>();
  for (const f of c.finds) {
    const rs = c.racks.filter(q => q.owner === f.owner);
    if (!rs.length) { fallbackFind(c, f); continue; }
    // the weapon on the first rack; its ammo spread over the owner's racks (each a distinct shelf slot)
    let q = rs[0];
    if (!isBaseWeaponId(f.itemId)) { const k = ammoOn.get(f.owner) ?? 0; ammoOn.set(f.owner, k + 1); q = rs[(k + 1) % rs.length]; }
    const shelf = SR_WEAPON_RACK.shelves[f.shelf];
    const [x, z] = onProp(q.p, f.lx, (shelf.z0 + shelf.z1) / 2);
    const lv = b.storeys[q.storey].level;
    push(c, {itemId: f.itemId, count: f.count, x: r3(x), y: r3(q.p.y + shelf.y), z: r3(z), area: q.p.area, yaw: r3(q.p.rot), reward: BASE_FIND_KEY, ...(lv ? {level: lv} : {})});
  }
  // the crates: their kept squares' centres (free floor; lane CRATE seeds them once)
  for (const s of c.crateSquares) {
    const w = b.world(s.cells.u + s.cells.du / 2, s.cells.v + s.cells.dv / 2), st = b.storeys[s.storey];
    const pose: SPose = {x: r3(w.x), z: r3(w.z), yaw: r3(YAW[b.side('F')]), level: st.level, y: r3(st.y)};
    c.feat.crates.push({pose, table: s.table});
  }
}
/** A find whose rack did not fit: on a free floor cell of its room (the base always holds its one of each). */
function fallbackFind(c: Ctx, f: Find): void {
  const b = c.b;
  const room = b.rooms.find(r => r.role === f.owner) ?? b.rooms.find(r => r.storey === 0 && r.role !== 'stair' && r.role !== 'stair-run' && r.role !== 'corridor');
  if (!room) return;
  const rng = c.rng.fork(`fallback:${f.itemId}:${c.feat.finds.length + c.feat.pending.length}`), st = b.storeys[room.storey], g = b.grid(room.storey), a = room.area;
  for (let t = 0; t < 60; t++) {
    const x = rng.int(a.x + 1, a.x + a.w - 2), y = rng.int(a.y + 1, a.y + a.h - 2), i = g.idx(x, y);
    if (g.area[i] !== a.id || !g.walkable(x, y) || g.rampIdx[i] >= 0) continue;
    push(c, {itemId: f.itemId, count: f.count, x: r3((x + 0.5) * CELL), y: r3(g.floorOf(i)), z: r3((y + 0.5) * CELL), area: a.id, reward: BASE_FIND_KEY,
      ...(st.level ? {level: st.level} : {})});
    return;
  }
}
function push(c: Ctx, p: PickupPlacement): void {
  if (!known(p.itemId)) { c.feat.pending.push(p.itemId); return; }
  c.feat.finds.push(c.b.stub.pickups.length);
  c.b.stub.pickups.push(p);
}

function placeEnemies(c: Ctx, key: string): void {
  const b = c.b, row = BASE_ENEMIES[key] ?? {armored: [1, 2], plain: [1, 2]};
  const rng = c.rng.fork('enemies');
  const doors = b.doorIndex();
  const usable = (r: RoomInfo) => r.enemies > 0 && r.role !== 'stair' && r.role !== 'stair-run' && r.role !== 'roof' && r.area.w * r.area.h * CELL * CELL >= 6;
  const pool = c.armoredRooms.filter(usable);
  const any = b.rooms.filter(usable);
  const zs = b.stub.zombies;
  const at = (r: RoomInfo) => spawnIn(b, r, zs, rng, doors.get(r.area.id) ?? []);
  const nA = rng.int(row.armored[0], row.armored[1]), nP = rng.int(row.plain[0], row.plain[1]);
  for (let k = 0; k < nA && any.length; k++) {
    const z = at(pool.length ? pool[k % pool.length] : rng.pick(any)) ?? at(rng.pick(any));
    if (!z) continue;
    c.feat.armored.push(zs.length);
    zs.push({...z, armored: true} satisfies ZombieSpawn);
  }
  for (let k = 0; k < nP && any.length; k++) {
    const z = at(rng.weighted(any.map(q => [q, q.enemies * Math.sqrt(q.area.w * q.area.h)] as const)));
    if (z) zs.push(z);
  }
}
