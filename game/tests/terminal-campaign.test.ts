// Task studio-station-city-level-20261128-205735-01 (lane REG): the Grand Terminal in the campaign — NEW networks hold 4 of the 39 ordinary
// stations as Grand Terminals: exactly 10 percentage points of the whole distribution move from the Subway to the terminal, appended
// last (50 / 10 / 10 / 10 / 5 / 5 / 10 -> 19 / 4 / 4 / 4 / 2 / 2 / 4 + the Reactor; start Subway, one Reactor, the Maintenance Route
// still a Subway node). Networks drawn before (PRE_TERMINAL 23 / 4 / 4 / 4 / 2 / 2, PRE_BUNKER, PRE_MARKET, PRE_SKYWAYS) stay valid and
// are never regenerated or retrofitted (a save keeps its own network copy); a save written before the terminal existed (no
// seeds.terminal) still loads with a deterministic default seed; a terminal station records its layout version (lane 'terminal.layout'
// v1) when first built and regenerates identically from its node seed.
import {describe, expect, it} from 'vitest';
import {generateNetwork, generateNetworkInfo, maintenanceRouteNode, ordinaryCounts, validateNetwork} from '../src/campaign/network';
import {NETWORK_SIZE, ORDINARY_WEIGHTS, PRE_BUNKER_WEIGHTS, PRE_MARKET_WEIGHTS, PRE_SKYWAYS_WEIGHTS, PRE_TERMINAL_WEIGHTS, type SubwayNetwork} from '../src/campaign/types';
import {upgradeCampaign} from '../src/campaign/discovery';
import {hashString} from '../src/core/rng';
import {stationKind} from '../src/ui/paperMap';
import {stationFuelPlan} from '../src/fuel/fuel';
import {checksumOf} from '../src/save/checksum';
import {validateSaveFile} from '../src/save/validate';
import {prepareRestore} from '../src/save/serialize';
import {createRun} from '../src/run/runState';
import {LEVELS} from '../src/levels/registry';
import {ROSTER_LANE} from '../src/ai/enemyRoster';
import {TERMINAL_LAYOUT_LANE, TERMINAL_LAYOUT_VERSION, terminalLayoutVersionFor} from '../src/gen/terminal/layoutVersion';
import {installCanvasShim} from './helpers/canvas2d';
import {Harness, SEEDS as FIXTURE_SEEDS, fixtureCampaign, sid} from './helpers/saveFixture';
import type {SectionKey} from '../src/levels/types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- (test mutation of untrusted data)
type Any = any;

const SEEDS = Array.from({length: 24}, (_, i) => (Math.imul(i + 5, 0x9e3779b1) >>> 0));
const count = (n: {nodes: {archetype: string}[]}) => n.nodes.reduce<Record<string, number>>((c, x) => ({...c, [x.archetype]: (c[x.archetype] ?? 0) + 1}), {});
const NOW = {subway: 19, office: 4, mall: 4, skyways: 4, market: 2, bunker: 2, terminal: 4};
const BEFORE = {subway: 23, office: 4, mall: 4, skyways: 4, market: 2, bunker: 2};

