// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL's generator (gen/terminal/*) — valid on several seeds (train
// at platform 1, every public area reachable, every drop railed), deterministic, six storeys joined by their runs; the signature
// spaces reachable from the train and back; the terminal's own furnishing (gen/terminal/dress.ts) and its hero kinds (gen/terminal/
// kinds.ts: classified, grounded, inside their footprints).

import {describe, expect, it} from 'vitest';
import {generateTerminalLevel, TERMINAL_GEN_STATS} from '../src/gen/terminal/index';
import {terminalIssues} from '../src/gen/terminal/validate';
import {TERMINAL_CODE_PART_H, TERMINAL_KINDS, TERMINAL_KIND_SPECS, TERMINAL_KIND_SCALE, TERMINAL_KIND_SIZE, type TerminalKind} from '../src/gen/terminal/kinds';
import {BUNKER_SPAWN_PROFILE} from '../src/ai/spawnTables';
import {BASELINE_PROFILE} from '../src/items/lootTables';
import {playerTrainPlacement} from '../src/gen/playerTrain';
import {levelDistance} from '../src/gen/levelGen';
import {PROP_DEFS} from '../src/gen/props';
import {PROP_DAMAGE} from '../src/damage/materials';
import {PROP_PHYSICS_AUDIT} from '../src/damage/physicsAudit';
import {OPENABLE_AUDIT} from '../src/world/openablesSpec';
import {isSkywaysDestKind} from '../src/gen/skyways/destinations/registry';
import type {StationLayout} from '../src/gen/stationTypes';

const SEEDS = [1, 3, 77, 20261128];
const gen = (s: number) => generateTerminalLevel({levelSeed: s}, {spawns: BUNKER_SPAWN_PROFILE, loot: BASELINE_PROFILE});
const cache = new Map<number, StationLayout>();
const layoutOf = (s: number) => { let L = cache.get(s); if (!L) cache.set(s, (L = gen(s))); return L; };

/** Area ids reachable (on any storey) from the player's start. */
function reached(L: StationLayout): Set<number> {
  const g = L.grid, [sx, sy] = g.cellOf(L.playerSpawn.x, L.playerSpawn.z);
  const dist = levelDistance(L.levels, sx, sy, 0, L.levelLinks), out = new Set<number>();
  for (const lv of L.levels) for (let i = 0; i < dist[lv.id].length; i++) if (dist[lv.id][i] >= 0 && lv.grid.area[i] >= 0) out.add(lv.grid.area[i]);
  return out;
}

