// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): THE WHEELED AMMO CRATES' FINITE CONTENTS AND THEIR ONE SEEDING —
// items/lootTables.ts AMMO_CRATE_LOOT (the two named tables), world/surface/cargoSeed.ts ammoCrateSlots / baseCrateRecord /
// seedBaseCrates, world/surface/cargo.ts SurfaceCargo.seed (a version-3 district's `SurfaceInfo.base.crates`). User: "Add wheeled ammo
// crates stocked with a finite inventory of ammunition … Preserve the crate's UID, contents and pose across the real journey and saves. No
// magical transfer, duplicated load or refill on revisit."
//  - the tables: one per contract name, exact, never empty, ammunition rows only, every row's box range in AMMO_CRATE_BOX, the worst case
//    fits the twelve slots; no existing table moved;
//  - the roll: deterministic per (district seed, crate index, table), ammunition only, real stacks with run item uids, each lot's two draws
//    taken even for an item this build lacks (so the other lots never depend on which items exist);
//  - the seeding: one record per crate with ONE uid from the train's counter after the depot's, in the same step behind the same marker;
//    no base (a version-1 / 2 district): exactly the old seeding; never twice, never refilled (an emptied crate / lane stays so);
//  - through the build order: the crates stand in the district as station units; ammunition taken out through the store view is gone from
//    the crate for good (a revisit shows the same uid with the reduced contents); only ammunition goes back in;
//  - Retry: back to the arrival snapshot (an unseeded district): the same first build again — the same uids, the same rounds, one unit each;
//    save -> Continue (the file text = export / import): the same records exactly, nothing seeded after it; a crate record holding
//    anything but ammunition is refused by the save's validation.
import {describe, expect, it} from 'vitest';
import {installCanvasShim} from './helpers/canvas2d';
import {installFakeDom} from './helpers/fakeDom';
import {
  AMMO_CRATE_SLOTS, EQUIPMENT, EQUIPMENT_LIMITS, STATION_EQUIPMENT_LANE, isAmmoItem, stationEquipmentOf, stationEquipmentProblem, type EquipmentJSON,
  type StationEquipmentJSON,
} from '../src/craft/equipment';
import {Rng, hashString} from '../src/core/rng';
import {Inventory, type SlotRef, type StoreRef, type StackJSON} from '../src/items/inventory';
import {ITEMS, itemDef} from '../src/items/items';
import {SCRAP_METAL} from '../src/items/craftMaterials';
import {AMMO_CRATE_BOX, AMMO_CRATE_BOX_FALLBACK, AMMO_CRATE_LOOT, BASE_ARMORY_CRATE, BASE_MOTORPOOL_CRATE, type LootSpec} from '../src/items/lootTables';
import {AMMO_CRATE_KIND, AMMO_CRATE_TABLES, BASE_AMMO_50_ID} from '../src/items/militaryBaseIds';
import {PlayerTrainRecord} from '../src/run/playerTrain';
import {createRun} from '../src/run/runState';
import {restoreCarry, restoreParticipants} from '../src/run/snapshot';
import {restoreRun, saveFileText} from '../src/save/serialize';
import {parseSaveText} from '../src/save/validate';
import type {SectionKey} from '../src/levels/types';
import type {SurfaceBaseCrate, SurfaceRecoverable} from '../src/gen/surface/surfaceTypes';
import {SurfaceCargo} from '../src/world/surface/cargo';
import {ammoCrateSlots, baseCrateRecord, baseCrateSalt, depotPick, seedBaseCrates, seedDepot} from '../src/world/surface/cargoSeed';
import {SURFACE_CARGO_LANE, surfaceCargoOf} from '../src/world/surface/cargoStore';
import {installEquipmentChestStore, storeViewOptions} from '../src/world/equipmentChestStore';
import {DISTRICT, STATION, cross, districtRoom, fakeSurface, recordUids} from './helpers/surfaceCargoHost';
import {holdE, lookAtUnit, stand} from './helpers/trainEquipmentHost';
import {frame, run, teardown} from './helpers/fuelCartsHost';
import {CART_LOOK} from '../src/world/fuelCartModel';
import {surfaceCrossers} from '../src/world/surface/crossing';
import {EQUIPMENT_TEXT} from '../src/world/trainEquipment';
import {Harness, LEVELS_STUB, SEEDS, fixtureCampaign, sid} from './helpers/saveFixture';

installCanvasShim(false);