describe('the Grand Terminal in the campaign network', () => {
  it('the weights: 10 percentage points moved from the Subway ONLY, appended last (50 / 10 / 10 / 10 / 5 / 5 / 10); largest remainder 19 / 4 / 4 / 4 / 2 / 2 / 4', () => {
    expect(ORDINARY_WEIGHTS).toEqual({subway: 0.5, office: 0.1, mall: 0.1, skyways: 0.1, market: 0.05, bunker: 0.05, terminal: 0.1});
    expect(Object.keys(ORDINARY_WEIGHTS)).toEqual(['subway', 'office', 'mall', 'skyways', 'market', 'bunker', 'terminal']); // appended last
    expect(PRE_TERMINAL_WEIGHTS).toEqual({subway: 0.6, office: 0.1, mall: 0.1, skyways: 0.1, market: 0.05, bunker: 0.05});
    const now = ORDINARY_WEIGHTS as Record<string, number>, pre = PRE_TERMINAL_WEIGHTS as Record<string, number>;
    const sum = (w: Record<string, number>) => Object.values(w).reduce((a, b) => a + b, 0);
    expect(sum(now)).toBeCloseTo(1, 12);
    expect(sum(pre)).toBeCloseTo(1, 12);
    expect(pre.subway - now.subway).toBeCloseTo(0.1, 12); // exactly 10 pp of the full distribution leave the Subway ...
    expect(now.terminal).toBeCloseTo(0.1, 12); // ... and become the terminal's
    for (const k of Object.keys(pre).filter(k => k !== 'subway')) expect(now[k], k).toBe(pre[k]); // every other share unchanged
    expect(ordinaryCounts()).toEqual(NOW);
    expect(ordinaryCounts(PRE_TERMINAL_WEIGHTS)).toEqual(BEFORE);
    expect(Object.values(ordinaryCounts()).reduce((a, b) => a + b, 0)).toBe(NETWORK_SIZE.ordinary);
    expect(BEFORE.subway - NOW.subway).toBe(NOW.terminal); // the whole count share comes from the Subway
  });

  it('new networks: 4 terminal nodes (never the start / the Reactor), their map kind, the common fuel plan; the Maintenance Route stays a Subway node', () => {
    for (const s of SEEDS) {
      const info = generateNetworkInfo(s), net = info.network;
      expect([s, info.fallback]).toEqual([s, false]);
      expect([s, validateNetwork(net)]).toEqual([s, []]);
      expect(count(net)).toEqual({...NOW, reactor: 1});
      expect(net.nodes.length).toBe(NETWORK_SIZE.ordinary + NETWORK_SIZE.reactor);
      expect(net.nodes.find(n => n.id === net.start)!.archetype).toBe('subway');
      expect(maintenanceRouteNode(net)?.archetype).toBe('subway');
      for (const t of net.nodes.filter(n => n.archetype === 'terminal')) {
        expect(stationKind(t, net)).toBe('terminal');
        expect([t.id === net.start, t.id === net.reactor]).toEqual([false, false]);
        expect(stationFuelPlan(net.seed, t.id).units).toBeGreaterThan(0);
        expect(t.name).toMatch(/^[A-Z][A-Za-z]+( [A-Z][A-Za-z]+)?$/);
      }
    }
  });

  it('the Maintenance Route still places: 300 seeds, no fallback layout under the new or the pre-terminal weights, every network valid with its bypass', () => {
    // (lane REG measurement, 300 seeds (i + 1) x 2654435761 ^ 0x5bd1e995: 0 fallbacks both; mean accepted attempt 0.66 new vs 0.59
    // pre-terminal — 11 seeds take another attempt: with 19 Subway nodes the strict bypass finds a relocatable Subway terminus a little
    // less often. MAX_ATTEMPTS is 48.)
    const seeds = Array.from({length: 300}, (_, i) => (Math.imul(i + 1, 2654435761) ^ 0x5bd1e995) >>> 0);
    let fallbacks = 0, oldFallbacks = 0, attempts = 0, oldAttempts = 0;
    for (const s of seeds) {
      const a = generateNetworkInfo(s), b = generateNetworkInfo(s, {weights: PRE_TERMINAL_WEIGHTS});
      if (a.fallback) fallbacks++;
      if (b.fallback) oldFallbacks++;
      attempts += a.attempt; oldAttempts += b.attempt;
      expect(maintenanceRouteNode(a.network)?.archetype, `${s}`).toBe('subway');
      expect(count(a.network).terminal, `${s}`).toBe(4);
    }
    expect([fallbacks, oldFallbacks]).toEqual([0, 0]);
    expect(attempts / seeds.length).toBeLessThan(1.5);
    expect(attempts / seeds.length).toBeLessThan(oldAttempts / seeds.length + 0.5);
  });

  it('appended last: where the board is the same, every earlier special node keeps its station and four Subway nodes became terminals', () => {
    let same = 0;
    for (const s of SEEDS) {
      const a = generateNetworkInfo(s), b = generateNetworkInfo(s, {weights: PRE_TERMINAL_WEIGHTS});
      if (a.attempt !== b.attempt) continue; // (a rejected attempt under one census only: another board — a new network either way)
      same++;
      const now = a.network, old = b.network;
      const arch = (n: SubwayNetwork, id: string) => n.nodes.find(x => x.id === id)?.archetype;
      expect(now.nodes.map(n => n.id)).toEqual(old.nodes.map(n => n.id));
      expect([now.start, now.reactor]).toEqual([old.start, old.reactor]);
      // the same board: only the Maintenance Route (a relocated Subway terminus — a terminus that became a terminal is no longer a
      // candidate, so it may relocate another one) and its service track can differ; every other station and track is where it was
      const mr = new Set([maintenanceRouteNode(now)!.id, maintenanceRouteNode(old)!.id]);
      const fixed = (n: SubwayNetwork) => ({nodes: n.nodes.filter(x => !mr.has(x.id)).map(x => [x.id, x.x, x.y]), edges: n.edges.filter(([p, q]) => !mr.has(p) && !mr.has(q))});
      expect(fixed(now)).toEqual(fixed(old));
      const changed = now.nodes.filter(n => arch(old, n.id) !== n.archetype);
      expect(changed.map(n => [arch(old, n.id), n.archetype])).toEqual(new Array(4).fill(['subway', 'terminal']));
    }
    expect(same).toBeGreaterThan(SEEDS.length * 0.8);
  });

  it('old networks stay valid as they are (never regenerated, never retrofitted): the pre-terminal, pre-Bunker, pre-market and pre-Skyways censuses', () => {
    for (const s of SEEDS.slice(0, 8)) {
      const old = generateNetwork(s, {weights: PRE_TERMINAL_WEIGHTS});
      expect(count(old).terminal).toBeUndefined();
      expect(count(old)).toEqual({...BEFORE, reactor: 1});
      expect([s, validateNetwork(old)]).toEqual([s, []]);
      expect([s, validateNetwork(generateNetwork(s, {weights: PRE_BUNKER_WEIGHTS}))]).toEqual([s, []]);
      expect([s, validateNetwork(generateNetwork(s, {weights: PRE_MARKET_WEIGHTS}))]).toEqual([s, []]);
      expect([s, validateNetwork(generateNetwork(s, {weights: PRE_SKYWAYS_WEIGHTS, maintenanceRoute: false}))]).toEqual([s, []]);
      // the load-time compatibility update leaves a network that already has its Maintenance Route exactly as it is
      const up = upgradeCampaign({v: 1, network: structuredClone(old), current: old.start, known: [old.start], visited: [old.start], cheat: false, won: null, transit: null});
      expect(up.status).toBe('present');
      expect(up.state.network).toEqual(old);
      // the census check still bites: terminals in the wrong numbers are rejected
      const bad = structuredClone(generateNetwork(s));
      bad.nodes.find(n => n.archetype === 'subway' && n.id !== bad.start && n.name !== 'Maintenance Route')!.archetype = 'terminal';
      expect(validateNetwork(bad).some(e => /terminal nodes|subway nodes/.test(e))).toBe(true);
      const mixed = structuredClone(old);
      mixed.nodes.find(n => n.archetype === 'subway' && n.id !== mixed.start && n.name !== 'Maintenance Route')!.archetype = 'terminal';
      expect(validateNetwork(mixed).length).toBeGreaterThan(0); // (22 / 4 / 4 / 4 / 2 / 2 / 1 matches no census)
    }
  });

  it('a save carrying a pre-terminal network loads with exactly that network (no terminal injected, nothing re-rolled)', () => {
    const net = generateNetwork(SEEDS[0], {weights: PRE_TERMINAL_WEIGHTS});
    const h = new Harness(fixtureCampaign({network: net, current: net.start, known: [net.start], visited: [net.start]}));
    h.takeEntry();
    const r = validateSaveFile(h.file('arrival', 1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const loaded = (r.value.run as Any).campaign.network;
    expect(loaded).toEqual(net);
    expect(count(loaded).terminal).toBeUndefined();
    // the restore path (with the game's compatibility update) builds the run on that very network
    const p = prepareRestore(r.value.run as Any, h.makeRun, (c, rem) => upgradeCampaign(c, {remembered: rem}).state);
    expect(p.run.campaign!.network).toEqual(net);
    expect(p.run.campaign!.network.nodes.map(n => [n.id, n.archetype, n.levelSeed])).toEqual(net.nodes.map(n => [n.id, n.archetype, n.levelSeed]));
  });

  it('a save carrying a NEW network (terminal nodes) validates and restores with the same nodes, archetypes and seeds', () => {
    const net = generateNetwork(SEEDS[1]);
    const t = net.nodes.find(n => n.archetype === 'terminal')!;
    const h = new Harness(fixtureCampaign({network: net, current: t.id, known: [net.start, t.id], visited: [net.start, t.id]}));
    h.takeEntry();
    const r = validateSaveFile(h.file('arrival', 1));
    expect(r.ok, r.ok ? '' : JSON.stringify(r)).toBe(true);
    if (!r.ok) return;
    expect((r.value.run as Any).campaign.network).toEqual(net);
    const p = prepareRestore(r.value.run as Any, h.makeRun);
    expect(p.key).toEqual({level: 'terminal', section: 'main', station: t.id});
    expect(p.run.seedFor(p.key)).toBe(t.levelSeed);
  });
});

describe('saves from before the Grand Terminal', () => {
  const h = new Harness(fixtureCampaign({current: sid(1), known: [sid(0), sid(1)], visited: [sid(0), sid(1)]}));
  h.takeEntry();
  const BASE = h.file('arrival', 1) as Any;

  it('a run without seeds.terminal (also without seeds.bunker / seeds.market / seeds.skyways) loads with a deterministic default from its Subway seed; with one it is kept', () => {
    expect(BASE.run.seeds.terminal).toBe(FIXTURE_SEEDS.terminal);
    for (const drop of [['terminal'], ['terminal', 'bunker'], ['terminal', 'bunker', 'market'], ['terminal', 'bunker', 'market', 'skyways']]) {
      const f = structuredClone(BASE);
      for (const k of drop) delete f.run.seeds[k];
      f.checksum = checksumOf(f.run);
      const twin = structuredClone(f); // (the validator back-fills into the parsed object it is given)
      const r = validateSaveFile(f);
      expect(r.ok, drop.join('+')).toBe(true);
      if (!r.ok) continue;
      const want = hashString('terminal-state:terminal-seed', BASE.run.seeds.subway >>> 0);
      expect((r.value.run.seeds as Any).terminal).toBe(want);
      expect(want).not.toBe(BASE.run.seeds.terminal);
      const r2 = validateSaveFile(twin);
      expect(r2.ok && (r2.value.run.seeds as Any).terminal).toBe(want); // deterministic
      // every other seed exactly as saved (or its own older default)
      for (const k of ['subway', 'office', 'mall', 'reactor']) expect((r.value.run.seeds as Any)[k], k).toBe(BASE.run.seeds[k]);
      if (!drop.includes('bunker')) expect((r.value.run.seeds as Any).bunker).toBe(BASE.run.seeds.bunker);
      // the campaign (network, current, visited) and the memories are untouched by the back-fill
      expect((r.value.run as Any).campaign).toEqual(BASE.run.campaign);
      expect((r.value.run as Any).memories).toEqual(BASE.run.memories);
    }
    const kept = validateSaveFile(structuredClone(BASE));
    expect(kept.ok).toBe(true);
    if (kept.ok) expect((kept.value.run.seeds as Any).terminal).toBe(BASE.run.seeds.terminal);
    // a seeds record naming an unknown level is still rejected (the back-fill adds only the archetypes' own seeds)
    const odd = structuredClone(BASE);
    odd.run.seeds.castle = 5;
    odd.checksum = checksumOf(odd.run);
    expect(validateSaveFile(odd).ok).toBe(false);
  });
});

describe('the Grand Terminal layout version lane (terminal.layout)', () => {
  it('v1 from the first release; a recorded version is kept; an entered-but-unrecorded station is v1; a never-entered one builds the current', () => {
    expect(TERMINAL_LAYOUT_LANE).toBe('terminal.layout');
    expect(TERMINAL_LAYOUT_VERSION).toBe(1);
    expect(terminalLayoutVersionFor(undefined)).toBe(TERMINAL_LAYOUT_VERSION);
    expect(terminalLayoutVersionFor({visits: 0, lanes: {}})).toBe(TERMINAL_LAYOUT_VERSION);
    expect(terminalLayoutVersionFor({visits: 3, lanes: {[TERMINAL_LAYOUT_LANE]: {v: 1}}})).toBe(1);
    expect(terminalLayoutVersionFor({visits: 2, lanes: {}})).toBe(1); // (entered without a record: the first build, forever)
    for (const v of [0, 1.5, 99, '1', null]) expect(terminalLayoutVersionFor({visits: 0, lanes: {[TERMINAL_LAYOUT_LANE]: {v}}})).toBe(TERMINAL_LAYOUT_VERSION);
    for (const v of [0, 1.5, 99, '1', null]) expect(terminalLayoutVersionFor({visits: 4, lanes: {[TERMINAL_LAYOUT_LANE]: {v}}})).toBe(1);
  });

  it('Game.generateSection records {v: 1} on a terminal station\'s first build, keeps it, adopts the node name; the station regenerates identically', async () => {
    installCanvasShim(false);
    const {Game} = await import('../src/game');
    const net = generateNetwork(SEEDS[2]);
    const terms = net.nodes.filter(n => n.archetype === 'terminal');
    expect(terms.length).toBe(4);
    const campaign = {v: 1 as const, network: net, current: net.start, known: [net.start], visited: [net.start], cheat: false, won: null, transit: null};
    const run = createRun({seeds: FIXTURE_SEEDS, start: {level: 'subway', section: 'main', station: net.start}, levels: LEVELS, campaign});
    const shell = Object.setPrototypeOf({lifecycleCounts: {generate: 0}, startWeapon: 'rifle', qaSubwayLayout: null, pregenerated: null}, Game.prototype) as InstanceType<typeof Game>;
    const [a, b] = terms;
    const keyA: SectionKey = {level: 'terminal', section: 'main', station: a.id}, keyB: SectionKey = {level: 'terminal', section: 'main', station: b.id};
    run.memory(keyB).visits = 2; // entered under an earlier build without a record: version 1 forever (today the same version)
    const first = shell.generateSection(keyA, run);
    expect(run.laneStore(TERMINAL_LAYOUT_LANE, keyA)).toEqual({v: 1});
    expect(first.terminal?.v).toBe(1);
    expect([first.name, first.terminal!.name]).toEqual([a.name, a.name]); // the paper map's name on the HUD / signs / record
    shell.generateSection(keyB, run);
    expect(run.laneStore(TERMINAL_LAYOUT_LANE, keyB)).toEqual({v: 1});
    // a revisit (and a save / load of the same run) regenerates the identical world from the node's own seed
    run.memory(keyA).visits = 1;
    const again = shell.generateSection(keyA, run);
    expect(run.laneStore(TERMINAL_LAYOUT_LANE, keyA)).toEqual({v: 1});
    const pick = (l: typeof first) => JSON.stringify({areas: l.areas, zombies: l.zombies, pickups: l.pickups, props: l.props, playerSpawn: l.playerSpawn, terminal: l.terminal, signs: l.signs});
    expect(pick(again)).toBe(pick(first));
    // and it is the registry's generator from the node seed (+ the recorded versions), renamed afterwards
    const raw = LEVELS.terminal.generate('main', {levelSeed: a.levelSeed, startWeapon: 'rifle', gear: run.gearFor(keyA), layoutVersion: 1, rosterVersion: (run.laneStore(ROSTER_LANE, keyA) as {v: number}).v});
    expect(JSON.stringify(raw.areas)).toBe(JSON.stringify(first.areas));
    expect(JSON.stringify(raw.zombies)).toBe(JSON.stringify(first.zombies));
    // the generator's own seed is the node's (never another station's): two terminal nodes, two worlds
    expect(run.seedFor(keyA)).toBe(a.levelSeed);
    expect(run.seedFor(keyB)).toBe(b.levelSeed);
    expect(a.levelSeed).not.toBe(b.levelSeed);
  });
});