describe('Grand Terminal generator', () => {
  it('is valid on several seeds: the train at platform 1 under the Clock Plaza well, six storeys, every public area reachable, drops railed', () => {
    for (const s of SEEDS) {
      const L = layoutOf(s);
      expect(terminalIssues(L), `seed ${s}`).toEqual([]);
      expect(L.levels.length).toBe(6);
      expect(L.levels[4].sky, `seed ${s}: the roof storey is open sky`).toBeTruthy();
      const train = playerTrainPlacement(L)!;
      expect(train.platformArea).toBe(L.platform);
      const well = L.terminal!.places.plazaWell;
      expect(L.playerSpawn.x, `seed ${s}: the start is under the plaza well`).toBeGreaterThan(well.x0 - 2);
      expect(L.playerSpawn.x).toBeLessThan(well.x1 + 2);
      // every storey is joined to the one below by at least one run (stairs / escalators)
      for (let lv = 1; lv < 6; lv++) expect(L.levelLinks.some(k => k.upper === lv && k.lower < lv), `seed ${s}: a run up to storey ${lv}`).toBe(true);
    }
  });

  it('is deterministic per seed', () => {
    const a = gen(3), b = gen(3);
    const sig = (L: StationLayout) => JSON.stringify([L.areas.length, L.doors.length, L.props.map(p => [p.kind, p.x, p.z, p.y, p.rot, p.variant]), L.zombies.map(z => [z.x, z.z, z.level]), L.pickups.length, L.levelLinks.map(k => k.id)]);
    expect(sig(a)).toBe(sig(b));
    expect(TERMINAL_GEN_STATS.attempts).toBeGreaterThanOrEqual(1);
  });

  it('reaches every signature space from the train and back (the run graph is two-way)', () => {
    for (const s of SEEDS) {
      const L = layoutOf(s), P = L.terminal!.places, seen = reached(L);
      const want: [string, number][] = [
        ['north concourse', P.concourses.north], ['south concourse', P.concourses.south], ['Hill Court', P.court.floor], ['Food Alley', P.alley.hall],
        ['Coin Lockers', P.lockers], ['Bell Court', P.bellCourt], ['Restaurant Street', P.restaurantStreet], ['Greenhouse', P.roof.greenhouse], ['Roof Farm', P.roof.farm],
        ...P.court.balconies.map(id => ['court balcony', id] as [string, number]), ...P.roof.rill.map(id => ['Rill Terrace', id] as [string, number]),
        ...P.roof.garden.map(id => ['Stone Garden', id] as [string, number]), ...L.terminal!.bridges.flatMap(b => b.areas.map(id => [b.label, id] as [string, number])),
      ];
      for (const [name, id] of want) {
        expect(id, `seed ${s}: ${name} exists`).toBeGreaterThanOrEqual(0);
        expect(seen.has(id), `seed ${s}: ${name} (${id}) reachable`).toBe(true);
      }
      // ... and back: from the farm (the furthest storey) the start's platform is reachable again
      const farm = L.areas[P.roof.farm], g = L.levels[5].grid;
      let cell = -1;
      for (let y = farm.y; y < farm.y + farm.h && cell < 0; y++) for (let x = farm.x; x < farm.x + farm.w; x++) if (g.area[g.idx(x, y)] === farm.id && g.walkable(x, y)) { cell = g.idx(x, y); break; }
      const back = levelDistance(L.levels, cell % g.w, Math.floor(cell / g.w), 5, L.levelLinks);
      const [px, py] = L.grid.cellOf(L.playerSpawn.x, L.playerSpawn.z);
      expect(back[0][L.grid.idx(px, py)], `seed ${s}: the way back to the train from the farm`).toBeGreaterThan(0);
    }
  });

  it('furnishes the signature spaces with the terminal\'s hero props', () => {
    for (const s of SEEDS) {
      const L = layoutOf(s), P = L.terminal!.places, of = (k: string) => L.props.filter(p => p.kind === k);
      const plaza = new Set(L.terminal!.bridges.find(b => b.id === 'plaza')!.areas);
      const clocks = of('tmMeetingClock');
      expect(clocks.length, `seed ${s}: the two Meeting Clocks`).toBe(2);
      expect(clocks.map(c => c.variant).sort()).toEqual([0, 1]);
      for (const c of clocks) { expect(plaza.has(c.area)).toBe(true); expect(c.level).toBe(2); expect(c.y).toBeCloseTo(12, 1); }
      const wc = of('tmWaterClock');
      expect(wc.length, `seed ${s}: the water clock`).toBe(1);
      expect(wc[0].area).toBe(P.court.floor);
      expect(Math.abs(wc[0].x - P.waterClock.x), `seed ${s}: at the record's spot`).toBeLessThan(0.6);
      expect(of('tmBellFrame').map(p => p.area)).toEqual([P.bellCourt]);
      expect(of('tmRoofShrine').length).toBe(1);
      expect(of('tmRoofShrine')[0].level).toBe(4);
      expect(of('tmMessageBoard').length).toBe(1);
      expect(of('tmDepartureBoard').length, `seed ${s}: departure boards`).toBeGreaterThanOrEqual(3);
      const beds = of('tmRaisedBed');
      expect(beds.length, `seed ${s}: the farm's beds`).toBeGreaterThanOrEqual(20);
      for (const b of beds) { expect(b.area).toBe(P.roof.farm); expect(b.y).toBeCloseTo(30, 1); }
      expect(of('tmRillChannel').length).toBeGreaterThanOrEqual(4);
      expect(of('staffLockers').filter(p => p.area === P.lockers).length, `seed ${s}: locker banks`).toBeGreaterThanOrEqual(6);
      // the paper lanterns hang clear over the alley floor and under its ceiling
      const lanterns = of('tmPaperLantern');
      expect(lanterns.filter(p => p.area === P.alley.hall).length, `seed ${s}: alley lanterns`).toBeGreaterThanOrEqual(10);
      for (const p of lanterns) {
        const a = L.areas[p.area], base = L.levels[a.level ?? 0].baseY;
        expect(p.mounted).toBe(true);
        expect(p.y - base).toBeGreaterThanOrEqual(2.3);
        expect(p.y + p.h).toBeLessThanOrEqual(a.ceil - 0.05);
      }
    }
  });

  it('signs the way: run plates at the mouths, the signature spaces named at their doors, hung plates under real ceilings', () => {
    for (const s of SEEDS) {
      const L = layoutOf(s), info = L.signs.filter(q => q.kind === 'info');
      const runs = info.filter(q => /^(UP|DOWN) · /.test(q.text));
      expect(runs.length, `seed ${s}: run plates`).toBeGreaterThanOrEqual(8);
      for (const name of ['HILL COURT', 'FOOD ALLEY', 'COIN LOCKERS', 'BELL COURT']) expect(info.some(q => q.text === name), `seed ${s}: ${name}`).toBe(true);
      for (const q of [...runs, ...info.filter(x => x.hang && x.text === 'HILL COURT')]) {
        const a = L.areas[q.area], g = L.levels[q.level ?? 0].grid, [cx, cy] = g.cellOf(q.x, q.z), floor = g.floorOf(g.idx(cx, cy));
        expect(a.ceil - floor, `seed ${s}: '${q.text}' hangs under a near ceiling`).toBeLessThanOrEqual(7.0);
        expect(q.y, `seed ${s}: '${q.text}' over head height`).toBeGreaterThan(floor + 2.2);
        expect(q.y).toBeLessThan(a.ceil);
      }
    }
  });

  it('keeps the station dresser out of the held spaces and every hero prop off door cells and run landings', () => {
    const ALLOWED = new Set<string>([...TERMINAL_KINDS, 'mallBench', 'planterTree', 'skyDPottedPalm', 'bin', 'cafeBistroTable', 'cafeChair', 'skyDFigTree', 'skyArchBenchPlanter']);
    for (const s of SEEDS) {
      const L = layoutOf(s), plaza = L.terminal!.bridges.flatMap(b => b.areas);
      for (const p of L.props) if (plaza.includes(p.area)) expect(ALLOWED.has(p.kind), `seed ${s}: ${p.kind} on a bridge deck`).toBe(true);
      for (const p of L.props) {
        if (!(TERMINAL_KINDS as readonly string[]).includes(p.kind) || p.mounted) continue;
        const lv = p.level ?? 0;
        for (const k of L.levelLinks) for (const e of [k.lower === lv ? k.bottom : null, k.upper === lv ? k.top : null]) {
          if (!e) continue;
          const inside = Math.abs(e.x - p.x) < p.hx + 0.5 && Math.abs(e.z - p.z) < p.hz + 0.5;
          expect(inside, `seed ${s}: ${p.kind} on run ${k.id}'s landing`).toBe(false);
        }
        for (const d of L.doors) {
          if ((L.areas[d.a].level ?? 0) !== lv && (L.areas[d.b].level ?? 0) !== lv) continue;
          const x0 = d.x * 0.5, z0 = d.y * 0.5, x1 = (d.x + d.w) * 0.5, z1 = (d.y + d.h) * 0.5;
          const overlap = p.x + p.hx > x0 + 0.02 && p.x - p.hx < x1 - 0.02 && p.z + p.hz > z0 + 0.02 && p.z - p.hz < z1 - 0.02;
          expect(overlap, `seed ${s}: ${p.kind} in a doorway`).toBe(false);
        }
      }
    }
  });
});