const DEF = EQUIPMENT[AMMO_CRATE_KIND];
const pose = (x: number, z: number, yaw = 0, level = 0, y = 0) => ({x, z, yaw, level, y});
/** Three crates as the base generator lists them (two at the armory, one at the motor pool), inside the flat room. */
const CRATES: SurfaceBaseCrate[] = [
  {pose: pose(2.2, 1.4, 0.3), table: 'base-armory-crate'},
  {pose: pose(2.2, 5.4, Math.PI), table: 'base-armory-crate'},
  {pose: pose(5.6, 5.6, Math.PI / 2), table: 'base-motorpool-crate'},
];
const DEPOT: SurfaceRecoverable[] = [
  {kind: 'radar', pose: pose(4, 2, -1)},
  {kind: 'armor', pose: pose(4, 4.6, 1.2)},
  {kind: 'chest', pose: pose(6, 1.5, 3)},
];
const P = (index: number): SlotRef => ({bar: 'pack', index});
const S = (index: number): StoreRef => ({bar: 'store', index});

function deps(seed = 77) {
  const inv = new Inventory(), train = new PlayerTrainRecord();
  return {inv, train, d: {seed, nextUid: () => train.equipment.nextUid(), makeStack: (id: string, n: number) => inv.makeStack(id, n)}};
}
/** A crate's contents without the run item uids. */
const contents = (slots: readonly (StackJSON | null)[] | undefined) => (slots ?? []).map(s => s && `${s.itemId}×${s.count}`);
const total = (slots: readonly (StackJSON | null)[] | undefined, id?: string) => (slots ?? []).reduce((n, s) => n + (s && (!id || s.itemId === id) ? s.count : 0), 0);
const crates = (recs: readonly EquipmentJSON[]) => recs.filter(r => r.kind === AMMO_CRATE_KIND);
/** A station record wheeled aboard: the same uid / slots at a train-local pose (aboard records carry no storey). */
function aboardOf(r: EquipmentJSON, x: number, z: number, yaw: number): EquipmentJSON {
  const {level: _level, ...rest} = r;
  return {...rest, x, y: 0.2, z, yaw};
}
/** A live unit's stacks as records (uid, item, count). */
const liveSlots = (eq: {unit(uid: string): {slots: readonly ({uid: number; itemId: string; count: number} | null)[] | null} | null | undefined}, uid: string) =>
  eq.unit(uid)!.slots!.map(s => s && ({uid: s.uid, itemId: s.itemId, count: s.count}) as StackJSON);

describe('the ammo crate tables (items/lootTables.ts)', () => {
  it('one exact, never-empty, no-salvage table per contract name; ammunition rows only, each with its box range; the worst case fits', () => {
    expect(Object.keys(AMMO_CRATE_LOOT).sort()).toEqual([...AMMO_CRATE_TABLES].sort());
    expect(AMMO_CRATE_LOOT['base-armory-crate']).toBe(BASE_ARMORY_CRATE);
    expect(AMMO_CRATE_LOOT['base-motorpool-crate']).toBe(BASE_MOTORPOOL_CRATE);
    for (const name of AMMO_CRATE_TABLES) {
      const t: LootSpec = AMMO_CRATE_LOOT[name];
      expect([t.exact, t.empty, t.salvage], name).toEqual([true, 0, false]);
      const [lo, hi] = t.lots!;
      expect(lo >= 1 && lo <= hi, name).toBe(true);
      for (const [id, w] of t.items) {
        expect(w, `${name} ${id}`).toBeGreaterThan(0);
        // (the base-only .50 rounds are lane ARMS's item: by category the moment it exists, skipped until then)
        if (ITEMS[id]) expect(isAmmoItem(id), `${name} ${id}`).toBe(true);
        else expect(id).toBe(BASE_AMMO_50_ID);
        const box = AMMO_CRATE_BOX[id];
        expect(box, `${name} ${id}`).toBeTruthy();
        expect(box[0] >= 1 && box[0] <= box[1], `${name} ${id}`).toBe(true);
        if (ITEMS[id]) expect(box[1], `${name} ${id}: one box is one stack at most`).toBeLessThanOrEqual(itemDef(id).stackMax);
      }
      // the worst case: every lot opens a new stack, plus one overflow per item — still within the twelve slots
      expect(hi + t.items.length, name).toBeLessThanOrEqual(AMMO_CRATE_SLOTS);
    }
    // the armory's crates carry more than the motor pool's
    expect(BASE_ARMORY_CRATE.lots![1]).toBeGreaterThan(BASE_MOTORPOOL_CRATE.lots![1]);
    expect(AMMO_CRATE_BOX_FALLBACK[0]).toBeGreaterThanOrEqual(1);
  });
});

