// Task studio-station-city-level-20261128-205735-01 (lane FEAT): the Grand Terminal's discoveries at runtime (world/terminal/
// terminalFeatures.ts) on a fake host over a generated layout, the real ContainerManager for the Coin Lockers and the real prop drawer
// for the water clock / bell views: the crest door's seal and its exact restore, the valve -> water clock -> crest -> door sequence,
// the stair-side bolt, the bell's world noise and cooldown, the cache lock until the clerk's log is read, the record's round trip
// (an unknown record = shut), inert on other levels.
import * as THREE from 'three';
import {beforeAll, describe, expect, it} from 'vitest';
import {generateTerminalLevel} from '../src/gen/terminal/index';
import {BUNKER_SPAWN_PROFILE} from '../src/ai/spawnTables';
import {BASELINE_PROFILE, TERMINAL_LOCKER_CACHE} from '../src/items/lootTables';
import {CELL, SOLID} from '../src/gen/grid';
import type {StationLayout} from '../src/gen/stationTypes';
import type {SectionKey} from '../src/levels/types';
import type {WorldNoise} from '../src/ai/worldNoise';
import {WorldMaterials} from '../src/world/materials';
import {ContainerManager} from '../src/world/containers';
import {Inventory} from '../src/items/inventory';
import {buildSkywaysDestProp} from '../src/world/skywaysDestinations';
import {cacheLocker} from '../src/world/terminal/terminalPlaces';
import {cacheCode} from '../src/world/terminal/terminalContent';
import {TERMINAL_FEAT_LANE, TERMINAL_FEAT_V} from '../src/world/terminal/terminalFeatState';
import {CLOCK_SEQ, clockAt, installTerminalFeatures, TERMINAL_FEAT, type FeatContainerTarget, type TerminalFeatHost, type TerminalFeatures} from '../src/world/terminal/terminalFeatures';
import {fakeEnvTextures, rowLayout} from './helpers/openablesFixture';
import {installCanvasShim, ShimContext} from './helpers/canvas2d';

const SEED = 2;
let layout: StationLayout;
let mats: WorldMaterials;
beforeAll(() => {
  installCanvasShim(false);
  (ShimContext.prototype as unknown as {clip?: () => void}).clip ??= () => {};
  layout = generateTerminalLevel({levelSeed: SEED} as never, {spawns: BUNKER_SPAWN_PROFILE, loot: BASELINE_PROFILE});
  mats = new WorldMaterials(fakeEnvTextures(), 7, {w: 1.2, h: 0.19, d: 0.17});
});

const KEY = {level: 'bunker', section: 'main', station: 'st-terminal'} as unknown as SectionKey;

interface Rig { rt: TerminalFeatures; host: TerminalFeatHost; store: Map<string, unknown>; noises: WorldNoise[]; toasts: string[]; cues: string[]; cm: ContainerManager; target: {t: FeatContainerTarget | null} }

function rig(L: StationLayout, store = new Map<string, unknown>()): Rig {
  const noises: WorldNoise[] = [], toasts: string[] = [], cues: string[] = [];
  const cm = new ContainerManager({}, mats, () => new Inventory());
  const sub = L.terminal ? {...L, props: L.props.filter(p => p.kind === 'staffLockers' && p.area === L.terminal!.places.lockers)} as StationLayout : L;
  cm.build(sub, {}, BASELINE_PROFILE);
  const target = {t: null as FeatContainerTarget | null};
  const host: TerminalFeatHost = {
    scene: new THREE.Scene(), player: {x: 0, y: 0, z: 0, yaw: 0}, layout: L,
    run: {laneStore: <T>(lane: string) => store.get(lane) as T | undefined, setLaneStore: (lane: string, v: unknown) => { store.set(lane, JSON.parse(JSON.stringify(v))); }},
    state: 'playing', hud: {toast: (t: string) => { toasts.push(t); }},
    sfx: {voice: (o: object) => o, play: (_v: unknown, cue: string) => { cues.push(cue); return true; }, denied: () => { cues.push('denied'); }},
    mats, containers: cm as never, zombies: [], levels: null, worldNoiseListeners: [n => { noises.push(n); }],
    interactHandlers: [], frameHooks: [], promptProviders: [], sectionHooks: [], stateListeners: [], warmRegistry: {addPool: () => {}},
  };
  const rt = installTerminalFeatures(host, {containerTarget: () => target.t});
  return {rt, host, store, noises, toasts, cues, cm, target};
}

