// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): A WHEELED AMMO CRATE THROUGH SAVES AT EVERY STAGE — user: "Preserve
// the crate's UID, contents and pose across the real journey and saves. No magical transfer, duplicated load or refill on revisit."
// The stage's records are made by the LIVE systems (the district cargo + train equipment on the flat room: helpers/surfaceCargoHost.ts;
// the crate seeded by SurfaceCargo.seed from `SurfaceInfo.base.crates`, its rounds taken through nothing but its own slots):
//  - DISTRICT: standing where it was left (the district's equipment lane);
//  - ON THE TRUCK: grabbed, [E] secured on a bed point (the district's cargo lane `secured`: the section's, never the train's);
//  - CROSSING: grabbed and departed (in transit: the TRAIN's record meanwhile, at the car's spawn point — it lies in no world);
//  - ABOARD: wheeled into the car (the train's record, train-local pose) — the real Game journeys cover it end to end
//    (tests/ammo-crate-journey-{subway,office,mall}.test.ts), here its record through the file as the others.
// Each stage: the save file text (= export / import) -> parse -> restoreRun (Continue) gives back EXACTLY the records — the crate's one
// uid, its rounds, its pose / point — in exactly one place (no copy in any other lane or the train's list), the counter unchanged; then
// the district is built from the restored records: the crate stands / rides / waits exactly so, never re-seeded or refilled. A Retry of
// each stage goes back to the station's entry (tests/ammo-crate-seed.test.ts 'Retry'; the Subway journey's Retry in the real Game).
import {describe, expect, it} from 'vitest';
import {installCanvasShim} from './helpers/canvas2d';
import {STATION_EQUIPMENT_LANE, stationEquipmentOf, type EquipmentJSON, type StationEquipmentJSON} from '../src/craft/equipment';
import {AMMO_CRATE_KIND} from '../src/items/militaryBaseIds';
import type {SectionKey} from '../src/levels/types';
import type {SurfaceBaseCrate} from '../src/gen/surface/surfaceTypes';
import {SURFACE_CARGO_LANE, securedOf} from '../src/world/surface/cargoStore';
import {surfaceCrossers} from '../src/world/surface/crossing';
import {CART_LOOK} from '../src/world/fuelCartModel';
import {restoreRun, saveFileText} from '../src/save/serialize';
import {parseSaveText} from '../src/save/validate';
import {frame, press, run, teardown} from './helpers/fuelCartsHost';
import {holdE, lookAtUnit, stand} from './helpers/trainEquipmentHost';
import {DISTRICT, STATION, districtRoom, recordUids, type District} from './helpers/surfaceCargoHost';
import {Harness, fixtureCampaign, sid} from './helpers/saveFixture';

installCanvasShim(false);

/** One armory crate west of the fake truck's bed, its handle toward the west (as the cargo mount tests' radar stands). */
const CRATE: SurfaceBaseCrate = {pose: {x: 2.9, z: 3.2, yaw: Math.PI / 2, level: 0, y: 0}, table: 'base-armory-crate'};
type Stage = 'district' | 'truck' | 'crossing' | 'aboard';
const rounds = (slots: EquipmentJSON['slots']) => JSON.stringify((slots ?? []).map(s => s && [s.uid, s.itemId, s.count]));

/** The district with the one seeded crate (eq-1); the player behind its handle. */
function world(o: {here?: EquipmentJSON[]; cargo?: unknown} = {}): District {
  return districtRoom({crates: [CRATE], seed: 77, ...o});
}
function grab(w: District): void {
  const u = w.eq.unit('eq-1')!, b = u.body;
  stand(w.h, b.x - Math.sin(b.yaw) * 1.2, b.z - Math.cos(b.yaw) * 1.2, b.yaw + Math.PI, 0);
  frame(w.h);
  lookAtUnit(w.h, u, 0, CART_LOOK.handle.y, CART_LOOK.handle.z);
  frame(w.h);
  holdE(w.h);
  expect(w.eq.grab?.unit, 'grabbed').toBe(u);
  run(w.h, 0.3);
}

