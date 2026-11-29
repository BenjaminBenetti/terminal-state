// Task studio-surface-military-base-20261128-204709-01 (lane GEN, deliverable 1): THE DISTRICT VERSION LANE. A Surface district is
// generated with its own DISTRICT version (gen/surface/surfaceRun.ts districtVersionFor): its SURFACE_DISTRICT_LANE record when it has
// one; a district memory without a record (realized before the record existed) keeps the host-derived version exactly; a district never
// realized gets the current version (3, the Military Base) under a v2+ host. Game.sectionGenInputs passes it as ctx.districtVersion and
// Game.generateSection stamps it on the district's memory at that first generation, once.
import {describe, expect, it} from 'vitest';
import {createHash} from 'node:crypto';
import {Game} from '../src/game';
import {LEVELS} from '../src/levels/registry';
import {createRun, type RunState} from '../src/run/runState';
import {
  SURFACE_DISTRICT_LANE, SURFACE_DISTRICT_VERSION, SURFACE_LANE, SURFACE_VERSION, districtVersionFor, districtVersionOf,
  generatorDistrictVersion, hostKeyOf, surfaceKeyOf, surfacePresent, type SurfaceHost,
} from '../src/gen/surface/surfaceRun';
import type {StationLayout} from '../src/gen/stationTypes';
import type {SectionGenContext, SectionKey} from '../src/levels/types';
import {SAVE_LIMITS} from '../src/save/validate';
import {installCanvasShim} from './helpers/canvas2d';

installCanvasShim(false);