/** The world build's props pass for the driven views + the section hooks as Game.buildSection runs them. */
function enter(r: Rig, L: StationLayout): void {
  for (const kind of ['tmWaterClock', 'tmBellFrame'] as const) buildSkywaysDestProp(new THREE.Group(), kind, L.props.filter(p => p.kind === kind), mats, () => 0, {}, L);
  for (const h of r.host.sectionHooks) h.holders?.(L, KEY);
  for (const h of r.host.sectionHooks) h.build?.(L);
}
const leave = (r: Rig) => { for (const h of r.host.sectionHooks) h.teardown?.(); };
const run = (r: Rig, s: number, dt = 1 / 30) => { for (let t = 0; t < s; t += dt) for (const f of r.host.frameHooks) f(dt); };
const press = (r: Rig) => r.host.interactHandlers.some(h => h());
const prompt = (r: Rig) => r.host.promptProviders!.map(f => f()).find(Boolean) ?? null;

/** Stands the player `d` m from point (x, z) toward (ox, oz) (a direction), looking at it, on floor `y`. */
function stand(r: Rig, x: number, y: number, z: number, ox: number, oz: number, d: number): void {
  const l = Math.hypot(ox, oz) || 1, P = r.host.player;
  P.x = x + (ox / l) * d; P.z = z + (oz / l) * d; P.y = y;
  P.yaw = Math.atan2(-(x - P.x), -(z - P.z)); // (forward = (-sin yaw, -cos yaw))
  run(r, 0.05);
}
const spot = (r: Rig, kind: string) => (r.rt.qa().spots as {kind: string; x: number; y: number; z: number; level: number}[]).find(s => s.kind === kind)!;
const crestGrid = (r: Rig) => { const c = r.rt.crest!; return layout.levels?.[c.level]?.grid ?? layout.grid; };

describe('terminal runtime: the crest door', () => {
  it('is sealed (doorway cells SOLID) from the holders hook on, restored exactly at teardown; a record with the door open never seals', () => {
    const r = rig(layout);
    const before = (() => { for (const h of r.host.sectionHooks) h.holders?.(layout, KEY); const c = r.rt.crest!, g = crestGrid(r); return c.cells.map(i => g.cells[i]); })();
    // (holders ran once above: sealed now)
    const c = r.rt.crest!, g = crestGrid(r);
    expect(r.rt.sealed).toBe(true);
    for (const i of c.cells) expect(g.cells[i]).toBe(SOLID);
    leave(r);
    expect(before.every(v => v === SOLID)).toBe(true);
    for (const i of c.cells) expect(g.cells[i]).not.toBe(SOLID);
    const r2 = rig(layout, new Map([[TERMINAL_FEAT_LANE, {v: TERMINAL_FEAT_V, valve: false, door: true, log: false, tag: false}]]));
    enter(r2, layout);
    expect(r2.rt.sealed).toBe(false);
    expect(r2.rt.doorK).toBe(1);
    leave(r2);
  });

  it('court side: shut, no handle (E refuses); stair side: E draws the bolt, the leaves swing open, the doorway reopens, recorded', () => {
    const r = rig(layout);
    enter(r, layout);
    const c = r.rt.crest!, cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2;
    stand(r, cx, c.floor, cz, c.courtN[0], c.courtN[1], CELL / 2 + 1.0);
    expect(r.rt.target?.kind).toBe('door');
    expect(prompt(r)).toMatch(/no handle/);
    expect(press(r)).toBe(true);
    expect(r.rt.sealed).toBe(true);
    stand(r, cx, c.floor, cz, -c.courtN[0], -c.courtN[1], CELL / 2 + 1.0);
    expect(r.rt.target?.kind).toBe('door');
    expect(prompt(r)).toMatch(/^<b>\[E\]<\/b> Draw the bolt/);
    expect(press(r)).toBe(true);
    expect(r.store.get(TERMINAL_FEAT_LANE)).toMatchObject({door: true, valve: false});
    run(r, TERMINAL_FEAT.door.open + 0.2);
    expect(r.rt.doorK).toBe(1);
    expect(r.rt.sealed).toBe(false);
    for (const i of c.cells) expect(crestGrid(r).cells[i]).not.toBe(SOLID);
    leave(r);
  });
});