/** Every record of the run as a save writes it (the live world flushed first). */
function records(w: District) {
  w.eq.flush();
  const H = w.h;
  return {
    district: stationEquipmentOf(H.run.laneStore(STATION_EQUIPMENT_LANE, DISTRICT)),
    station: stationEquipmentOf(H.run.laneStore(STATION_EQUIPMENT_LANE, STATION)),
    cargo: H.run.laneStore(SURFACE_CARGO_LANE, DISTRICT) ?? null,
    train: H.playerTrain.equipment.records(),
    seq: H.playerTrain.equipment.seq,
  };
}
type Records = ReturnType<typeof records>;

/** Every place a record names the crate (the train's list, both equipment lanes, the secured list). */
function places(r: Records): string[] {
  const out: string[] = [];
  for (const x of r.train) if (x.uid === 'eq-1') out.push('train');
  for (const x of r.district) if (x.uid === 'eq-1') out.push('district');
  for (const x of r.station) if (x.uid === 'eq-1') out.push('station');
  for (const m of securedOf(r.cargo)) if (m.unit.uid === 'eq-1') out.push(`secured:${m.point}`);
  return out;
}
const crateRec = (r: Records): EquipmentJSON => [...r.train, ...r.district, ...r.station, ...securedOf(r.cargo).map(m => m.unit)].find(x => x.uid === 'eq-1')!;

/** The flat room's sections under one campaign station (the save file names stations). */
const D: SectionKey = {...DISTRICT, station: sid(1)}, ST: SectionKey = {...STATION, station: sid(1)};

/** The records through a save file's text (export / import) and Continue (restoreRun into a fresh harness). */
function throughFile(r: Records): Records {
  const hs = new Harness(fixtureCampaign({current: sid(1), known: [sid(0), sid(1), sid(2)], visited: [sid(0), sid(1), sid(2)]}));
  hs.run.current = {...ST};
  hs.run.memory().visits = 1;
  hs.run.memory(D).visits = 1;
  if (r.district.length) hs.run.setLaneStore(STATION_EQUIPMENT_LANE, {v: 1, here: r.district} satisfies StationEquipmentJSON, D);
  if (r.station.length) hs.run.setLaneStore(STATION_EQUIPMENT_LANE, {v: 1, here: r.station} satisfies StationEquipmentJSON, ST);
  if (r.cargo) hs.run.setLaneStore(SURFACE_CARGO_LANE, r.cargo, D);
  hs.train.equipment.load({v: 1, seq: r.seq, aboard: r.train});
  const text = saveFileText(hs.file('manual', 1));
  const parsed = parseSaveText(text);
  expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
  if (!parsed.ok) throw new Error(parsed.error);
  const b = new Harness(null);
  expect(restoreRun(parsed.value.run, b.target()).failed).toEqual([]);
  const back = JSON.parse(JSON.stringify({
    district: stationEquipmentOf(b.run.laneStore(STATION_EQUIPMENT_LANE, D)),
    station: stationEquipmentOf(b.run.laneStore(STATION_EQUIPMENT_LANE, ST)),
    cargo: b.run.laneStore(SURFACE_CARGO_LANE, D) ?? null,
    train: b.train.equipment.records(),
    seq: b.train.equipment.seq,
  })) as Records;
  return back;
}

/** A stage's records made by the live systems. */
function stage(s: Stage): {w: District; r: Records} {
  const w = world();
  expect(w.cargo.counts).toMatchObject({seeded: 1, seededCrates: 1});
  if (s === 'truck' || s === 'crossing' || s === 'aboard') grab(w);
  if (s === 'truck') {
    frame(w.h);
    press(w.h, 'KeyE');
    const u = w.eq.unit('eq-1')!;
    expect([u.mode, u.mount], 'secured on a bed point').toEqual(['mount', expect.stringMatching(/^bed-/)]);
  }
  if (s === 'crossing') {
    surfaceCrossers(w.h).find(c => c.name === 'cargo')!.depart(DISTRICT, STATION);
    expect(w.eq.inTransit?.uid, 'in transit').toBe('eq-1');
  }
  if (s === 'aboard') {
    // (the car is the journeys' — here the record as the train keeps it once wheeled in: the same uid / slots at a train-local pose)
    const u = w.eq.unit('eq-1')!;
    w.eq.letGo('test');
    w.eq.flush();
    const lane = stationEquipmentOf(w.h.run.laneStore(STATION_EQUIPMENT_LANE, DISTRICT));
    const mine = lane.find(x => x.uid === u.uid)!;
    const {level: _level, ...rest} = mine;
    teardownAndRestoreTrain(w, lane.filter(x => x.uid !== u.uid), [{...rest, x: 1.1, y: 0.2, z: 0.3, yaw: 0.25}]);
  }
  return {w, r: records(w)};
}