describe('a crate\'s roll (pure)', () => {
  it('deterministic per stream; ammunition only, never empty, each lot a box; real stacks with distinct run uids, each within its stack', () => {
    for (const name of AMMO_CRATE_TABLES) {
      const t = AMMO_CRATE_LOOT[name], [lo, hi] = t.lots!;
      const ids = new Set(t.items.map(r => r[0]));
      let maxLots = 0;
      for (let seed = 1; seed <= 300; seed++) {
        const inv = new Inventory();
        const slots = ammoCrateSlots(new Rng(seed), AMMO_CRATE_SLOTS, (id, n) => inv.makeStack(id, n), t);
        expect(slots.length).toBe(AMMO_CRATE_SLOTS);
        const st = slots.filter(Boolean) as StackJSON[];
        expect(st.length, `${name} ${seed}`).toBeGreaterThan(0);
        for (const s of st) {
          expect(ids.has(s.itemId) && isAmmoItem(s.itemId), `${name} ${seed} ${s.itemId}`).toBe(true);
          expect(s.count >= 1 && s.count <= itemDef(s.itemId).stackMax).toBe(true);
        }
        expect(new Set(st.map(s => s.uid)).size).toBe(st.length);
        // every round is from lo..hi boxes of the table's own sizes
        const n = st.reduce((a, s) => a + s.count, 0);
        const minBox = Math.min(...[...ids].filter(id => ITEMS[id]).map(id => AMMO_CRATE_BOX[id][0]));
        const maxBox = Math.max(...[...ids].map(id => AMMO_CRATE_BOX[id][1]));
        expect(n, `${name} ${seed}`).toBeLessThanOrEqual(hi * maxBox);
        expect(n, `${name} ${seed}`).toBeGreaterThanOrEqual(minBox); // (at least one defined box: never empty)
        maxLots = Math.max(maxLots, st.length);
        // the same stream: the same rounds
        const again = ammoCrateSlots(new Rng(seed), AMMO_CRATE_SLOTS, (id, k) => new Inventory().makeStack(id, k), t);
        expect(contents(again)).toEqual(contents(slots));
      }
      expect(maxLots).toBeGreaterThanOrEqual(lo);
    }
    // varied: not one fixed crate
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) seen.add(JSON.stringify(contents(ammoCrateSlots(new Rng(seed), AMMO_CRATE_SLOTS, (id, n) => new Inventory().makeStack(id, n), BASE_ARMORY_CRATE))));
    expect(seen.size).toBeGreaterThan(30);
  });

  it('each lot takes its two draws even for an item this build lacks (skipped): every other lot is the same; non-ammunition never goes in', () => {
    const base: LootSpec = {items: [['ammo_556', 3], ['ammo_9mm', 1.5]], lots: [4, 6], empty: 0, exact: true, salvage: false};
    const lacking: LootSpec = {...base, items: [['ammo_556', 3], ['ammo_zzz_not_an_item', 1.5]]};
    const scrap: LootSpec = {...base, items: [['ammo_556', 3], [SCRAP_METAL, 1.5]]};
    for (let seed = 1; seed <= 120; seed++) {
      const mk = () => { const inv = new Inventory(); return (id: string, n: number) => inv.makeStack(id, n); };
      const a = ammoCrateSlots(new Rng(seed), AMMO_CRATE_SLOTS, mk(), base);
      const b = ammoCrateSlots(new Rng(seed), AMMO_CRATE_SLOTS, mk(), lacking);
      const c = ammoCrateSlots(new Rng(seed), AMMO_CRATE_SLOTS, mk(), scrap);
      expect(total(b, 'ammo_556'), `seed ${seed}`).toBe(total(a, 'ammo_556'));
      expect(total(c, 'ammo_556'), `seed ${seed}`).toBe(total(a, 'ammo_556'));
      expect(total(b)).toBe(total(b, 'ammo_556'));
      expect(total(c, SCRAP_METAL)).toBe(0);
    }
  });
});