describe('terminal runtime: the valve and the water clock', () => {
  it('the reveal is pure and ordered: vessels fill top to bottom, the hands go 5:47 -> noon, the crest blooms, then the door', () => {
    expect(clockAt(null)).toEqual({water: [0, 0, 0, 0, 0, 0, 0], minutes: 5 * 60 + 47, crest: 0});
    const end = clockAt(Infinity);
    expect(end.water.every(v => v === 1)).toBe(true);
    expect(end.minutes).toBe(720);
    expect(end.crest).toBe(1);
    const mid = clockAt(6);
    expect(mid.water[0]).toBe(1);
    expect(mid.water[1]).toBeGreaterThan(0);
    expect(mid.water[2]).toBe(0);
    expect(CLOCK_SEQ.door).toBeGreaterThan(CLOCK_SEQ.crest[1]);
  });

  it('E at the valve runs the clock: water in the vessels (instance scale), hands at noon, the crest shown, the crest door opens; recorded', () => {
    const r = rig(layout);
    enter(r, layout);
    const v = spot(r, 'valve'), vs = r.rt.qa().spots as unknown[];
    expect(vs.length).toBeGreaterThanOrEqual(4);
    const wall = layout.terminal!.places.pump, g = layout.levels?.[layout.areas[wall].level ?? 0]?.grid ?? layout.grid;
    // the valve's room-facing normal: the direction into the pump cupboard
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => g.areaAt(v.x + dx * 0.6, v.z + dz * 0.6) === wall);
    expect(dirs.length).toBeGreaterThan(0);
    stand(r, v.x, v.y - 1.15, v.z, dirs[0][0], dirs[0][1], 0.9);
    expect(r.rt.target?.kind).toBe('valve');
    expect(prompt(r)).toMatch(/^<b>\[E\]<\/b> Turn the valve/);
    expect(press(r)).toBe(true);
    expect(r.store.get(TERMINAL_FEAT_LANE)).toMatchObject({valve: true});
    expect(r.rt.sealed).toBe(true); // (the door opens at the end of the reveal)
    run(r, CLOCK_SEQ.door + TERMINAL_FEAT.door.open + 0.5);
    expect(r.rt.sealed).toBe(false);
    expect(r.rt.doorK).toBe(1);
    const wc = (r.rt as unknown as {clock: {water: THREE.InstancedMesh; crest: THREE.Mesh; hands: {minute: THREE.Object3D}}}).clock;
    const m = new THREE.Matrix4(), sc = new THREE.Vector3();
    for (let i = 0; i < 7; i++) { wc.water.getMatrixAt(i, m); sc.setFromMatrixScale(m); expect(sc.y, `water ${i}`).toBeGreaterThan(0.01); }
    expect(wc.crest.visible).toBe(true);
    expect(wc.crest.scale.x).toBeCloseTo(1, 5);
    expect(Math.abs(Math.sin(wc.hands.minute.rotation.z))).toBeLessThan(1e-6); // (noon: straight up)
    expect(r.cues).toContain('clockChime');
    expect(r.toasts.some(t => /crest/.test(t))).toBe(true);
    expect(prompt(r)).toMatch(/Valve open/);
    leave(r);
    // a rebuild from the record: the clock running at rest, the door open, not sealed
    const r2 = rig(layout, r.store);
    enter(r2, layout);
    expect(r2.rt.sealed).toBe(false);
    expect(r2.rt.doorK).toBe(1);
    expect(r2.rt.seqT).toBeNull();
    leave(r2);
  });
});

