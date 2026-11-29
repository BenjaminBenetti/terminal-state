// Task studio-station-city-level-20261128-205735-01 (lane FEAT): the Grand Terminal's discovery spots (world/terminal/terminalPlaces.ts),
// the seeded fiction (terminalContent.ts), the persisted record (terminalFeatState.ts) and the locker cache's curated reward
// (items/lootTables.ts TERMINAL_LOCKER_CACHE through the real ContainerManager: it packs whole into one locker compartment).
import {beforeAll, describe, expect, it} from 'vitest';
import {generateTerminalLevel} from '../src/gen/terminal/index';
import {BUNKER_SPAWN_PROFILE} from '../src/ai/spawnTables';
import {BASELINE_PROFILE, REWARD_TABLES, TERMINAL_LOCKER_CACHE, TERMINAL_LOCKER_CACHE_KEY, rewardTable} from '../src/items/lootTables';
import {FLOOR, SOLID} from '../src/gen/grid';
import {levelDistance} from '../src/gen/levelGen';
import type {StationLayout} from '../src/gen/stationTypes';
import {bellOf, cacheLocker, coinLockers, crestDoorOf, logSpot, tagSpot, valveSpot} from '../src/world/terminal/terminalPlaces';
import {cacheCode, claimTicket, clerkLog, departureFace, luggageTag, MESSAGE_HINTS, messageNotes, TERMINAL_LINES, YOUR_TRAIN_ROW} from '../src/world/terminal/terminalContent';
import {crestDoorOpen, cacheUnlocked, defaultTerminalFeat, loadTerminalFeat, TERMINAL_FEAT_V} from '../src/world/terminal/terminalFeatState';
import {cacheLots, TERMINAL_FEAT} from '../src/world/terminal/terminalFeatures';
import {WorldMaterials} from '../src/world/materials';
import {ContainerManager} from '../src/world/containers';
import {Inventory} from '../src/items/inventory';
import {fakeEnvTextures} from './helpers/openablesFixture';
import {installCanvasShim, ShimContext} from './helpers/canvas2d';

const SEEDS = [1, 2, 77];
const layouts = new Map<number, StationLayout>();
beforeAll(() => {
  installCanvasShim(false);
  (ShimContext.prototype as unknown as {clip?: () => void}).clip ??= () => {}; // (the loot display's label atlas clips)
  for (const s of SEEDS) layouts.set(s, generateTerminalLevel({levelSeed: s} as never, {spawns: BUNKER_SPAWN_PROFILE, loot: BASELINE_PROFILE}));
});
const L = (s: number) => layouts.get(s)!;
const gridOf = (l: StationLayout, lv: number) => l.levels?.[lv]?.grid ?? l.grid;