describe('the base crates -> station records (pure)', () => {
  it('one record per crate in list order, ONE uid each from the train\'s counter, at its pose (4 dp, storey clamped); unknown tables skipped', () => {
    const {d, train} = deps(77);
    train.equipment.seq = 20;
    const recs = seedBaseCrates([...CRATES, {pose: pose(1, 1, 0, 70, 0.33333333), table: 'base-armory-crate'}, {pose: pose(3, 3), table: 'no-such-table'}], d, 48);
    expect(recs.map(r => [r.uid, r.kind])).toEqual([['eq-21', AMMO_CRATE_KIND], ['eq-22', AMMO_CRATE_KIND], ['eq-23', AMMO_CRATE_KIND], ['eq-24', AMMO_CRATE_KIND]]);
    expect(train.equipment.seq).toBe(24); // (the unknown table spent no uid)
    expect(recs.map(r => [r.x, r.y, r.z, r.yaw, r.level])).toEqual([
      [2.2, 0, 1.4, 0.3, 0], [2.2, 0, 5.4, 3.1416, 0], [5.6, 0, 5.6, 1.5708, 0], [1, 0.3333, 1, 0, 63],
    ]);
    expect(recs.every(r => r.slots!.length === DEF.slots && total(r.slots) > 0)).toBe(true);
    expect(stationEquipmentProblem({v: 1, here: recs})).toBeNull();
    // the room bound: never more than the lane's room (the rest stay unseeded), none invented
    const few = deps(77);
    expect(seedBaseCrates(CRATES, few.d, 2).length).toBe(2);
    expect(seedBaseCrates(CRATES, few.d, 0)).toEqual([]);
    expect(few.train.equipment.seq).toBe(2);
  });

  it('each crate on its own stream (district seed, index, table): the same district the same rounds; another district others', () => {
    const a = seedBaseCrates(CRATES, deps(77).d, 48), b = seedBaseCrates(CRATES, deps(77).d, 48);
    expect(a.map(r => contents(r.slots))).toEqual(b.map(r => contents(r.slots)));
    expect(seedBaseCrates(CRATES, deps(78).d, 48).map(r => contents(r.slots))).not.toEqual(a.map(r => contents(r.slots)));
    // the stream is the crate's own: the depot's / any earlier unit's uids or draws never shift it
    const {d, train} = deps(77);
    train.equipment.seq = 9;
    seedDepot(DEPOT, d, 48);
    const later = seedBaseCrates(CRATES, d, 48);
    expect(later.map(r => contents(r.slots))).toEqual(a.map(r => contents(r.slots)));
    CRATES.forEach((c, i) => {
      const own = ammoCrateSlots(new Rng(hashString(baseCrateSalt(i, c.table), 77)), DEF.slots, (id, n) => new Inventory().makeStack(id, n), AMMO_CRATE_LOOT[c.table as 'base-armory-crate']);
      expect(contents(a[i].slots)).toEqual(contents(own));
    });
    expect(baseCrateSalt(2, 'base-motorpool-crate')).toBe('surface-base-crate:2:base-motorpool-crate');
    expect(baseCrateRecord({pose: pose(0, 0), table: 'nope'}, 0, deps().d)).toBeNull();
    // a record holding anything but ammunition is refused (the save's validation reads the same rule)
    const bad = JSON.parse(JSON.stringify(a[0])) as EquipmentJSON;
    bad.slots![11] = {uid: 9999, itemId: SCRAP_METAL, count: 1} as StackJSON;
    expect(stationEquipmentProblem({v: 1, here: [bad]})).toMatch(/ammo crate slots take only ammo/);
  });
});