describe('terminal runtime: the bell lure', () => {
  it('E at the lever rings the bell once: one loud world noise (kind bell, bounded radius) at the bell; a cooldown, then reusable; no record', () => {
    const r = rig(layout);
    enter(r, layout);
    const lv = spot(r, 'lever'), p = r.rt.qa().spots;
    void p;
    const bell = layout.props.find(q => q.kind === 'tmBellFrame')!;
    stand(r, lv.x, bell.y, lv.z, Math.sin(bell.rot), Math.cos(bell.rot), 0.9);
    expect(r.rt.target?.kind).toBe('lever');
    expect(prompt(r)).toMatch(/^<b>\[E\]<\/b> Pull the bell lever/);
    expect(press(r)).toBe(true);
    run(r, 0.6);
    expect(r.noises.length).toBe(1);
    expect(r.noises[0]).toMatchObject({kind: 'bell', radius: TERMINAL_FEAT.bell.radius, source: 'terminal-bell'});
    expect(r.noises[0].y).toBeGreaterThan(bell.y + 2);
    expect(r.cues).toContain('clockChime');
    expect(prompt(r)).toMatch(/still swinging/);
    expect(press(r)).toBe(true);
    run(r, 1);
    expect(r.noises.length).toBe(1); // (the cooldown: no second ring)
    run(r, TERMINAL_FEAT.bell.cooldown);
    expect(prompt(r)).toMatch(/Pull the bell lever/);
    press(r);
    run(r, 0.6);
    expect(r.noises.length).toBe(2);
    expect(r.store.has(TERMINAL_FEAT_LANE)).toBe(false); // (ringing records nothing)
    leave(r);
    expect(r.store.get(TERMINAL_FEAT_LANE)).toEqual({v: TERMINAL_FEAT_V, valve: false, door: false, log: false, tag: false});
  });
});

