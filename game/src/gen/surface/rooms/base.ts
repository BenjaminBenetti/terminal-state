// Task studio-surface-military-base-20261128-204709-01 (lane GEN): the MILITARY BASE's interior planner (district version 3 only:
// gen/surface/baseLayout.ts calls it for the compound's buildings through cityInteriors.ts planInteriors; the city's planner never sees
// these programmes). The InteriorBuilder helpers and EXISTING prop kinds only (+ lane KIT's srWeaponRack / srBunkBed):
//  - 'base-gatehouse': the guard room by the gate (desk, monitor desk, gun locker, field radio) and its store;
//  - 'base-motor-pool': the garage — one vehicle bay behind a roller door onto the hardstand (a parked army truck, tool chests, parts
//    shelves, work lights), the parts store and the shop office behind; one wheeled ammo crate ('base-motorpool-crate') on the bay floor
//    by the door, its dolly lane straight out of the roller door;
//  - 'base-barracks': the entry hall, bunk rooms (bunks, footlockers, lockers), the NCO room (the Breacher on its weapon rack), showers
//    and the day room; more bunk rooms upstairs (the dog-leg core);
//  - 'base-command': the command post — reception, the operations room (map table, radio console), comms and offices; upstairs the CO's
//    office (the Magistrate and its .50 boxes on the CO's rack, a safe), the XO's office, the briefing room, records. Its one-storey
//    operations ANNEX (the same programme on a plot with a roof) climbs to a reachable roof (the deep stores' bulkhead / roof door);
//  - 'base-armory': the issue room and the VAULT (weapon racks, gun lockers, gun safes, military crates): the Barrage and the 5.56 /
//    12-gauge extras on the racks, two wheeled ammo crates ('base-armory-crate') on the vault floor by the double door.
// Enemies: each building's ARMORED permanent interior enemies (ZombieSpawn.armored: lane ARMOR) and a few ordinary ones. The base-only
// finds carry PickupPlacement.reward = BASE_FIND_KEY (never re-rolled by the weapon-find variety: items/weaponVariety.ts skips rewards).
// The planner reports its finds / armored spawns / crates (plan-local indices) in InteriorPlan.features.base. Own forks only.

import type {Rng} from '../../../core/rng';
import {CELL, FLOOR} from '../../grid';
import {PROP_DEFS, type PropKind, type PropPlacement} from '../../props';
import {rowAlongWall, tryPlaceProp} from '../../placeKit';
import type {PickupPlacement, Side, ZombieSpawn} from '../../stationTypes';
import {ITEMS} from '../../../items/items';
import {AMMO_CRATE_TABLES, BASE_AMMO_50_ID, BASE_HANDCANNON_ID, BASE_LMG_ID, BASE_SHOTGUN_ID} from '../../../items/militaryBaseIds';
import {SR_WEAPON_RACK} from '../kinds';
import type {SPose, SurfaceBaseCrate} from '../surfaceTypes';
import type {InteriorPlan, InteriorPlot} from './api';
import {InteriorBuilder, type LRect, type RoomInfo} from './builder';
import {DOGLEG, carveDogLeg, dogLegLength, BULKHEAD} from './deepCore';
import {carveRoof} from './deepStores';
import {deepFinish} from './deepFinish';
import {againstWall, backOffice, centre, crewRoom, deskDecor, finishProps, lobby, privateOffice, stockRoom, wallRow, washroom, copyRoom, meetingRoom} from './dress';
import {planEntrances, planLights, planLoose, planWindows, spawnIn} from './finish';
import {assignLootKeys} from './lootKeys';
import {corridorFrame, frontAround, openOnto, rowRooms, type RoomDef} from './office';

/** The base programmes (GEN's ids; kept out of rooms/programmes.ts SURFACE_PROGRAMMES: the city never draws them). */
export const BASE_PROGRAMMES = ['base-gatehouse', 'base-motor-pool', 'base-barracks', 'base-command', 'base-armory'] as const;
export type BaseProgramme = (typeof BASE_PROGRAMMES)[number];
export const isBaseProgramme = (id: string): id is BaseProgramme => (BASE_PROGRAMMES as readonly string[]).includes(id);
/** PickupPlacement.reward of every base-only find (its weapons and their ammo). */
export const BASE_FIND_KEY = 'military-base';