describe('terminal discoveries: the record', () => {
  it('an unknown / absent / malformed record is the default (dry clock, crest door SHUT, log unread); fields are strict booleans', () => {
    const d = defaultTerminalFeat();
    for (const raw of [undefined, null, 7, 'x', [], {}, {v: 2, valve: true}, {v: TERMINAL_FEAT_V + 1, door: true}]) expect(loadTerminalFeat(raw), JSON.stringify(raw)).toEqual(d);
    expect(crestDoorOpen(d)).toBe(false);
    expect(cacheUnlocked(d)).toBe(false);
    expect(loadTerminalFeat({v: TERMINAL_FEAT_V, valve: 'yes', door: 1, log: true, tag: true})).toEqual({v: TERMINAL_FEAT_V, valve: false, door: false, log: true, tag: true});
    // the valve always opens the door (an inconsistent record cannot keep a turned clock's door shut)
    expect(loadTerminalFeat({v: TERMINAL_FEAT_V, valve: true, door: false})).toMatchObject({valve: true, door: true});
    const s = {v: TERMINAL_FEAT_V, valve: false, door: true, log: true, tag: false};
    expect(loadTerminalFeat(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

describe('terminal discoveries: the spots on generated layouts', () => {
  it('the crest door: three doorway cells between the Hill Court and the gardeners\' stair, two leaves hinged at the court face', () => {
    for (const s of SEEDS) {
      const l = L(s), P = l.terminal!.places, c = crestDoorOf(l)!;
      expect(c, `seed ${s}`).toBeTruthy();
      expect([c.door.a, c.door.b].sort()).toEqual([P.court.floor, P.gardeners.landings[0]].sort());
      expect(c.cells.length).toBeGreaterThanOrEqual(2);
      const g = gridOf(l, c.level);
      for (const i of c.cells) expect(g.cells[i], `seed ${s}: the doorway is open as generated`).not.toBe(SOLID);
      // the court lies on the courtN side
      const cx = (c.x0 + c.x1) / 2 + c.courtN[0] * 0.8, cz = (c.z0 + c.z1) / 2 + c.courtN[1] * 0.8;
      expect(g.areaAt(cx, cz), `seed ${s}: court side`).toBe(P.court.floor);
      expect(c.leaves.length).toBe(2);
      for (const lf of c.leaves) expect(c.along === 'z' ? lf.hx : lf.hz).toBeCloseTo(c.courtFace, 6);
      expect(c.leafH).toBeGreaterThan(1.9);
      expect(c.leafH).toBeLessThan(c.height);
    }
  });

  it('the roof stays reachable with the crest door shut (the door is a shortcut, never the only way)', () => {
    for (const s of SEEDS) {
      const l = L(s), P = l.terminal!.places, c = crestDoorOf(l)!, g = gridOf(l, c.level);
      const saved = c.cells.map(i => g.cells[i]);
      for (const i of c.cells) g.cells[i] = SOLID;
      try {
        const [sx, sy] = l.grid.cellOf(l.playerSpawn.x, l.playerSpawn.z);
        const dist = levelDistance(l.levels, sx, sy, 0, l.levelLinks), seen = new Set<number>();
        for (const lv of l.levels) for (let i = 0; i < dist[lv.id].length; i++) if (dist[lv.id][i] >= 0 && lv.grid.area[i] >= 0) seen.add(lv.grid.area[i]);
        for (const [name, id] of [['Hill Court', P.court.floor], ['Roof Farm', P.roof.farm], ['Greenhouse', P.roof.greenhouse], ...P.roof.garden.map(a => ['Stone Garden', a]), ...P.roof.rill.map(a => ['Rill', a])] as [string, number][]) {
          expect(seen.has(id), `seed ${s}: ${name} reachable with the crest door shut`).toBe(true);
        }
      } finally { c.cells.forEach((i, k) => { g.cells[i] = saved[k]; }); }
    }
  });

  it('the valve: on the pump cupboard\'s wall beside its door (solid wall behind, the cupboard\'s floor in front), 1.15 m up', () => {
    for (const s of SEEDS) {
      const l = L(s), P = l.terminal!.places, v = valveSpot(l)!;
      expect(v, `seed ${s}`).toBeTruthy();
      const lv = l.areas[P.pump].level ?? 0, g = gridOf(l, lv);
      expect(g.areaAt(v.x + v.nx * 0.3, v.z + v.nz * 0.3)).toBe(P.pump);
      const [wx, wz] = g.cellOf(v.x - v.nx * 0.3, v.z - v.nz * 0.3);
      expect(g.cells[g.idx(wx, wz)]).toBe(SOLID);
      const [rx, rz] = g.cellOf(v.x + v.nx * 0.3, v.z + v.nz * 0.3);
      expect(v.y - g.floorOf(g.idx(rx, rz))).toBeCloseTo(1.15, 3);
    }
  });

  it('the bell lever, the clerk\'s log (Lost & Found wall) and the luggage tag (a walkable floor spot at a departure board) exist', () => {
    for (const s of SEEDS) {
      const l = L(s), P = l.terminal!.places;
      const b = bellOf(l)!;
      expect(b, `seed ${s}`).toBeTruthy();
      expect(b.prop.area).toBe(P.bellCourt);
      const log = logSpot(l)!, lg = gridOf(l, l.areas[P.lostFound].level ?? 0);
      expect(lg.areaAt(log.x + log.nx * 0.3, log.z + log.nz * 0.3), `seed ${s}: the log hangs inside the Lost & Found`).toBe(P.lostFound);
      const t = tagSpot(l)!, tg = gridOf(l, t.level), [cx, cz] = tg.cellOf(t.x, t.z);
      expect(tg.cells[tg.idx(cx, cz)]).toBe(FLOOR);
      expect(tg.walkable(cx, cz)).toBe(true);
      expect(t.y - tg.floorOf(tg.idx(cx, cz))).toBeCloseTo(0.004, 4); // (on the floor: not floating, not sunk)
    }
  });

  it('the Coin Lockers: every bank door numbered (consecutive, unique), exactly ONE cache door, seeded and stable', () => {
    for (const s of SEEDS) {
      const l = L(s), doors = coinLockers(l);
      expect(doors.length, `seed ${s}`).toBeGreaterThanOrEqual(6);
      expect(doors.filter(d => d.cache).length).toBe(1);
      const nums = doors.map(d => d.number);
      expect(new Set(nums).size).toBe(nums.length);
      for (let k = 1; k < nums.length; k++) expect(nums[k]).toBe(nums[0] + k);
      for (const d of doors) { expect(d.prop.kind).toBe('staffLockers'); expect([0, 1, 2]).toContain(d.part); }
      expect(cacheLocker(l)).toEqual(coinLockers(l).find(d => d.cache));
    }
    expect(coinLockers(L(1)).find(d => d.cache)!.number === coinLockers(L(2)).find(d => d.cache)!.number && cacheCode(1) === cacheCode(2)).toBe(false);
  });
});

describe('terminal discoveries: the seeded fiction', () => {
  it('departure boards: the Harbour / Hill lines, SUSPENDED / CANCELLED rows, stopped boards; board 0 shows YOUR TRAIN live', () => {
    expect(Object.keys(TERMINAL_LINES).sort()).toEqual(['HB', 'HL']);
    for (const s of [1, 2, 3, 4, 5]) {
      const f0 = departureFace(s, 0, 0);
      expect(f0.mode).toBe('live');
      expect(f0.rows).toContainEqual(YOUR_TRAIN_ROW);
      const all = Array.from({length: 6}, (_, b) => [departureFace(s, b, 0), departureFace(s, b, 1)]).flat();
      expect(all.some(f => f.mode === 'frozen' || f.mode === 'garbled' || f.mode === 'dark'), `seed ${s}: some boards stopped`).toBe(true);
      expect(departureFace(s, 1, 0).mode, `seed ${s}: board 1 is always stopped`).not.toBe('live');
      for (const f of all) expect(f.clock).toBe('05:47');
      const statuses = all.flatMap(f => f.rows.map(r => r.status));
      expect(statuses.some(x => x === 'SUSPENDED' || x === 'CANCELLED')).toBe(true);
      expect(departureFace(s, 3, 1)).toEqual(departureFace(s, 3, 1));
    }
  });

  it('the message board: both hints (the valve, the clerk\'s log) and three seeded extras; the log names the cache locker and its code, the tag the locker only', () => {
    for (const s of [1, 2, 3]) {
      const n = messageNotes(s);
      expect(n.length).toBe(5);
      for (const h of MESSAGE_HINTS) expect(n).toContain(h);
      const log = clerkLog(s, 305), tag = luggageTag(s, 305);
      expect(log.body).toContain('305');
      expect(log.body).toContain(cacheCode(s));
      expect(log.body).toContain(claimTicket(s));
      expect(tag.body).toContain('305');
      expect(tag.body).not.toContain(cacheCode(s));
      expect(cacheCode(s)).toMatch(/^[1-9]{3}$/);
    }
  });
});

describe('terminal discoveries: the locker cache reward', () => {
  it('is a curated reward of the loot foundation (REWARD_TABLES, the base profile), on staff lockers, every pick guaranteed', () => {
    expect(REWARD_TABLES[TERMINAL_LOCKER_CACHE_KEY]).toBe(TERMINAL_LOCKER_CACHE);
    expect(rewardTable(BASELINE_PROFILE, TERMINAL_LOCKER_CACHE_KEY)).toBe(TERMINAL_LOCKER_CACHE);
    expect(TERMINAL_LOCKER_CACHE.holder).toBe('staffLockers');
    for (const p of TERMINAL_LOCKER_CACHE.picks) { expect(p.empty).toBe(0); expect(p.lots[0]).toBeGreaterThanOrEqual(1); }
  });

  it('packs whole into the cache door\'s compartment (real ContainerManager holder surfaces), seeded once: same lots per seed, ids 800+', () => {
    const mats = new WorldMaterials(fakeEnvTextures(), 7, {w: 1.2, h: 0.19, d: 0.17});
    for (const s of SEEDS) {
      const l = L(s), door = cacheLocker(l)!;
      const sub = {...l, props: l.props.filter(p => p.kind === 'staffLockers' && p.area === l.terminal!.places.lockers)} as StationLayout;
      const cm = new ContainerManager({}, mats, () => new Inventory());
      cm.build(sub, {}, BASELINE_PROFILE);
      const h = cm.holderFor(door.prop)!;
      expect(h, `seed ${s}`).toBeTruthy();
      expect(h.open, 'an openable bank').toBeTruthy();
      const a = cacheLots(l.seed, h, door.part), b = cacheLots(l.seed, h, door.part);
      expect(a.length, `seed ${s}: every pick placed`).toBe(TERMINAL_LOCKER_CACHE.picks.reduce((t, p) => t + p.lots[0], 0));
      expect(a).toEqual(b);
      for (const lot of a) {
        expect(lot.part).toBe(door.part);
        expect(h.surfaces[lot.surface].part).toBe(door.part);
        expect(lot.id - h.index * 1000).toBeGreaterThanOrEqual(TERMINAL_FEAT.cacheLotBase);
        expect(lot.id - h.index * 1000).toBeLessThan(TERMINAL_FEAT.cacheLotBase + 100);
        expect(TERMINAL_LOCKER_CACHE.picks.some(p => p.items.some(r => r[0] === lot.itemId))).toBe(true);
      }
      cm.dispose?.();
    }
  });
});