const bytes = (L: StationLayout) => JSON.stringify(L, (_k, v) => (ArrayBuffer.isView(v) ? Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') : v));
const digest = (L: StationLayout) => createHash('sha256').update(bytes(L)).digest('hex').slice(0, 16);
const present = (host: SurfaceHost, n: number): number[] => { const out: number[] = []; for (let s = 1; out.length < n; s++) if (surfacePresent(host, s, 2)) out.push(s); return out; };

type Shell = {generateSection(key: SectionKey, run: RunState): StationLayout; sectionGenInputs(key: SectionKey, run: RunState): {ctx: SectionGenContext}};
/** A Game shell (no constructor: no canvas / renderer) with the fields generateSection reads. */
function shell(): Shell {
  const s = {lifecycleCounts: {generate: 0, prepare: 0, build: 0, leave: 0, travel: 0, warmup: 0, loading: 0}, startWeapon: 'pistol', qaSubwayLayout: null, pregenerated: null};
  Object.setPrototypeOf(s, Game.prototype);
  return s as unknown as Shell;
}
const runOf = (seed: number) => createRun({seeds: {subway: seed, office: seed, mall: seed, market: 4, bunker: 7, terminal: 8, skyways: 5, reactor: 6}, start: {level: 'subway', section: 'main'}, levels: LEVELS});

describe('districtVersionFor: the district version table', () => {
  it('a record wins; a memory without a record = host-derived; no memory = current under a v2+ host, host-derived under v1', () => {
    expect(SURFACE_DISTRICT_VERSION).toBe(3);
    expect(SURFACE_VERSION).toBe(2);
    const rec = (v: unknown, visits = 0) => ({visits, lanes: {[SURFACE_DISTRICT_LANE]: {v}}});
    // a valid record is kept, whatever the host says
    for (const host of [0, 1, 2, undefined]) for (const v of [1, 2, 3]) expect(districtVersionFor(host, rec(v))).toBe(v);
    // a memory without a record (or an invalid one): the host-derived version exactly as before this build
    for (const mem of [{visits: 0, lanes: {}}, {visits: 4, lanes: {}}, rec(0), rec(4), rec(2.5), rec('3'), rec(null)]) {
      expect(districtVersionFor(2, mem)).toBe(2);
      expect(districtVersionFor(1, mem)).toBe(1);
      expect(districtVersionFor(0, mem)).toBe(1);
      expect(districtVersionFor(undefined, mem)).toBe(1);
    }
    // no memory at all: the current district version when the host's access is v2+, else the first release's
    expect(districtVersionFor(2, undefined)).toBe(3);
    expect(districtVersionFor(1, undefined)).toBe(1);
    expect(districtVersionFor(0, undefined)).toBe(1);
    expect(districtVersionFor(undefined, undefined)).toBe(1);
    // the generator's reading: given = clamped, absent = host-derived (every direct call / pinned fixture unchanged)
    expect(generatorDistrictVersion({surfaceVersion: 2})).toBe(2);
    expect(generatorDistrictVersion({})).toBe(1);
    expect(generatorDistrictVersion({surfaceVersion: 2, districtVersion: 3})).toBe(3);
    expect(generatorDistrictVersion({surfaceVersion: 2, districtVersion: 9})).toBe(3);
    expect(generatorDistrictVersion({surfaceVersion: 2, districtVersion: 0})).toBe(1);
    expect(generatorDistrictVersion({surfaceVersion: 2, districtVersion: 2.5})).toBe(districtVersionOf(2));
  });

  it('the lane id and one record per district fit the save rules (LANE_ID, SAVE_LIMITS.lanes)', () => {
    expect(SURFACE_DISTRICT_LANE).toMatch(/^[a-z][a-z0-9._-]{0,47}$/);
    expect(SAVE_LIMITS.lanes).toBeGreaterThanOrEqual(8);
  });
});

describe('Game.sectionGenInputs / generateSection: the district version passed and stamped once', () => {
  const seed = present('subway', 1)[0];
  const hostKey: SectionKey = {level: 'subway', section: 'main'};
  const distKey = surfaceKeyOf(hostKey);

  it('a v2 host, district never realized: ctx v3, stamped {v: 3} at the first generation, once; a Retry that drops it regenerates the same', () => {
    const g = shell(), run = runOf(seed);
    run.setLaneStore(SURFACE_LANE, {v: 2}, hostKey);
    const snapshot = run.scopeMemories(hostKey); // (the Retry snapshot taken at the host's entry: no district memory)
    expect(run.peekMemory(distKey)).toBeUndefined();
    expect(g.sectionGenInputs(distKey, run).ctx).toMatchObject({surfaceVersion: 2, districtVersion: 3});
    const a = g.generateSection(distKey, run);
    expect(a.surface?.v).toBe(3);
    expect(run.laneStore(SURFACE_DISTRICT_LANE, distKey)).toEqual({v: 3});
    const mem = run.peekMemory(distKey)!;
    expect([mem.visits, mem.pickups, Object.keys(mem.lanes)]).toEqual([0, null, [SURFACE_DISTRICT_LANE]]); // (the stamp only: no visit, no loot record)
    // a second generation keeps the record (never re-stamped) and builds the same world
    const b = g.generateSection(distKey, run);
    expect(run.laneStore(SURFACE_DISTRICT_LANE, distKey)).toEqual({v: 3});
    expect(digest(b)).toBe(digest(a));
    // Retry: the snapshot drops the district memory -> no memory -> the current version again, deterministically
    run.restoreScopeMemories(hostKey, snapshot);
    expect(run.peekMemory(distKey)).toBeUndefined();
    expect(g.sectionGenInputs(distKey, run).ctx.districtVersion).toBe(3);
    expect(digest(g.generateSection(distKey, run))).toBe(digest(a));
    expect(run.laneStore(SURFACE_DISTRICT_LANE, distKey)).toEqual({v: 3});
  }, 120_000);

  it('a district realized before the record (memory, no record) stays v2 byte-identical; stamped {v: 2}; a record is never overwritten', () => {
    const g = shell(), run = runOf(seed);
    run.setLaneStore(SURFACE_LANE, {v: 2}, hostKey);
    run.memory(distKey).visits = 2; // (a district visited under the previous build: its loot / kills recorded, no district record)
    const {ctx} = g.sectionGenInputs(distKey, run);
    expect(ctx).toMatchObject({surfaceVersion: 2, districtVersion: 2});
    const legacy = g.generateSection(distKey, run);
    expect(legacy.surface?.v).toBe(2);
    expect(run.laneStore(SURFACE_DISTRICT_LANE, distKey)).toEqual({v: 2});
    // byte-identical to the host-derived generation (the pre-record path: no districtVersion in the inputs)
    const {districtVersion: _d, ...plain} = ctx;
    expect(digest(legacy)).toBe(digest(LEVELS.subway.generate('surface', plain)));
    // the record wins from now on, even once the memory's contents change; a Retry snapshot taken now keeps it
    run.memory(distKey).visits = 0;
    expect(g.sectionGenInputs(distKey, run).ctx.districtVersion).toBe(2);
    const snap = run.scopeMemories(hostKey);
    run.restoreScopeMemories(hostKey, snap);
    expect(run.laneStore(SURFACE_DISTRICT_LANE, distKey)).toEqual({v: 2});
    g.generateSection(distKey, run);
    expect(run.laneStore(SURFACE_DISTRICT_LANE, distKey)).toEqual({v: 2});
  }, 120_000);

  it('a v1 host: the district stays v1 (stamped {v: 1}); the host world gets no district record', () => {
    const g = shell(), run = runOf(seed);
    run.setLaneStore(SURFACE_LANE, {v: 1}, hostKey);
    expect(g.sectionGenInputs(distKey, run).ctx).toMatchObject({surfaceVersion: 1, districtVersion: 1});
    expect(g.sectionGenInputs(hostKey, run).ctx.districtVersion).toBeUndefined(); // (a host world: no district version input)
    const L = g.generateSection(distKey, run);
    expect(L.surface?.v).toBe(1);
    expect(run.laneStore(SURFACE_DISTRICT_LANE, distKey)).toEqual({v: 1});
    expect(run.laneStore(SURFACE_DISTRICT_LANE, hostKeyOf(distKey))).toBeUndefined();
  }, 120_000);
});