describe('terminal runtime: the clerk\'s log, the tag and the locker cache', () => {
  it('the cache door holds exactly the reward (ids 800+), the other doors their ordinary roll; LOCKED until the log is read, then dials open', () => {
    const plain = new ContainerManager({}, mats, () => new Inventory());
    plain.build({...layout, props: layout.props.filter(p => p.kind === 'staffLockers' && p.area === layout.terminal!.places.lockers)} as StationLayout, {}, BASELINE_PROFILE);
    const r = rig(layout);
    enter(r, layout);
    const door = cacheLocker(layout)!, h = r.cm.holderFor(door.prop)!, base = plain.holderFor(door.prop)!;
    expect(r.rt.cacheHolder).toBe(h);
    const inCache = h.state.lots.filter(l => l.part === door.part);
    expect(inCache.length).toBe(TERMINAL_LOCKER_CACHE.picks.length);
    for (const l of inCache) expect(l.id % 1000).toBeGreaterThanOrEqual(TERMINAL_FEAT.cacheLotBase);
    expect(h.state.lots.filter(l => l.part !== door.part).map(l => l.id)).toEqual(base.state.lots.filter(l => l.part !== door.part).map(l => l.id));
    for (const other of r.cm.all) if (other !== h) expect(other.state.lots.map(l => l.id)).toEqual(plain.holderFor(other.prop)!.state.lots.map(l => l.id));
    // locked
    r.target.t = {container: h as never, lot: null, part: door.part};
    run(r, 0.05);
    expect(prompt(r)).toMatch(new RegExp(`Locker ${door.number} · locked`));
    expect(press(r)).toBe(true);
    expect(r.rt.counts.lockedTries).toBe(1);
    expect(r.cues).toContain('denied');
    // another door of the bank: never intercepted
    r.target.t = {container: h as never, lot: null, part: (door.part + 1) % 3};
    expect(prompt(r)).toBeNull();
    expect(press(r)).toBe(false);
    // read the log
    r.target.t = null;
    const log = spot(r, 'log'), lf = layout.terminal!.places.lostFound, g = layout.levels?.[layout.areas[lf].level ?? 0]?.grid ?? layout.grid;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => g.areaAt(log.x + dx * 0.6, log.z + dz * 0.6) === lf);
    stand(r, log.x, log.y - 1.4, log.z, dirs[0][0], dirs[0][1], 0.9);
    expect(r.rt.target?.kind).toBe('log');
    expect(press(r)).toBe(true);
    expect(r.rt.reading?.text.body).toContain(String(door.number));
    expect(r.rt.reading?.text.body).toContain(cacheCode(layout.seed));
    expect(r.store.get(TERMINAL_FEAT_LANE)).toMatchObject({log: true});
    expect(prompt(r)).toMatch(/Put it down/);
    press(r);
    expect(r.rt.reading).toBeNull();
    // unlocked: the dial prompt, and E falls through to the container (standing at the lockers now, not at the log)
    r.host.player.x += 60;
    run(r, 0.05);
    r.target.t = {container: h as never, lot: null, part: door.part};
    expect(prompt(r)).toMatch(new RegExp(`Dial ${cacheCode(layout.seed).split('').join('-')} and open locker ${door.number}`));
    expect(press(r)).toBe(false);
    leave(r);
    // the record round trip: a rebuild keeps the cache unlocked; the same lots are rolled again (seeded once; memory keeps what was taken)
    const r2 = rig(layout, r.store);
    enter(r2, layout);
    const h2 = r2.cm.holderFor(door.prop)!;
    expect(h2.state.lots.filter(l => l.part === door.part).map(l => [l.id, l.itemId, l.count])).toEqual(inCache.map(l => [l.id, l.itemId, l.count]));
    r2.target.t = {container: h2 as never, lot: null, part: door.part};
    expect(prompt(r2)).toMatch(/Dial/);
    leave(r2);
  });

  it('the tag reads its locker (no code) and is recorded; an unknown record re-locks everything', () => {
    const r = rig(layout);
    enter(r, layout);
    const t = spot(r, 'tag');
    let got = false;
    for (let k = 0; k < 8 && !got; k++) { const a = k * Math.PI / 4; stand(r, t.x, t.y - 0.004, t.z, Math.sin(a), Math.cos(a), 0.8); got = r.rt.target?.kind === 'tag'; }
    expect(got).toBe(true);
    press(r);
    expect(r.rt.reading?.kind).toBe('tag');
    expect(r.rt.reading?.text.body).not.toContain(cacheCode(layout.seed));
    expect(r.store.get(TERMINAL_FEAT_LANE)).toMatchObject({tag: true, log: false});
    leave(r);
    const r2 = rig(layout, new Map([[TERMINAL_FEAT_LANE, {v: 99, valve: true, door: true, log: true}]]));
    enter(r2, layout);
    expect(r2.rt.sealed).toBe(true);
    const door = cacheLocker(layout)!;
    r2.target.t = {container: r2.cm.holderFor(door.prop) as never, lot: null, part: door.part};
    expect(prompt(r2)).toMatch(/locked/);
    leave(r2);
  });
});

describe('terminal runtime: inert elsewhere', () => {
  it('a layout without layout.terminal: no seal, no views, no prompts, E untouched', () => {
    const L = rowLayout(['staffLockers', 'shelf'], {seed: 5});
    const r = rig(L);
    for (const h of r.host.sectionHooks) h.holders?.(L, KEY);
    for (const h of r.host.sectionHooks) h.build?.(L);
    run(r, 0.2);
    expect(r.rt.layout).toBeNull();
    expect(r.rt.root).toBeNull();
    expect(prompt(r)).toBeNull();
    expect(press(r)).toBe(false);
    expect(r.store.size).toBe(0);
    leave(r);
  });
});