describe('SurfaceCargo.seed with a Military Base: the same step, the same marker; once', () => {
  const newCargo = () => {
    const r = createRun({seeds: SEEDS, start: {level: 'subway', section: 'main'}, levels: LEVELS_STUB, campaign: null});
    r.current = {...DISTRICT};
    const {inv, train} = deps(77);
    return {r, inv, train, c: new SurfaceCargo({sectionHooks: [], run: r, inv, playerTrain: train, hud: {toast: () => {}}})};
  };

  it('a version-3 district: the depot\'s one unit then the three crates (uids after it), the marker as before; again / emptied: nothing', () => {
    const {r, train, c} = newCargo();
    expect(c.seed(fakeSurface(DEPOT, 77, CRATES))).toBe(4);
    const here = r.laneStore<StationEquipmentJSON>(STATION_EQUIPMENT_LANE)!.here;
    expect(here.map(u => u.uid)).toEqual(['eq-1', 'eq-2', 'eq-3', 'eq-4']);
    expect(here.map(u => u.kind).slice(1)).toEqual([AMMO_CRATE_KIND, AMMO_CRATE_KIND, AMMO_CRATE_KIND]);
    expect(r.laneStore(SURFACE_CARGO_LANE)).toEqual({v: 2, seeded: 1, depot: [depotPick(DEPOT, 77)]});
    expect(c.counts).toMatchObject({seeded: 1, seededUnits: 4, seededCrates: 3});
    expect(train.equipment.seq).toBe(4);
    // the depot's unit is exactly the one a district without a base gets
    const plain = newCargo();
    expect(plain.c.seed(fakeSurface(DEPOT, 77))).toBe(1);
    const depotOnly = plain.r.laneStore<StationEquipmentJSON>(STATION_EQUIPMENT_LANE)!.here;
    expect(JSON.stringify(depotOnly)).toBe(JSON.stringify(here.slice(0, 1)));
    expect(plain.c.counts.seededCrates).toBe(0);
    // never twice; the player emptied a crate, then took them all away: never refilled, never replaced
    const before = JSON.stringify(r.laneStore(STATION_EQUIPMENT_LANE));
    expect(c.seed(fakeSurface(DEPOT, 77, CRATES))).toBe(0);
    expect(JSON.stringify(r.laneStore(STATION_EQUIPMENT_LANE))).toBe(before);
    const emptied = JSON.parse(before) as StationEquipmentJSON;
    emptied.here[1].slots = emptied.here[1].slots!.map(() => null);
    r.setLaneStore(STATION_EQUIPMENT_LANE, emptied);
    expect(c.seed(fakeSurface(DEPOT, 77, CRATES))).toBe(0);
    expect(total(r.laneStore<StationEquipmentJSON>(STATION_EQUIPMENT_LANE)!.here[1].slots)).toBe(0);
    r.setLaneStore(STATION_EQUIPMENT_LANE, undefined);
    expect(c.seed(fakeSurface(DEPOT, 77, CRATES))).toBe(0);
    expect(r.laneStore(STATION_EQUIPMENT_LANE)).toBeUndefined();
    expect([train.equipment.seq, c.counts.seededCrates]).toEqual([4, 3]);
  });

  it('a base without crates, or a district seeded before the base existed: nothing more; the lane bound holds', () => {
    const a = newCargo();
    expect(a.c.seed(fakeSurface(DEPOT, 77, []))).toBe(1);
    // (a marker written by an older build: the base's crates are not added to an already-seeded district)
    const b = newCargo();
    b.r.setLaneStore(SURFACE_CARGO_LANE, {v: 2, seeded: 1, depot: []});
    expect(b.c.seed(fakeSurface(DEPOT, 77, CRATES))).toBe(0);
    expect(b.r.laneStore(STATION_EQUIPMENT_LANE)).toBeUndefined();
    // one free place: the depot's unit takes it; no crate is pushed past the bound
    const full = newCargo();
    const many = Array.from({length: EQUIPMENT_LIMITS.station - 2}, (_, i) => ({uid: `eq-${100 + i}`, kind: 'radar' as const, x: 1, y: 0, z: 1, yaw: 0, level: 0}));
    full.r.setLaneStore(STATION_EQUIPMENT_LANE, {v: 1, here: many});
    expect(full.c.seed(fakeSurface(DEPOT, 77, CRATES))).toBe(2);
    expect(stationEquipmentOf(full.r.laneStore(STATION_EQUIPMENT_LANE)).length).toBe(EQUIPMENT_LIMITS.station);
    expect(crates(stationEquipmentOf(full.r.laneStore(STATION_EQUIPMENT_LANE))).length).toBe(1);
  });
});