describe('Grand Terminal hero kinds', () => {
  /** World-space bounds of a kind's parts (box corners turned about X then Y, as world/skywaysDestinations.ts partGeo). */
  function bounds(kind: TerminalKind, variant: number) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const part of TERMINAL_KIND_SPECS[kind].parts!(variant)) {
      // (parts wholly over head height — a turbine's rotor — may overhang the footprint: measured for the height only)
      const high = part.p[1] - Math.hypot(part.s[0], part.s[1], part.s[2]) / 2 > 2.3;
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        let x = sx * part.s[0] / 2, y = sy * part.s[1] / 2, z = sz * part.s[2] / 2;
        if (part.rx) { const c = Math.cos(part.rx), s = Math.sin(part.rx); [y, z] = [y * c - z * s, y * s + z * c]; }
        if (part.ry) { const c = Math.cos(part.ry), s = Math.sin(part.ry); [x, z] = [x * c + z * s, -x * s + z * c]; }
        const v = [x + part.p[0], y + part.p[1], z + part.p[2]];
        for (let k = 0; k < 3; k++) if (!high || k === 1) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); }
      }
      expect([...part.s, ...part.p].every(Number.isFinite), kind).toBe(true);
      expect(part.s.every(v => v > 0), kind).toBe(true);
    }
    return {lo, hi};
  }

  it('are classified in every shared table, drawn by code, and recorded with their scale', () => {
    for (const k of TERMINAL_KINDS) {
      expect(isSkywaysDestKind(k), k).toBe(true);
      expect(PROP_DEFS[k], k).toMatchObject(TERMINAL_KIND_SIZE[k]);
      expect(PROP_DAMAGE[k], k).toBeTruthy();
      expect(PROP_PHYSICS_AUDIT[k]?.why, k).toBeTruthy();
      expect(OPENABLE_AUDIT.filter(r => r.kind === k).length, k).toBe(1);
      expect(TERMINAL_KIND_SPECS[k].parts, k).toBeTruthy();
      expect(TERMINAL_KIND_SPECS[k].phys.dynamic, `${k}: static with a recorded reason`).toBe(false);
      expect(TERMINAL_KIND_SCALE[k].length, k).toBeGreaterThan(20);
    }
  });

  it('are grounded and stay inside their footprints (foliage / crops may rise over the collider)', () => {
    for (const k of TERMINAL_KINDS) for (const v of [0, 1, 2, 3]) {
      const {lo, hi} = bounds(k, v), s = TERMINAL_KIND_SIZE[k];
      expect(lo[1], `${k} v${v}: grounded`).toBeGreaterThan(-0.05);
      expect(lo[1], `${k} v${v}: grounded`).toBeLessThan(0.05);
      expect(Math.max(-lo[0], hi[0]), `${k} v${v}: width`).toBeLessThanOrEqual(s.w / 2 + 0.06);
      expect(Math.max(-lo[2], hi[2]), `${k} v${v}: depth`).toBeLessThanOrEqual(s.d / 2 + 0.06);
      const crops = k === 'tmRaisedBed' || k === 'tmTsukubai' || k === 'tmRillChannel';
      // (where a Meshy model is lower than the code stand-in, the collider follows the model: the stand-in's own height is recorded)
      expect(hi[1], `${k} v${v}: height`).toBeLessThanOrEqual(crops ? 1.6 : Math.max(s.h, TERMINAL_CODE_PART_H[k] ?? 0) + 0.02);
    }
  });
});