/** (aboard) the district's lane without the crate, the train's list with it: as a wheel-in leaves them (the journeys do it for real). */
function teardownAndRestoreTrain(w: District, lane: EquipmentJSON[], aboard: EquipmentJSON[]): void {
  teardown(w.h);
  w.h.run.setLaneStore(STATION_EQUIPMENT_LANE, {v: 1, here: lane} satisfies StationEquipmentJSON, DISTRICT);
  w.h.playerTrain.equipment.load({v: 1, seq: w.h.playerTrain.equipment.seq, aboard});
  w.enter(DISTRICT, true);
  frame(w.h);
}

describe('a wheeled ammo crate through save -> Continue (the file text: export / import) at every stage', () => {
  for (const s of ['district', 'truck', 'crossing', 'aboard'] as Stage[]) {
    it(`${s}: exactly its records back — one uid, one place, its rounds and pose; the district rebuilt from them never re-seeds or refills`, () => {
      const {w, r} = stage(s);
      const where = places(r);
      expect(where.length, `${s}: one place (${where})`).toBe(1);
      expect(where[0]).toMatch(s === 'district' ? /^district$/ : s === 'truck' ? /^secured:bed-/ : /^train$/);
      const before = crateRec(r);
      expect(JSON.parse(rounds(before.slots)).filter(Boolean).length, 'it holds rounds').toBeGreaterThan(0);
      const recordsBefore = recordUids(w);
      const back = throughFile(r);
      // exactly the records: lanes, the secured list, the train's list (pose / point / slots), the counter
      expect(back).toEqual(JSON.parse(JSON.stringify(r)));
      expect(places(back)).toEqual(where);
      expect(rounds(crateRec(back).slots)).toBe(rounds(before.slots));
      // the district built again from the continued records (a fresh world: Continue then walk back in)
      const w2 = world({here: back.district, cargo: back.cargo ?? undefined});
      w2.h.playerTrain.equipment.load({v: 1, seq: back.seq, aboard: back.train});
      frame(w2.h);
      expect(w2.cargo.counts.seededCrates, 'never seeded again (the marker came back)').toBe(0);
      expect(w2.h.playerTrain.equipment.seq, 'no uid spent').toBe(back.seq);
      const r2 = records(w2);
      expect(places(r2)).toEqual(where);
      expect(rounds(crateRec(r2).slots), 'never refilled, never emptied').toBe(rounds(before.slots));
      expect(recordUids(w2)).toEqual(recordsBefore);
      const all = w2.eq.all().filter(u => u.uid === 'eq-1');
      if (s === 'district') {
        expect(all.map(u => [u.mode, u.owner])).toEqual([['world', 'station']]);
        expect([all[0].x, all[0].z, all[0].yaw]).toEqual([before.x, before.z, before.yaw]);
      } else if (s === 'truck') {
        const u = w2.eq.unit('eq-1')!, p = w2.truck.point(u.mount!);
        expect([u.mode, u.mount]).toEqual(['mount', where[0].slice('secured:'.length)]);
        expect([u.body.x, u.body.y, u.body.z, u.body.yaw]).toEqual([p.x, p.y, p.z, p.yaw]);
      } else {
        // the train's (no parked car in the flat room: it waits for one, exactly its record)
        expect(all.map(u => u.owner)).toEqual(['train']);
        expect(w2.eq.aboard().find(x => x.uid === 'eq-1')).toEqual(crateRec(back));
      }
      expect(w2.eq.all().filter(u => u.kind === AMMO_CRATE_KIND).length, 'one crate in the whole run').toBe(1);
    });
  }
});