/** Armored / ordinary interior enemies per programme ([lo, hi] each; the annex: its own row). */
export const BASE_ENEMIES: Readonly<Record<string, {armored: readonly [number, number]; plain: readonly [number, number]}>> = {
  'base-gatehouse': {armored: [1, 1], plain: [0, 1]},
  'base-motor-pool': {armored: [1, 2], plain: [1, 2]},
  'base-barracks': {armored: [2, 3], plain: [1, 2]},
  'base-command': {armored: [2, 3], plain: [1, 1]},
  annex: {armored: [1, 1], plain: [0, 1]},
  'base-armory': {armored: [2, 2], plain: [0, 0]},
};

/** What the base planner reports to GEN (InteriorPlan.features.base; plan-local pickup / zombie indices). */
export interface BasePlanFeatures {
  finds: number[];
  armored: number[];
  crates: SurfaceBaseCrate[];
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const D_ = (role: string, label: string, type: RoomDef['type'], w: number, o: Partial<RoomDef> = {}): RoomDef => ({role, label, type, w, ...o});
const known = (id: string): boolean => Object.prototype.hasOwnProperty.call(ITEMS, id);

interface Ctx { b: InteriorBuilder; rng: Rng; feat: BasePlanFeatures; racks: {p: PropPlacement; storey: number}[]; finds: {rack: 'nco' | 'co' | 'vault'; itemId: string; count: number; shelf: number; lx: number}[];
  crateSquares: {cells: LRect; storey: number; table: string}[]; armoredRooms: RoomInfo[] }

export function planBaseInterior(plot: InteriorPlot): InteriorPlan {
  const first = plot.kit.areas.length;
  const b = new InteriorBuilder(plot);
  const c: Ctx = {b, rng: b.rng.fork('base'), feat: {finds: [], armored: [], crates: []}, racks: [], finds: [], crateSquares: [], armoredRooms: []};
  const prog = b.b.programme;
  const annex = prog === 'base-command' && !!b.deep?.roof && b.storeys.length === 1;
  if (b.W >= 8 && b.D >= 8 && b.storeys.length) {
    if (prog === 'base-gatehouse') gatehouse(c);
    else if (prog === 'base-motor-pool') motorPool(c);
    else if (prog === 'base-barracks') barracks(c);
    else if (prog === 'base-command') { if (annex) annexPlan(c); else command(c); }
    else if (prog === 'base-armory') armory(c);
  }
  if (!b.rooms.length) b.room(0, {u: 0, v: 0, du: b.W, dv: b.D}, {type: 'office-room', label: 'Ground floor', role: 'plain', front: true, windows: 'office', enemies: 1});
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
    // the garage's roller door: vehicle height (cityInteriors.ts TALL_MAIN: the doorway it carves allows it); the armory vault sealed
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
function racks(c: Ctx, r: RoomInfo | null, n: number, sides?: readonly Side[]): PropPlacement[] {
  if (!r) return [];
  const out = wallRow(c.b.ctx(r.storey), r.area, 'srWeaponRack' as PropKind, n, c.rng.fork(`racks:${r.area.id}`), {front: 1.0, ...(sides ? {sides} : {})});
  for (const p of out) c.racks.push({p, storey: r.storey});
  return out;
}
/** Bunk room: KIT's steel bunks along two walls with footlockers, lockers (rooms/civic.ts bunks' scheme). */
function bunkRoom(c: Ctx, r: RoomInfo | null): void {
  if (!r) return;
  const ctx = c.b.ctx(r.storey), rng = c.rng.fork(`bunks:${r.area.id}`);
  r.area.purpose = 'locker-room';
  const sides = rng.shuffle(['N', 'S', 'E', 'W'] as Side[]);
  rowAlongWall(ctx, r.area, sides[0], 'srBunkBed' as PropKind, {max: 6, front: 1.0});
  rowAlongWall(ctx, r.area, sides[1], 'srBunkBed' as PropKind, {max: 5, front: 1.0});
  wallRow(ctx, r.area, 'footlocker', rng.int(2, 4), rng, {front: 0.6});
  wallRow(ctx, r.area, 'staffLockers', rng.int(1, 2), rng);
}
/** Keeps a free floor square for a wheeled ammo crate (cells kept clear before any dressing) and a lane from it to the main door. */
function crateSquare(c: Ctx, r: RoomInfo, L: LRect, table: string, lane: LRect | null): void {
  const b = c.b, g = b.grid(r.storey), cells: number[] = [];
  const put = (q: LRect) => { const w = b.rect(q); for (let y = w.y; y < w.y + w.h; y++) for (let x = w.x; x < w.x + w.w; x++) if (g.inBounds(x, y)) cells.push(g.idx(x, y)); };
  put(L);
  if (lane) put(lane);
  b.keepCells(r.storey, cells);
  c.crateSquares.push({cells: L, storey: r.storey, table});
}
/** The main entrance's span on the front wall (local u), or the middle. */
function mainSpan(b: InteriorBuilder): [number, number] {
  const m = b.ents.find(e => e.e.main && e.local === 'F') ?? b.ents.find(e => e.local === 'F');
  return m ? [m.s0, m.s1] : [Math.floor(b.W / 2) - 2, Math.floor(b.W / 2) + 2];
}

// ---------------------------------------------------------------------------------------------------------------------------
// Gatehouse

function gatehouse(c: Ctx): void {
  const b = c.b;
  const [s0, s1] = mainSpan(b);
  const cut = Math.max(8, Math.min(b.W - 7, s1 + 6 <= b.W - 7 ? s1 + 6 : s0 - 7));
  const guardL: LRect = cut > s1 ? {u: 0, v: 0, du: cut, dv: b.D} : {u: cut + 1, v: 0, du: b.W - cut - 1, dv: b.D};
  const storeL: LRect = cut > s1 ? {u: cut + 1, v: 0, du: b.W - cut - 1, dv: b.D} : {u: 0, v: 0, du: cut, dv: b.D};
  const guard = b.room(0, guardL, {type: 'office-room', label: 'Guard room', role: 'guard', front: true, windows: 'office', enemies: 1.5});
  const store = b.room(0, storeL, {type: 'storage', label: 'Gate store', role: 'store', windows: 'small', enemies: 0.5});
  b.door(guard, store, 2, {at: 'mid', staff: true});
  b.connectAll(0, guard);
  if (guard) {
    const ctx = b.ctx(0), rng = c.rng.fork('guard');
    guard.area.purpose = 'security-office';
    wallRow(ctx, guard.area, 'monitorDesk', 1, rng);
    wallRow(ctx, guard.area, 'desk', 1, rng);
    wallRow(ctx, guard.area, 'gunLocker', 1, rng);
    if (rng.chance(0.7)) againstWall(b, ctx, guard.area, 'srFieldRadio' as PropKind);
    if (rng.chance(0.5)) wallRow(ctx, guard.area, 'keyCabinet', 1, rng);
    c.armoredRooms.push(guard);
  }
  stockRoom(b, store, 'security-office', 'cartons');
}

// ---------------------------------------------------------------------------------------------------------------------------
// Motor pool garage

function motorPool(c: Ctx): void {
  const b = c.b, {W, D} = b;
  const back = Math.max(8, Math.min(12, Math.round(D * 0.26)));
  const bayD = D - back - 1;
  const bay = b.room(0, {u: 0, v: 0, du: W, dv: bayD}, {type: 'utility', label: 'Vehicle bay', role: 'bay', front: true, windows: 'high', enemies: 2.4});
  const parts = b.split('u', 0, W, [1.3, 0.8, 0.9], 8, [bayD + 1, D - 1]);
  const defs = [['Parts store', 'parts', 'stock-room'], ['Shop office', 'office', 'office-room'], ['Tool room', 'tools', 'utility']] as const;
  const backs: RoomInfo[] = [];
  parts.forEach(([s, e], j) => {
    const q = defs[j];
    const r = b.room(0, {u: s, v: bayD + 1, du: e - s, dv: back}, {type: q[2], label: q[0], role: q[1], windows: 'small', enemies: 0.8});
    if (r) { backs.push(r); b.door(bay, r, j === 0 ? 4 : 2, {at: 'mid', staff: true}); }
  });
  b.connectAll(0, bay);
  if (!bay) return;
  const [s0, s1] = mainSpan(b);
  const lane: LRect = {u: Math.max(0, s0 - 1), v: 0, du: Math.min(W, s1 + 2) - Math.max(0, s0 - 1), dv: bayD};
  // the motor-pool crate: on the bay floor beside the roller door's lane (a 2 m square), the lane out of the roller door kept clear
  const right = s1 + 2 + 5 <= W;
  const sq: LRect = right ? {u: s1 + 3, v: 3, du: 4, dv: 4} : {u: Math.max(0, s0 - 8), v: 3, du: 4, dv: 4};
  crateSquare(c, bay, sq, AMMO_CRATE_TABLES[1], lane);
  b.keepCells(0, (() => { const g = b.grid(0), w = b.rect(lane), out: number[] = []; for (let y = w.y; y < w.y + w.h; y++) for (let x = w.x; x < w.x + w.w; x++) out.push(g.idx(x, y)); return out; })());
  const ctx = b.ctx(0), rng = c.rng.fork('bay');
  bay.area.purpose = 'workshop';
  // a parked army truck in the bay, off the lane (anchored wreck: the garage reads as a motor pool)
  const tk = PROP_DEFS['srWreckArmyTruck' as PropKind];
  if (tk) {
    const farSide = right ? 'lo' : 'hi';
    for (const v of [Math.round(bayD * 0.55), Math.round(bayD * 0.45), Math.round(bayD * 0.65)]) {
      const u = farSide === 'lo' ? Math.max(3, Math.round(s0 * 0.45)) : Math.min(W - 3, Math.round(s1 + (W - s1) * 0.55));
      const p = b.world(u, v);
      const rot = b.front === 'N' || b.front === 'S' ? Math.PI / 2 : 0;
      if (tryPlaceProp(ctx, bay.area, 'srWreckArmyTruck' as PropKind, r3(p.x), r3(p.z), rot, {ring: 0.6})) break;
    }
  }
  wallRow(ctx, bay.area, 'rollingToolChest', rng.int(2, 3), rng);
  wallRow(ctx, bay.area, 'shelf', rng.int(2, 3), rng);
  wallRow(ctx, bay.area, 'partsBinRack', 1, rng);
  for (const k of ['tripodWorkLight', 'gasCylinderCart', 'portableGenerator', 'stepLadder', 'drumFan'] as const) if (rng.chance(0.6)) againstWall(b, ctx, bay.area, k as PropKind);
  for (const r of backs) {
    if (r.role === 'parts') stockRoom(b, r, 'workshop', 'parts');
    else if (r.role === 'office') backOffice(b, r, 'agent-office', false);
    else stockRoom(b, r, 'workshop', 'parts');
  }
  c.armoredRooms.push(bay);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Barracks

function barracks(c: Ctx): void {
  const b = c.b;
  const nco = b.b.name.endsWith('A');
  const f = corridorFrame(b, 2);
  const all: RoomInfo[] = [];
  for (let k = 0; k < f.n; k++) {
    const rooms: RoomInfo[] = [];
    if (k === 0) {
      const fr = frontAround(b, 0, f, D_('hall', 'Entry hall', 'office-lobby', 1, {front: true}), 14,
        [D_('bunks', 'Bunk room 1', 'crew-room', 1.0, {windows: 'office', enemies: 1.4})], [D_('bunks', 'Bunk room 2', 'crew-room', 1.0, {windows: 'office', enemies: 1.4})]);
      if (fr.centre) rooms.push(fr.centre);
      rooms.push(...fr.rooms);
      const backDefs = [nco ? D_('nco', 'NCO room', 'office-room', 0.8, {windows: 'small', enemies: 1.2}) : D_('day', 'Day room', 'crew-room', 1.0),
        D_('washroom', 'Showers', 'washroom', 0.8, {windows: 'small', enemies: 0.3}), D_('store', 'Kit store', 'storage', 0.7, {windows: 'none'})];
      for (const [j, Z] of f.backZones.entries()) rooms.push(...rowRooms(b, 0, Z, j === 0 ? backDefs.slice(0, 1) : backDefs.slice(1), 7));
    } else {
      rooms.push(...rowRooms(b, k, {u: 0, v: 0, du: b.W, dv: f.cv - 1}, [D_('bunks', 'Bunk room 3', 'crew-room', 1.0, {front: true, enemies: 1.4}),
        D_('bunks', 'Bunk room 4', 'crew-room', 1.0, {front: true, enemies: 1.4}), D_('bunks', 'Bunk room 5', 'crew-room', 1.0, {front: true, enemies: 1.2})], 10));
      const backDefs = [D_('day', 'Day room', 'crew-room', 1.0), D_('washroom', 'Washrooms', 'washroom', 0.7, {windows: 'small', enemies: 0.3})];
      for (const [j, Z] of f.backZones.entries()) rooms.push(...rowRooms(b, k, Z, j === 0 ? backDefs.slice(0, 1) : backDefs.slice(1), 7));
    }
    openOnto(b, k, f.corridors[k], rooms);
    all.push(...rooms);
  }
  for (const r of all) {
    switch (r.role) {
      case 'hall': lobby(b, r, 'office-reception'); break;
      case 'bunks': bunkRoom(c, r); break;
      case 'nco': ncoRoom(c, r); break;
      case 'day': crewRoom(b, r, 'staff-room'); break;
      case 'washroom': washroom(b, r); break;
      case 'store': stockRoom(b, r, 'storage', 'cartons'); break;
      default: break;
    }
    if (r.role === 'bunks' || r.role === 'nco') c.armoredRooms.push(r);
  }
}
/** The NCO's room: a desk, a footlocker, a locker, his weapon rack (the Breacher). */
function ncoRoom(c: Ctx, r: RoomInfo): void {
  const b = c.b, ctx = b.ctx(r.storey), rng = c.rng.fork(`nco:${r.area.id}`);
  r.area.purpose = 'security-office';
  racks(c, r, 1);
  wallRow(ctx, r.area, 'desk', 1, rng);
  wallRow(ctx, r.area, 'footlocker', 1, rng, {front: 0.6});
  wallRow(ctx, r.area, 'staffLockers', 1, rng);
  c.finds.push({rack: 'nco', itemId: BASE_SHOTGUN_ID, count: 1, shelf: 1, lx: 0});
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
      const backDefs = [D_('private', 'Duty office', 'office-room', 0.9), D_('washroom', 'Washrooms', 'washroom', 0.6, {windows: 'small', enemies: 0.3}),
        D_('records', 'Records', 'office-room', 0.8, {windows: 'none'})];
      for (const [j, Z] of f.backZones.entries()) rooms.push(...rowRooms(b, 0, Z, j === 0 ? backDefs.slice(0, 1) : backDefs.slice(1), 7));
    } else {
      rooms.push(...rowRooms(b, k, {u: 0, v: 0, du: b.W, dv: f.cv - 1}, [D_('co', 'Commanding officer', 'office-room', 1.1, {front: true, enemies: 1.2}),
        D_('meeting', 'Briefing room', 'office-room', 1.2, {front: true}), D_('xo', 'Executive officer', 'office-room', 0.9, {front: true})], 10));
      const backDefs = [D_('records', 'Archive', 'office-room', 0.9, {windows: 'none'}), D_('washroom', 'Washrooms', 'washroom', 0.6, {windows: 'small', enemies: 0.3})];
      for (const [j, Z] of f.backZones.entries()) rooms.push(...rowRooms(b, k, Z, j === 0 ? backDefs.slice(0, 1) : backDefs.slice(1), 7));
    }
    openOnto(b, k, f.corridors[k], rooms);
    all.push(...rooms);
  }
  // the CO's office: on the upper floor when it was carved, else the duty office stands in for it (the Magistrate is always found)
  const co = all.find(r => r.role === 'co') ?? all.find(r => r.role === 'private') ?? null;
  for (const r of all) {
    switch (r.role) {
      case 'lobby': lobby(b, r, 'office-reception'); break;
      case 'ops': opsRoom(c, r); break;
      case 'comms': commsRoom(c, r); break;
      case 'meeting': meetingRoom(b, r); break;
      case 'washroom': washroom(b, r); break;
      case 'records': copyRoom(b, r, true); break;
      case 'xo': privateOffice(b, r); break;
      case 'co': case 'private': if (r === co) coOffice(c, r); else privateOffice(b, r); break;
      default: break;
    }
    if (r.role === 'ops' || r.role === 'comms' || r.role === 'co' || r.role === 'meeting') c.armoredRooms.push(r);
  }
}
function opsRoom(c: Ctx, r: RoomInfo): void {
  const b = c.b, ctx = b.ctx(r.storey), rng = c.rng.fork(`ops:${r.area.id}`);
  r.area.purpose = 'security-office';
  centre(ctx, r.area, 'srMapTable' as PropKind, r.area.w >= r.area.h ? 0 : Math.PI / 2, 1.0);
  wallRow(ctx, r.area, 'radioConsole', 1, rng);
  wallRow(ctx, r.area, 'desk', rng.int(1, 2), rng);
  if (rng.chance(0.8)) againstWall(b, ctx, r.area, 'srFieldRadio' as PropKind);
  wallRow(ctx, r.area, 'filingCabinet', 1, rng);
}
function commsRoom(c: Ctx, r: RoomInfo): void {
  const b = c.b, ctx = b.ctx(r.storey), rng = c.rng.fork(`comms:${r.area.id}`);
  r.area.purpose = 'security-office';
  wallRow(ctx, r.area, 'radioConsole', 1, rng);
  wallRow(ctx, r.area, 'serverRack', rng.int(1, 2), rng);
  wallRow(ctx, r.area, 'desk', 1, rng);
  if (rng.chance(0.6)) againstWall(b, ctx, r.area, 'srFieldRadio' as PropKind);
}
/** The CO's office: the executive desk, a safe, his weapon rack (the Magistrate and its .50 rounds), a filing cabinet. */
function coOffice(c: Ctx, r: RoomInfo): void {
  const b = c.b, ctx = b.ctx(r.storey), rng = c.rng.fork(`co:${r.area.id}`);
  r.area.purpose = 'office-exec';
  racks(c, r, 1);
  if (!wallRow(ctx, r.area, 'executiveDesk', 1, rng).length) wallRow(ctx, r.area, 'desk', 1, rng);
  wallRow(ctx, r.area, 'safe', 1, rng);
  wallRow(ctx, r.area, 'filingCabinet', 1, rng);
  if (rng.chance(0.5)) wallRow(ctx, r.area, 'officeShelf', 1, rng);
  c.finds.push({rack: 'co', itemId: BASE_HANDCANNON_ID, count: 1, shelf: 1, lx: -0.35});
  for (let k = 0; k < 3; k++) c.finds.push({rack: 'co', itemId: BASE_AMMO_50_ID, count: 7, shelf: k === 0 ? 1 : 0, lx: k === 0 ? 0.4 : -0.4 + k * 0.4});
}

/** The operations annex: the radio room and the dog-leg up to its reachable roof (the deep stores' bulkhead and roof door). */
function annexPlan(c: Ctx): void {
  const b = c.b, {W, D} = b, roof = b.deep!.roof!;
  const top = {level: roof.level, y: r3(roof.y), ceil: r3(roof.y + BULKHEAD.inner)};
  const Lc = dogLegLength(b.storeys[0].y, top.y);
  const fits = D - Lc - 2 >= 8 && W >= DOGLEG.width + 8;
  const bz = fits ? D - Lc : D;
  const [s0, s1] = mainSpan(b);
  const cu = s1 < W - DOGLEG.width - 2 ? W - DOGLEG.width : 0;
  const room = b.room(0, {u: 0, v: 0, du: W, dv: fits ? bz - 1 : D}, {type: 'office-room', label: 'Radio room', role: 'radio', front: true, windows: 'office', enemies: 1.4});
  void s0;
  if (fits && room) {
    const side: LRect = cu === 0 ? {u: DOGLEG.width + 1, v: bz, du: W - DOGLEG.width - 1, dv: D - bz} : {u: 0, v: bz, du: W - DOGLEG.width - 1, dv: D - bz};
    const store = side.du >= 4 ? b.room(0, side, {type: 'storage', label: 'Signals store', role: 'store', windows: 'none', enemies: 0.4}) : null;
    if (store) b.door(room, store, 2, {at: 'mid', staff: true});
    b.storeys.push(top);
    const dl = carveDogLeg(b, {u: cu, v: bz, du: DOGLEG.width, dv: Lc}, 'v', 'lo', top.ceil, 'Stairs · Roof');
    if (dl) {
      b.landingDoor(dl.landings[0], room);
      carveRoof(b, dl.landings[1], {u: cu, v: bz, du: DOGLEG.width, dv: Lc}, c.rng.fork('roof'));
    } else b.storeys.pop();
    if (store) stockRoom(b, store, 'security-office', 'cartons');
  }
  b.connectAll(0, room);
  if (room) {
    const ctx = b.ctx(0), rng = c.rng.fork('radio');
    room.area.purpose = 'security-office';
    wallRow(ctx, room.area, 'radioConsole', 1, rng);
    wallRow(ctx, room.area, 'desk', 1, rng);
    centre(ctx, room.area, 'srMapTable' as PropKind, room.area.w >= room.area.h ? 0 : Math.PI / 2, 1.0);
    if (rng.chance(0.8)) againstWall(b, ctx, room.area, 'srFieldRadio' as PropKind);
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
  const mid = (s0 + s1 + 1) / 2;
  // the vault's double door straight behind the main door (dolly-wide), the lane through both kept clear
  b.door(issue, vault, 6, {at: Math.max(0, Math.min(1, (mid - 3 - 1) / Math.max(1, W - 8))), staff: true});
  b.connectAll(0, issue);
  if (!vault || !issue) return;
  const lu0 = Math.max(0, Math.floor(mid) - 4), lu1 = Math.min(W, Math.ceil(mid) + 4);
  const laneAll: LRect = {u: lu0, v: 0, du: lu1 - lu0, dv: D};
  const g = b.grid(0), cells: number[] = [];
  const w = b.rect(laneAll);
  for (let y = w.y; y < w.y + w.h; y++) for (let x = w.x; x < w.x + w.w; x++) cells.push(g.idx(x, y));
  b.keepCells(0, cells);
  // the two armory crates: on the vault floor either side of the lane, just inside the double door
  const v0 = issueD + 2;
  if (lu0 - 5 >= 0) crateSquare(c, vault, {u: lu0 - 5, v: v0, du: 4, dv: 4}, AMMO_CRATE_TABLES[0], null);
  if (lu1 + 5 <= W) crateSquare(c, vault, {u: lu1 + 1, v: v0, du: 4, dv: 4}, AMMO_CRATE_TABLES[0], null);
  if (c.crateSquares.filter(q => q.table === AMMO_CRATE_TABLES[0]).length < 2) crateSquare(c, vault, {u: lu0 + 2, v: Math.min(D - 5, v0 + 6), du: 4, dv: 4}, AMMO_CRATE_TABLES[0], null);
  const ctx = b.ctx(0), rng = c.rng.fork('vault');
  vault.area.purpose = 'mall-security';
  const back = b.side('B'), lo = b.side('L'), hi = b.side('R');
  racks(c, vault, 4, [back, lo, hi]);
  wallRow(ctx, vault.area, 'gunLocker', 2, rng);
  wallRow(ctx, vault.area, 'gunSafeTall', 1, rng);
  for (let k = rng.int(2, 3); k > 0; k--) againstWall(b, ctx, vault.area, 'srMilitaryCrate' as PropKind);
  issue.area.purpose = 'mall-security';
  wallRow(ctx, issue.area, 'desk', 1, rng);
  wallRow(ctx, issue.area, 'gunLocker', 1, rng);
  if (rng.chance(0.6)) wallRow(ctx, issue.area, 'shelf', 1, rng);
  c.finds.push({rack: 'vault', itemId: BASE_LMG_ID, count: 1, shelf: 1, lx: 0});
  c.finds.push({rack: 'vault', itemId: 'ammo_556', count: 60, shelf: 0, lx: -0.4});
  c.finds.push({rack: 'vault', itemId: 'ammo_556', count: 60, shelf: 2, lx: 0.4});
  c.finds.push({rack: 'vault', itemId: 'ammo_12ga', count: 16, shelf: 0, lx: 0.4});
  c.finds.push({rack: 'vault', itemId: 'ammo_12ga', count: 16, shelf: 2, lx: -0.4});
  c.armoredRooms.push(vault, issue);
}

// ---------------------------------------------------------------------------------------------------------------------------
// After the dressing: the finds on their racks, the crates' poses, the enemies

/** World point of a prop's local (lx, lz) (three.js rotation about +Y). */
const onProp = (p: PropPlacement, lx: number, lz: number): [number, number] => [p.x + lx * Math.cos(p.rot) + lz * Math.sin(p.rot), p.z - lx * Math.sin(p.rot) + lz * Math.cos(p.rot)];

function placeFinds(c: Ctx): void {
  const b = c.b;
  const rackOf = (which: 'nco' | 'co' | 'vault'): {p: PropPlacement; storey: number}[] => c.racks.filter(q => {
    const role = b.info(q.p.area)?.role;
    return which === 'nco' ? role === 'nco' : which === 'co' ? role === 'co' || role === 'private' : role === 'vault';
  });
  const used = new Map<PropPlacement, number>();
  for (const f of c.finds) {
    const rs = rackOf(f.rack);
    if (!rs.length) { fallbackFind(c, f); continue; }
    // the weapon on the first rack; its ammo spread over the racks (a shelf slot each)
    const k = f.itemId === BASE_LMG_ID || f.itemId === BASE_SHOTGUN_ID || f.itemId === BASE_HANDCANNON_ID ? 0 : (used.get(rs[0].p) ?? 0) % rs.length;
    const q = rs[Math.min(k, rs.length - 1)];
    used.set(rs[0].p, (used.get(rs[0].p) ?? 0) + 1);
    const shelf = SR_WEAPON_RACK.shelves[f.shelf];
    const [x, z] = onProp(q.p, f.lx, (shelf.z0 + shelf.z1) / 2);
    push(c, {itemId: f.itemId, count: f.count, x: r3(x), y: r3(q.p.y + shelf.y), z: r3(z), area: q.p.area, yaw: r3(q.p.rot), reward: BASE_FIND_KEY,
      ...(b.storeys[q.storey].level ? {level: b.storeys[q.storey].level} : {})});
  }
  // the crates: their kept squares' centres (free floor; lane CRATE seeds them once)
  for (const s of c.crateSquares) {
    const w = b.world(s.cells.u + s.cells.du / 2, s.cells.v + s.cells.dv / 2), f = b.storeys[s.storey];
    const pose: SPose = {x: r3(w.x), z: r3(w.z), yaw: r3(yawOf(b.side('F'))), level: f.level, y: r3(f.y)};
    c.feat.crates.push({pose, table: s.table});
  }
}
/** A find whose rack did not fit: on a free floor cell of its room (never lost: the base always holds its one of each). */
function fallbackFind(c: Ctx, f: Ctx['finds'][number]): void {
  const b = c.b;
  const room = b.rooms.find(r => (f.rack === 'nco' ? r.role === 'nco' : f.rack === 'co' ? r.role === 'co' || r.role === 'private' : r.role === 'vault'))
    ?? b.rooms.find(r => r.storey === 0 && r.role !== 'stair' && r.role !== 'stair-run');
  if (!room) return;
  const rng = c.rng.fork(`fallback:${f.itemId}:${c.feat.finds.length}`), st = b.storeys[room.storey], g = b.grid(room.storey), a = room.area;
  for (let t = 0; t < 40; t++) {
    const x = rng.int(a.x + 1, a.x + a.w - 2), y = rng.int(a.y + 1, a.y + a.h - 2), i = g.idx(x, y);
    if (g.area[i] !== a.id || !g.walkable(x, y) || g.rampIdx[i] >= 0) continue;
    push(c, {itemId: f.itemId, count: f.count, x: r3((x + 0.5) * CELL), y: r3(g.floorOf(i)), z: r3((y + 0.5) * CELL), area: a.id, reward: BASE_FIND_KEY,
      ...(st.level ? {level: st.level} : {})});
    return;
  }
}
function push(c: Ctx, p: PickupPlacement): void {
  // (an item lane ARMS has not defined yet is PENDING — planned but not emitted, like an undefined outdoor kind: gen/surface/outdoorKinds.ts)
  if (!known(p.itemId)) return;
  c.feat.finds.push(c.b.stub.pickups.length);
  c.b.stub.pickups.push(p);
}
const yawOf = (s: Side): number => ({N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2})[s];

function placeEnemies(c: Ctx, key: string): void {
  const b = c.b, row = BASE_ENEMIES[key] ?? {armored: [1, 2], plain: [1, 2]};
  const rng = c.rng.fork('enemies');
  const doors = b.doorIndex();
  const pool = c.armoredRooms.length ? c.armoredRooms : b.rooms.filter(r => r.enemies > 0 && r.role !== 'stair' && r.role !== 'stair-run' && r.role !== 'roof');
  const plainPool = b.rooms.filter(r => r.enemies > 0 && r.role !== 'stair' && r.role !== 'stair-run' && r.role !== 'roof' && r.area.w * r.area.h * CELL * CELL >= 6);
  const zs = b.stub.zombies;
  const nA = rng.int(row.armored[0], row.armored[1]), nP = rng.int(row.plain[0], row.plain[1]);
  for (let k = 0; k < nA && pool.length; k++) {
    const r = pool[k % pool.length];
    const z = spawnIn(b, r, zs, rng, doors.get(r.area.id) ?? []) ?? spawnIn(b, rng.pick(pool), zs, rng, []);
    if (!z) continue;
    const armored: ZombieSpawn = {...z, armored: true};
    c.feat.armored.push(zs.length);
    zs.push(armored);
  }
  for (let k = 0; k < nP && plainPool.length; k++) {
    const r = rng.weighted(plainPool.map(q => [q, q.enemies * Math.sqrt(q.area.w * q.area.h)] as const));
    const z = spawnIn(b, r, zs, rng, doors.get(r.area.id) ?? []);
    if (z) zs.push(z);
  }
}