describe('the crates through the build order (the flat room as the district)', () => {
  /** The real store view over the room's equipment (qa host: no pointer lock). */
  function storeOf(w: ReturnType<typeof districtRoom>) {
    const h = w.h;
    return installEquipmentChestStore({get inv() { return h.inv; }, player: h.player, state: 'playing', qa: true, hud: h.hud, sfx: null, trainEquipment: w.eq,
      trainRide: {riding: false}, frameHooks: h.frameHooks, sectionHooks: h.sectionHooks} as never);
  }

  it('they stand as station units at their poses; ammunition taken out is gone for good; a revisit: the same uids, the reduced contents', () => {
    const w = districtRoom({crates: CRATES, seed: 77});
    const {eq, h} = w;
    expect(eq.all().map(u => [u.uid, u.kind, u.mode, u.owner])).toEqual(['eq-1', 'eq-2', 'eq-3'].map(id => [id, AMMO_CRATE_KIND, 'world', 'station']));
    CRATES.forEach((c, i) => {
      const b = eq.unit(`eq-${i + 1}`)!.body;
      expect([b.x, b.z]).toEqual([c.pose.x, c.pose.z]);
      expect(b.yaw).toBeCloseTo(c.pose.yaw, 3);
    });
    expect(w.cargo.counts).toMatchObject({seeded: 1, seededCrates: 3});
    const rolled = seedBaseCrates(CRATES, deps(77).d, 48).map(r => contents(r.slots));
    expect(['eq-1', 'eq-2', 'eq-3'].map(id => contents(liveSlots(eq, id)))).toEqual(rolled);
    // the store view: "Ammo crate", ammunition only, nothing restocked
    const store = storeOf(w);
    expect(storeViewOptions(DEF)).toMatchObject({id: 'ammo-crateview', name: 'Ammo crate', slots: AMMO_CRATE_SLOTS, stow: false, heading: 'Ammunition only · finite, never restocked'});
    const crate = eq.unit('eq-1')!;
    stand(h, crate.body.x + 0.9, crate.body.z, Math.PI / 2, 0);
    const dom = installFakeDom(); // (the view's DOM, only while it is open: the world's canvas shim stays for the builds)
    expect(store.open(crate)).toBe(true);
    expect(store.qa()).toMatchObject({open: true, unit: 'eq-1', kind: AMMO_CRATE_KIND, view: 'ammo-crateview', slots: AMMO_CRATE_SLOTS});
    expect(dom.el('#app').children.find(c => c.id === 'ammo-crateview')!.innerHTML).toContain('Ammunition only · finite, never restocked');
    const k = crate.slots!.findIndex(Boolean), taken = crate.slots![k]!;
    const was = {uid: taken.uid, itemId: taken.itemId, count: taken.count}, all = total(crate.slots!.map(s => s && {uid: s.uid, itemId: s.itemId, count: s.count}));
    expect(store.view.quick(S(k))).toBe(was.count);
    expect(crate.slots![k]).toBeNull();
    const inPocket = h.inv.allStacks(false).find(s => s.uid === was.uid)!;
    expect([inPocket.itemId, inPocket.count]).toEqual([was.itemId, was.count]); // (the same stack: no copy made)
    // only ammunition goes back in
    const scrap = h.inv.makeStack(SCRAP_METAL, 3);
    h.inv.set(P(5), scrap);
    expect(store.view.move(P(5), S(k))).toBe('refused');
    expect(crate.slots![k]).toBeNull();
    store.close('user');
    dom.uninstall();
    // leave and come back twice: the same three, the taken stack still taken, never refilled, no uid spent
    for (let i = 0; i < 2; i++) { cross(w, STATION, false); cross(w, DISTRICT, true); }
    expect(eq.all().map(u => u.uid)).toEqual(['eq-1', 'eq-2', 'eq-3']);
    const back = eq.unit('eq-1')!.slots!.map(s => s && {uid: s.uid, itemId: s.itemId, count: s.count});
    expect(back[k]).toBeNull();
    expect(total(back)).toBe(all - was.count);
    expect(back.some(s => s?.uid === was.uid)).toBe(false);
    expect(['eq-2', 'eq-3'].map(id => contents(liveSlots(eq, id)))).toEqual(rolled.slice(1));
    expect([w.cargo.counts.seeded, w.cargo.counts.seededCrates, h.playerTrain.equipment.seq]).toEqual([1, 3, 3]);
    expect(recordUids(w)).toEqual(['eq-1', 'eq-2', 'eq-3']);
    // the flushed record: the same reduced contents
    eq.flush();
    const lane = stationEquipmentOf(h.run.laneStore(STATION_EQUIPMENT_LANE, DISTRICT));
    expect(total(lane.find(u => u.uid === 'eq-1')!.slots)).toBe(all - was.count);
    expect(surfaceCargoOf(h.run.laneStore(SURFACE_CARGO_LANE, DISTRICT))).toMatchObject({v: 2, seeded: 1, depot: []});
  });
});

describe('a grabbed crate at the crossing (the cargo participant)', () => {
  /** The motor-pool crate (eq-3: room behind its handle in the flat room). */
  const MP = 'eq-3';
  function grabbed() {
    const w = districtRoom({crates: CRATES, seed: 77});
    const crate = w.eq.unit(MP)!, b = crate.body;
    stand(w.h, b.x - Math.sin(b.yaw) * 1.2, b.z - Math.cos(b.yaw) * 1.2, b.yaw + Math.PI, 0);
    frame(w.h);
    lookAtUnit(w.h, crate, 0, CART_LOOK.handle.y, CART_LOOK.handle.z);
    frame(w.h);
    holdE(w.h);
    expect(w.eq.grab?.unit).toBe(crate);
    run(w.h, 0.2);
    return {...w, crate, crosser: surfaceCrossers(w.h).find(c => c.name === 'cargo')!, rounds: contents(liveSlots(w.eq, MP))};
  }

  it('refused at a full destination (the reason); departed then aborted after the world went: in the district\'s lane exactly, its rounds kept', () => {
    const w = grabbed(), {eq, h, crosser} = w;
    const full = Array.from({length: EQUIPMENT_LIMITS.station}, (_, i) => ({uid: `eq-${100 + i}`, kind: 'radar' as const, x: 2, y: 0, z: 2, yaw: 0, level: 0}));
    h.run.setLaneStore(STATION_EQUIPMENT_LANE, {v: 1, here: full}, STATION);
    expect(crosser.refuse!(DISTRICT, STATION)).toBe(EQUIPMENT_TEXT.crossFull(DEF.the, EQUIPMENT_LIMITS.station, EQUIPMENT_LIMITS.station));
    expect([eq.grab?.unit.uid, eq.inTransit]).toEqual([MP, null]); // (refused: nothing departed, still grabbed)
    h.run.setLaneStore(STATION_EQUIPMENT_LANE, undefined, STATION);
    crosser.depart(DISTRICT, STATION);
    const rec = eq.inTransit!;
    expect([rec.uid, contents(rec.slots)]).toEqual([MP, w.rounds]);
    teardown(h);
    crosser.abort!(DISTRICT);
    expect(eq.inTransit).toBeNull();
    expect(stationEquipmentOf(h.run.laneStore(STATION_EQUIPMENT_LANE, DISTRICT)).find(r => r.uid === MP)).toEqual(rec);
    expect(recordUids(w)).toEqual(['eq-1', 'eq-2', 'eq-3']);
    w.enter(DISTRICT, true);
    frame(h);
    expect([eq.unit(MP)!.mode, contents(liveSlots(eq, MP))]).toEqual(['world', w.rounds]);
    expect(w.cargo.counts.seededCrates).toBe(3); // (the entry after the abort: never seeded again)
  });

  it('departed and arrived in the station: in front of the arrival pose, grabbed, the same uid and rounds; listed there at once', () => {
    const w = grabbed(), {eq, h, crosser} = w;
    crosser.depart(DISTRICT, STATION);
    expect(eq.aboard().map(r => r.uid)).toEqual([MP]); // (the train's while between the worlds)
    teardown(h);
    w.enter(STATION, false);
    stand(h, 2, 4.5, Math.PI, 0);
    crosser.arrive(STATION);
    const u = eq.unit(MP)!;
    expect([u.mode, eq.grab?.unit === u, eq.inTransit, contents(liveSlots(eq, MP))]).toEqual(['world', true, null, w.rounds]);
    expect(stationEquipmentOf(h.run.laneStore(STATION_EQUIPMENT_LANE, STATION)).map(r => r.uid)).toEqual([MP]);
    expect(recordUids(w)).toEqual(['eq-1', 'eq-2', 'eq-3']);
  });
});

describe('the crates through Retry and save -> Continue', () => {
  const D: SectionKey = {level: 'subway', section: 'surface', station: sid(1)};
  /** The harness run as the cargo sees it in section `k`. */
  const inSection = (hs: Harness, k: SectionKey) => ({
    current: k,
    laneStore: (lane: string, key?: SectionKey) => hs.run.laneStore(lane, key ?? k),
    setLaneStore: (lane: string, data: unknown, key?: SectionKey) => hs.run.setLaneStore(lane, data, key ?? k),
  });
  const cargoOf = (hs: Harness) => new SurfaceCargo({sectionHooks: [], run: inSection(hs, D), inv: hs.inv, playerTrain: hs.train, hud: {toast: () => {}}});
  const laneOf = (hs: Harness) => JSON.parse(JSON.stringify(hs.run.laneStore<StationEquipmentJSON>(STATION_EQUIPMENT_LANE, D) ?? null)) as StationEquipmentJSON | null;
  function arrived(): Harness {
    const hs = new Harness(fixtureCampaign({current: sid(1), known: [sid(0), sid(1), sid(2)], visited: [sid(0), sid(1), sid(2)]}));
    hs.run.current = {level: 'subway', section: 'main', station: sid(1)};
    hs.run.memory().visits = 1;
    hs.takeEntry(); // the arrival at the station: its district not entered yet
    return hs;
  }
  /** Every item uid of the run's records, the pockets included: never one twice. */
  function itemUidsOnce(hs: Harness): void {
    const ids: number[] = hs.inv.allStacks(false).map(s => s.uid);
    for (const r of hs.train.equipment.records()) for (const s of r.slots ?? []) if (s) ids.push(s.uid);
    for (const k of [D, {...D, section: 'main'}]) for (const r of stationEquipmentOf(hs.run.laneStore(STATION_EQUIPMENT_LANE, k))) for (const s of r.slots ?? []) if (s) ids.push(s.uid);
    expect(new Set(ids).size).toBe(ids.length);
  }

  it('Retry: back to the arrival — the crate taken aboard goes, the district seeds its first build again: the same uids, the same rounds', () => {
    const hs = arrived();
    hs.run.memory(D).visits = 1;
    expect(cargoOf(hs).seed(fakeSurface([], 77, CRATES))).toBe(3);
    const first = laneOf(hs)!;
    expect(first.here.map(u => u.uid)).toEqual(['eq-1', 'eq-2', 'eq-3']);
    // the player emptied part of eq-2 and wheeled eq-1 aboard (its record moved from the district's lane to the train's)
    const after = JSON.parse(JSON.stringify(first)) as StationEquipmentJSON;
    after.here[1].slots![after.here[1].slots!.findIndex(Boolean)] = null;
    const [one] = after.here.splice(0, 1);
    hs.run.setLaneStore(STATION_EQUIPMENT_LANE, after, D);
    hs.train.equipment.load({v: 1, seq: hs.train.equipment.seq, aboard: [aboardOf(one, 1, 0.4, 0)]});
    expect(hs.train.equipment.records().map(r => r.uid)).toEqual(['eq-1']);
    // Retry (Game.retryLevel's order): the station's memories of the entry, the carry state, the participants (the train's units / counter)
    const snap = hs.run.entry!;
    hs.run.restoreScopeMemories({level: snap.level, section: snap.section, station: snap.station}, snap.memories);
    const inv = restoreCarry(snap, {player: hs.player, survival: hs.survival, battery: hs.battery, stats: hs.stats});
    hs.inv.loadJSON(inv.toJSON());
    restoreParticipants(snap, hs.participants);
    hs.inv.reserveUids(hs.train.lockbox.maxUid());
    hs.inv.reserveUids(hs.train.equipment.maxUid());
    expect(hs.train.equipment.records()).toEqual([]);
    expect(hs.run.laneStore(SURFACE_CARGO_LANE, D)).toBeUndefined();
    expect(hs.train.equipment.seq).toBe(0);
    // the district's first build again: exactly the arrival's crates (uids, poses, rounds); one record each
    hs.run.memory(D).visits = 1;
    expect(cargoOf(hs).seed(fakeSurface([], 77, CRATES))).toBe(3);
    const again = laneOf(hs)!;
    expect(again.here.map(u => [u.uid, u.x, u.z, u.yaw, contents(u.slots)])).toEqual(first.here.map(u => [u.uid, u.x, u.z, u.yaw, contents(u.slots)]));
    expect(hs.train.equipment.seq).toBe(3);
    itemUidsOnce(hs);
  });

  it('save -> Continue (the file text: export / import): the crates\' records exactly, the marker, the counter; nothing seeded after it', () => {
    const hs = arrived();
    hs.run.memory(D).visits = 1;
    expect(cargoOf(hs).seed(fakeSurface(DEPOT, 77, CRATES))).toBe(4);
    // some rounds taken from a crate (its record as the equipment's flush writes it), one crate wheeled aboard
    const lane = laneOf(hs)!;
    const c = lane.here[1];
    const k = c.slots!.findIndex(Boolean);
    c.slots![k] = {...c.slots![k]!, count: Math.max(1, Math.floor(c.slots![k]!.count / 2))};
    const [aboard] = lane.here.splice(3, 1);
    hs.run.setLaneStore(STATION_EQUIPMENT_LANE, lane, D);
    hs.train.equipment.load({v: 1, seq: hs.train.equipment.seq, aboard: [aboardOf(aboard, 1, 0.4, 0.25)]});
    expect(hs.train.equipment.records().map(r => r.uid)).toEqual(['eq-4']);
    const want = {lane: laneOf(hs), train: JSON.parse(JSON.stringify(hs.train.equipment.records())) as EquipmentJSON[], seq: hs.train.equipment.seq, marker: hs.run.laneStore(SURFACE_CARGO_LANE, D)};
    const parsed = parseSaveText(saveFileText(hs.file('manual', 1)));
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    const b = new Harness(null);
    expect(restoreRun(parsed.value.run, b.target()).failed).toEqual([]); // Continue
    expect(laneOf(b)).toEqual(want.lane);
    expect(JSON.parse(JSON.stringify(b.train.equipment.records()))).toEqual(want.train);
    expect([b.train.equipment.seq, b.run.laneStore(SURFACE_CARGO_LANE, D)]).toEqual([want.seq, want.marker]);
    // the district built after Continue: the marker decides — nothing seeded, nothing refilled
    const cb = cargoOf(b);
    expect(cb.seed(fakeSurface(DEPOT, 77, CRATES))).toBe(0);
    expect(laneOf(b)).toEqual(want.lane);
    expect(b.train.equipment.seq).toBe(want.seq);
    const units = [...stationEquipmentOf(b.run.laneStore(STATION_EQUIPMENT_LANE, D)), ...b.train.equipment.records()].map(u => u.uid).sort();
    expect(units).toEqual(['eq-1', 'eq-2', 'eq-3', 'eq-4']);
    itemUidsOnce(b);
    // a crate record holding anything but ammunition: the save is refused
    const bad = JSON.parse(JSON.stringify(want.lane)) as StationEquipmentJSON;
    bad.here[1].slots![k] = {uid: 99_999, itemId: SCRAP_METAL, count: 1} as StackJSON;
    hs.run.setLaneStore(STATION_EQUIPMENT_LANE, bad, D);
    const refused = parseSaveText(saveFileText(hs.file('manual', 1)));
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toMatch(/ammo crate slots take only ammo/);
  });
});
