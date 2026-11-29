// Task studio-station-city-level-20261128-205735-01 (lane FEAT): THE GRAND TERMINAL's DISCOVERIES at runtime. installTerminalFeatures(game)
// is called ONCE from the Game constructor and only REGISTERS (inert on every level without `layout.terminal`):
//  - THE WATER CLOCK -> CREST -> GARDENERS' SHORTCUT. The crest door (places.gardeners.crestDoor, storey 0: the Hill Court <-> the
//    gardeners' stair) stands SHUT and crest-marked: its doorway cells are made SOLID in the section's `holders` hook (before levelsOf /
//    the PathFinder / physics read the grids: bodies, bullets, sight and enemy routes all stop at it — the Reactor exterior door's sealed-
//    doorway mechanism, world/reactor/ending.ts) and restored exactly on opening and at teardown. The VALVE on the pump cupboard's door
//    wall (places.pump; E) turns: water runs down the three vessels into the basin, the hands sweep from the stopped 5:47 to noon, the
//    crest blooms on the dial (an arrow toward the door) and the door swings open into the court. From the stair side the door can be
//    unbolted by hand at any time (E). It is a SHORTCUT only: the roof is reachable without it (the public runs).
//  - THE BELL LURE. E at the Bell Court frame's lever: the handle pulls, the striker swings, the bronze bell rings (the bundled clock chime,
//    pitched down) and a LOUD world noise (ai/worldNoise.ts kind 'bell', a bounded radius) draws the enemies that hear it. Reusable after a
//    cooldown; no loot, no record.
//  - THE LUGGAGE TAG -> ONE LOCKER CACHE. The Coin Lockers carry enamel number plates (dynamic labels on their doors). Exactly one door is
//    the unclaimed-luggage cache (terminalPlaces.cacheLocker): in the `holders` hook its compartment's ordinary lots are replaced by the
//    curated reward lootTables TERMINAL_LOCKER_CACHE (rolled once on its own seeded stream, re-id'd 800+; finite and remembered like any
//    holder lot — the section memory keeps what was taken; never refilled). It stays LOCKED (prompt + E refusal before the container
//    acts) until the clerk's log in the Lost & Found has been read; the log names the locker and its code. The tag on the floor at a
//    seeded departure board names the locker (story; no code).
//  - Persistence: the lane store TERMINAL_FEAT_LANE (terminalFeatState.ts) in the station's section memory — saved on every change and at
//    teardown; saved / Continued / Retried / imported / exported with it. An unknown record means: dry clock, crest door SHUT, log unread.

import * as THREE from 'three';
import {CELL, SOLID, type Grid} from '../../gen/grid';
import type {PropPlacement} from '../../gen/props';
import type {StationLayout} from '../../gen/stationTypes';
import type {SectionKey} from '../../levels/types';
import {TERMINAL_CLOCK_STOP} from '../../gen/terminal/kinds';
import {BASELINE_PROFILE, lootProfile, rewardTable, TERMINAL_LOCKER_CACHE, TERMINAL_LOCKER_CACHE_KEY, type LootProfile} from '../../items/lootTables';
import {rollHolderLots, type Lot} from '../../items/loot';
import type {Surface} from '../../items/lootLayout';
import {emitWorldNoise, type WorldNoiseHost} from '../../ai/worldNoise';
import {partAmount, partLocalMatrix, type OpenRT} from '../openables';
import type {WorldMaterials} from '../materials';
import {shapeMaterials} from '../shapeMaterials';
import {setHands, setWaterLevel, terminalMaterialOf, terminalPropHandles, type BellView, type WaterClockView} from './terminalProps';
import {releaseTerminalAtlases, terminalDecals, type AtlasRect} from './terminalAtlas';
import {bellOf, coinLockers, crestDoorOf, logSpot, tagSpot, valveSpot, type CrestDoor, type LockerDoor, type V3} from './terminalPlaces';
import {cacheCode, clerkLog, luggageTag, type ReadText} from './terminalContent';
import {cacheUnlocked, crestDoorOpen, loadTerminalFeat, TERMINAL_FEAT_LANE, type TerminalFeatState} from './terminalFeatState';

/** Tuning. */
export const TERMINAL_FEAT = {
  /** Reach (m, horizontal) to the valve / lever / log / tag; the crest door's. */
  reach: 1.7, doorReach: 2.3,
  /** Largest angle (rad) between the view and the direction to a spot. */
  look: 0.85,
  /** A spot's height above the player's feet (m). */
  below: -0.6, above: 2.4,
  bell: {
    /** Hearing radius (m) of the bell's world noise (3D, line of sight + slab muffling: ai/brain.ts alertListeners). */
    radius: 55,
    /** Seconds before the lever can ring it again. */
    cooldown: 40,
    /** The striker meets the bell this long after the pull (s); the swing settles by `swing` s. */
    strikeAt: 0.35, swing: 5,
    /** The chime's voice: reference distance (m), playback rate (a bigger bronze bell than the Clock Court's). */
    ref: 10, rate: 0.62,
  },
  /** The crest door's leaves: opening time (s), open angle (rad). */
  door: {open: 2.0, angle: 0.46 * Math.PI},
  /** Cache lots: id offset within the holder (index * 1000 + 800 + k: clear of rolled 0.., compartment 500.., fill 600.., salvage 700, fuel 900..). */
  cacheLotBase: 800,
  /** The cache's own loot stream (rollHolderLots index; never a real holder's). */
  cacheStream: 90000,
} as const;

/** The water clock's reveal (seconds from the valve). */
export const CLOCK_SEQ = {
  turn: 1.6,
  fill: [[1.6, 4.6], [4.6, 7.6], [7.6, 10.6]] as const,
  streams: [4.3, 7.3, 10.3] as const,
  basin: [10.6, 12.6] as const,
  hands: [4.0, 11.5] as const,
  crest: [11.5, 12.8] as const,
  chime: 12.4,
  /** The crest door starts opening. */
  door: 13.2,
  end: 13.3,
} as const;

const STOP_MIN = TERMINAL_CLOCK_STOP.h * 60 + TERMINAL_CLOCK_STOP.m, NOON = 12 * 60;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => { const k = clamp01(v); return k * k * (3 - 2 * k); };

/** The water clock at `t` s after the valve (null: dry, never turned; Infinity: running at rest). Pure (tests). */
export function clockAt(t: number | null): {water: number[]; minutes: number; crest: number} {
  if (t === null) return {water: [0, 0, 0, 0, 0, 0, 0], minutes: STOP_MIN, crest: 0};
  const lin = (r: readonly [number, number]) => clamp01((t - r[0]) / (r[1] - r[0]));
  const S = CLOCK_SEQ;
  return {
    water: [lin(S.fill[0]), lin(S.fill[1]), lin(S.fill[2]), lin(S.basin), ...S.streams.map(s => (t >= s ? 1 : 0))],
    minutes: STOP_MIN + (NOON - STOP_MIN) * smooth(lin(S.hands)),
    crest: smooth(lin(S.crest)),
  };
}

// ---------------------------------------------------------------------------------------------
// Host (structural: tests drive it with a fake)

/** The holder fields the cache needs (world/containers.ts Holder). */
export interface FeatHolder {
  index: number;
  kind: string;
  prop: PropPlacement;
  state: {lots: Lot[]; rolled: number; parts?: boolean[]; seen?: boolean[]};
  surfaces: Surface[];
  open?: OpenRT;
}
export interface FeatContainers {
  holderFor(p: PropPlacement): FeatHolder | null;
  addLots(adds: readonly {holder: FeatHolder; lots: readonly Lot[]}[]): number;
}
export interface FeatContainerTarget { container: FeatHolder; lot: Lot | null; part?: number | null }

export interface TerminalFeatHost extends WorldNoiseHost {
  scene: THREE.Object3D;
  player: {x: number; y: number; z: number; yaw: number};
  layout: StationLayout;
  run: {laneStore<T = unknown>(lane: string, key?: SectionKey): T | undefined; setLaneStore(lane: string, v: unknown, key?: SectionKey): void};
  state?: string;
  hud: {toast(text: string, warn?: boolean): void};
  sfx: unknown;
  mats?: WorldMaterials;
  containers?: FeatContainers | null;
  interactHandlers: (() => boolean)[];
  frameHooks: ((dt: number) => void)[];
  promptProviders?: (() => string | null)[];
  sectionHooks: {holders?(layout: StationLayout, key: SectionKey): void; build?(layout: StationLayout): void; teardown?(): void}[];
  stateListeners?: ((state: never, prev: never) => void)[];
  warmRegistry?: {addPool(name: string, roots: () => readonly THREE.Object3D[]): void};
}
export interface TerminalFeatOptions {
  /** What [E] would act on among the loot holders (Game.containerTarget: private there, read through this getter). */
  containerTarget?: () => FeatContainerTarget | null;
}

const runtimes = new WeakMap<object, TerminalFeatures>();
/** The runtime installed into a host (QA / tests). */
export const terminalFeaturesOf = (host: object): TerminalFeatures | undefined => runtimes.get(host);

type TargetKind = 'valve' | 'lever' | 'log' | 'tag' | 'door';
interface Spot { kind: TargetKind; x: number; y: number; z: number; level: number; reach: number; los: {x: number; z: number} }

const PAPER = {
  log: {bg: '#f3f0e6', ink: '#1d1d1f', font: '"Courier New", Courier, monospace', head: '#3d5a4a', tilt: 0.5},
  tag: {bg: '#e6d39c', ink: '#2a2116', font: '"Courier New", Courier, monospace', head: '', tilt: -1.4},
} as const;

/** Plays a bundled cue at a point (the towerShared towerCue duck type, with its own reference distance). */
function cue(sfx: unknown, name: string, at: V3 | null, o: {rate?: number; gain?: number; ref?: number; delay?: number} = {}): void {
  const s = sfx as {voice?(o: object): unknown; play?(v: unknown, cue: string, o?: object): unknown} | null;
  if (!s || typeof s.voice !== 'function' || typeof s.play !== 'function') return;
  try {
    const v = s.voice({...(at ? {at, hrtf: true} : {}), send: 0.4, ref: o.ref ?? 3, pri: 1});
    if (v) s.play(v, name, {jitter: 0.02, ...(o.rate ? {rate: o.rate} : {}), ...(o.gain !== undefined ? {gain: o.gain} : {}), ...(o.delay ? {delay: o.delay} : {})});
  } catch { /* audio is best-effort */ }
}

/** The compartment ContainerManager.interact would act on for a body target without a part (containers.ts defaultPart). */
function defaultPart(h: FeatHolder): number {
  const st = h.state, n = h.open?.parts.length ?? 0;
  if (!n || !st.parts) return -1;
  const has = (i: number) => st.lots.some(l => l.part === i);
  for (let i = 0; i < n; i++) if (st.parts[i] && has(i)) return i;
  for (let i = 0; i < n; i++) if (!st.parts[i] && has(i)) return i;
  for (let i = 0; i < n; i++) if (st.parts[i]) return i;
  for (let i = 0; i < n; i++) if (!st.seen?.[i]) return i;
  return 0;
}

/** The loot profile that knows the cache (the level's, else the baseline's, else either with the table added). */
function cacheProfile(p: LootProfile): LootProfile {
  if (rewardTable(p, TERMINAL_LOCKER_CACHE_KEY)) return p;
  return {...p, tables: {...p.tables, rewards: {...(p.tables.rewards ?? {}), [TERMINAL_LOCKER_CACHE_KEY]: TERMINAL_LOCKER_CACHE}}};
}

/** The cache's lots for holder `h`'s compartment `part`: the reward rolled on its own stream onto that compartment's surfaces. */
export function cacheLots(seed: number, h: FeatHolder, part: number, profile: LootProfile = BASELINE_PROFILE): Lot[] {
  const idx: number[] = [];
  h.surfaces.forEach((s, i) => { if (s.part === part) idx.push(i); });
  if (!idx.length) return [];
  const rolled = rollHolderLots(seed, TERMINAL_FEAT.cacheStream + h.index, 'staffLockers', TERMINAL_LOCKER_CACHE_KEY, idx.map(i => h.surfaces[i]), cacheProfile(profile));
  return rolled.map((l, k) => ({...l, id: h.index * 1000 + TERMINAL_FEAT.cacheLotBase + k, surface: idx[l.surface] ?? idx[0], part}));
}

export class TerminalFeatures {
  layout: StationLayout | null = null;
  key: SectionKey | null = null;
  state: TerminalFeatState = loadTerminalFeat(null);
  crest: CrestDoor | null = null;
  /** The crest doorway's cells are SOLID right now. */
  sealed = false;
  private saved: {cell: number; c: number; a: number; f: number; ceil: number}[] = [];
  private prepared: StationLayout | null = null;
  // views
  root: THREE.Group | null = null;
  private leaves: {pivot: THREE.Group; angle: number}[] = [];
  private wheel: THREE.Group | null = null;
  private plates: {mesh: THREE.Mesh; doors: LockerDoor[]; holders: (FeatHolder | null)[]; last: number[]} | null = null;
  private owned: THREE.BufferGeometry[] = [];
  private spots: Spot[] = [];
  private clock: WaterClockView | null = null;
  private bell: BellView | null = null;
  // the cache
  cacheDoor: LockerDoor | null = null;
  cacheHolder: FeatHolder | null = null;
  // animation
  /** Seconds since the valve was turned in this world (null: not running now). */
  seqT: number | null = null;
  private fired = new Set<string>();
  /** The crest door's opening 0..1 and its opening clock (null: at rest). */
  doorK = 0;
  private doorT: number | null = null;
  /** Seconds since the lever was pulled (null: at rest); seconds before it rings again. */
  ringT: number | null = null;
  cooldown = 0;
  private struck = false;
  private dripT = 0;
  // interaction
  target: Spot | null = null;
  reading: {kind: 'log' | 'tag'; text: ReadText} | null = null;
  private el: HTMLElement | null = null;
  private card: HTMLElement | null = null;
  private keyBound = false;
  /** Counters (QA / tests). */
  readonly counts = {prepares: 0, builds: 0, seals: 0, unseals: 0, valve: 0, doorOpened: 0, bells: 0, noises: 0, lockedTries: 0, reads: 0, saves: 0, cacheLots: 0};
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpP = new THREE.Matrix4();
  private readonly tmpV = new THREE.Vector3();

  constructor(readonly host: TerminalFeatHost, readonly opts: TerminalFeatOptions = {}) {}

  install(): this {
    const h = this.host;
    runtimes.set(h, this);
    h.sectionHooks.push({holders: (layout, key) => this.prepare(layout, key), build: layout => this.build(layout), teardown: () => this.teardown()});
    h.frameHooks.push(dt => this.frame(dt));
    h.interactHandlers.push(() => this.interact());
    h.promptProviders?.push(() => this.prompt());
    h.stateListeners?.push(((s: string) => { if (s !== 'playing') { this.closeReader(); this.target = null; } }) as (state: never, prev: never) => void);
    h.warmRegistry?.addPool('terminal-feat', () => (this.root ? [this.root] : []));
    return this;
  }

  // -------------------------------------------------------------------------------------------
  // World lifecycle

  /** The `holders` hook (after the loot holders, before levels / paths / physics): the record, the crest door's seal, the cache's lots. */
  prepare(layout: StationLayout, key?: SectionKey): void {
    if (this.layout) this.teardown();
    if (!layout.terminal) return;
    this.layout = layout;
    this.key = key ?? null;
    this.prepared = layout;
    this.counts.prepares++;
    this.state = loadTerminalFeat(this.host.run.laneStore(TERMINAL_FEAT_LANE, key));
    this.crest = crestDoorOf(layout);
    const g = this.crestGrid();
    this.saved = this.crest && g ? this.crest.cells.map(i => ({cell: i, c: g.cells[i], a: g.area[i], f: g.floor[i], ceil: g.ceil[i]})) : [];
    if (!crestDoorOpen(this.state)) this.seal();
    this.rollLockerCache(layout, key);
  }

  private rollLockerCache(layout: StationLayout, key?: SectionKey): void {
    const door = coinLockers(layout).find(d => d.cache) ?? null, cm = this.host.containers;
    this.cacheDoor = door;
    this.cacheHolder = null;
    if (!door || !cm) return;
    const h = cm.holderFor(door.prop);
    if (!h || !h.open) return;
    this.cacheHolder = h;
    let profile = BASELINE_PROFILE;
    try { if (key) profile = lootProfile(key.level); } catch { profile = BASELINE_PROFILE; }
    const lots = cacheLots(layout.seed, h, door.part, profile);
    // the compartment holds the cache and nothing else (its own ordinary roll / fill / salvage lots go; the other doors are untouched)
    const before = h.state.lots.length;
    h.state.lots = h.state.lots.filter(l => l.part !== door.part);
    h.state.rolled = Math.max(0, h.state.rolled - (before - h.state.lots.length));
    this.counts.cacheLots += cm.addLots([{holder: h, lots}]);
  }

  build(layout: StationLayout): void {
    if (this.root) this.disposeViews();
    if (!layout.terminal) { if (this.layout) this.teardown(); return; }
    if (this.prepared !== layout) this.prepare(layout);
    this.counts.builds++;
    const root = new THREE.Group();
    root.name = 'terminal-feat';
    this.root = root;
    const wm = this.host.mats;
    const handles = terminalPropHandles(layout);
    this.clock = handles.waterClock;
    this.bell = handles.bell;
    this.spots = [];
    if (wm) {
      this.buildDoor(root, wm);
      this.buildValve(root, wm, layout);
      this.buildReadables(root, wm, layout);
      this.buildPlates(root, layout);
    } else this.collectSpots(layout);
    this.addDoorSpot();
    const b = bellOf(layout, this.bell?.anchors);
    if (b) this.spots.push({kind: 'lever', ...b.lever, level: b.level, reach: TERMINAL_FEAT.reach, los: {x: b.lever.x, z: b.lever.z}});
    this.host.scene.add(root);
    root.updateMatrixWorld(true);
    // the record's state as built: a turned valve = the clock running at rest, its crest shown, the door open
    this.seqT = null;
    this.fired.clear();
    this.applyClock(this.state.valve ? Infinity : null);
    this.doorT = null;
    this.setDoor(crestDoorOpen(this.state) ? 1 : 0);
    this.ringT = null;
    this.cooldown = 0;
    this.target = null;
  }

  teardown(): void {
    if (!this.layout) return;
    this.closeReader();
    this.unseal(); // (the layout's grids keep their generated state; a rebuild re-seals from the record)
    this.save();
    this.disposeViews();
    releaseTerminalAtlases();
    this.layout = null;
    this.prepared = null;
    this.key = null;
    this.crest = null;
    this.saved = [];
    this.cacheDoor = null;
    this.cacheHolder = null;
    this.clock = null;
    this.bell = null;
    this.spots = [];
    this.seqT = null;
    this.doorT = null;
    this.ringT = null;
    this.target = null;
  }

  private disposeViews(): void {
    if (this.root) this.host.scene.remove(this.root);
    for (const g of this.owned) g.dispose();
    this.owned = [];
    this.root = null;
    this.leaves = [];
    this.wheel = null;
    this.plates = null;
  }

  /** Persist the record (the station's section memory). */
  save(): void {
    if (!this.layout) return;
    try {
      this.host.run.setLaneStore(TERMINAL_FEAT_LANE, {...this.state}, this.key ?? undefined);
      this.counts.saves++;
    } catch (err) { console.warn('terminal: saving the discoveries failed', err); }
  }

  private crestGrid(): Grid | null {
    const L = this.layout, c = this.crest;
    return L && c ? L.levels?.[c.level]?.grid ?? L.grid : null;
  }

  private seal(): void {
    const g = this.crestGrid();
    if (!g || !this.saved.length) return;
    for (const d of this.saved) g.cells[d.cell] = SOLID;
    this.sealed = true;
    this.counts.seals++;
  }

  private unseal(): void {
    const g = this.crestGrid();
    if (!g || !this.sealed) return;
    for (const d of this.saved) { g.cells[d.cell] = d.c; g.area[d.cell] = d.a; g.floor[d.cell] = d.f; g.ceil[d.cell] = d.ceil; }
    this.sealed = false;
    this.counts.unseals++;
  }

  // -------------------------------------------------------------------------------------------
  // Views

  private mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, name: string, level: number): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.userData.level = level;
    m.castShadow = false;
    m.receiveShadow = true;
    this.owned.push(geo);
    parent.add(m);
    return m;
  }

  private buildDoor(root: THREE.Group, wm: WorldMaterials): void {
    const c = this.crest, L = this.layout!;
    if (!c) return;
    const green = terminalMaterialOf(wm, 'paintGreen'), dec = terminalDecals(L), crestRect = dec.rects.crestDoor;
    const t = 0.05, inset = 0.03 + t / 2, faceRot = Math.atan2(c.courtN[0], c.courtN[1]);
    c.leaves.forEach((lf, i) => {
      // closed, the leaf runs along the gap from its hinge (dir); open, it turns out into the court (+courtN)
      const ux = c.along === 'x' ? lf.dir : 0, uz = c.along === 'z' ? lf.dir : 0;
      const plus = Math.abs(uz - c.courtN[0]) < 1e-6 && Math.abs(-ux - c.courtN[1]) < 1e-6; // R(+90°)(ux, uz) = (uz, -ux)
      const pivot = new THREE.Group();
      pivot.name = 'terminal-crestdoor-hinge';
      pivot.position.set(lf.hx - c.courtN[0] * inset, c.floor, lf.hz - c.courtN[1] * inset);
      const w = lf.width - 0.012;
      const geo = new THREE.BoxGeometry(c.along === 'x' ? w : t, c.leafH, c.along === 'z' ? w : t);
      geo.translate(ux * lf.width / 2, c.leafH / 2, uz * lf.width / 2);
      this.mesh(pivot, geo, green, 'terminal-crestdoor-leaf', c.level);
      // the crest plate on the court face (the gardeners' crest stencilled on the door's paint)
      if (dec.material) {
        const pg = new THREE.PlaneGeometry(0.34, 0.34), uv = pg.attributes.uv as THREE.BufferAttribute;
        uvInto(uv, crestRect);
        pg.rotateY(faceRot);
        pg.translate(ux * lf.width / 2 + c.courtN[0] * (t / 2 + 0.002), 1.45, uz * lf.width / 2 + c.courtN[1] * (t / 2 + 0.002));
        this.mesh(pivot, pg, dec.material, 'terminal-crestdoor-plate', c.level);
      }
      root.add(pivot);
      this.leaves.push({pivot, angle: (plus ? 1 : -1) * TERMINAL_FEAT.door.angle});
      void i;
    });
  }

  private buildValve(root: THREE.Group, wm: WorldMaterials, layout: StationLayout): void {
    const s = valveSpot(layout);
    if (!s) return;
    const lv = layout.areas[layout.terminal!.places.pump]?.level ?? 0;
    const g = new THREE.Group();
    g.name = 'terminal-valve';
    g.position.set(s.x, s.y, s.z);
    g.rotation.y = s.rot;
    const steel = shapeMaterials(wm).steelDark, red = terminalMaterialOf(wm, 'paintRed');
    // the riser up the wall, the stem out of it, the hand wheel on the stem (local +Z = out of the wall)
    const riser = new THREE.BoxGeometry(0.06, 1.1, 0.06);
    riser.translate(0, 0.45, 0.04);
    this.mesh(g, riser, steel, 'terminal-valve-pipe', lv);
    const stem = new THREE.CylinderGeometry(0.018, 0.018, 0.12, 8);
    stem.rotateX(Math.PI / 2);
    stem.translate(0, 0, 0.1);
    this.mesh(g, stem, steel, 'terminal-valve-stem', lv);
    const wheel = new THREE.Group();
    wheel.position.set(0, 0, 0.16);
    const ring = new THREE.TorusGeometry(0.12, 0.014, 6, 20);
    this.mesh(wheel, ring, red, 'terminal-valve-wheel', lv);
    for (const a of [0, Math.PI / 2]) {
      const sp = new THREE.BoxGeometry(0.23, 0.016, 0.012);
      sp.rotateZ(a);
      this.mesh(wheel, sp, red, 'terminal-valve-spoke', lv);
    }
    g.add(wheel);
    root.add(g);
    this.wheel = wheel;
    this.spots.push({kind: 'valve', x: s.x, y: s.y, z: s.z, level: lv, reach: TERMINAL_FEAT.reach, los: {x: s.x + s.nx * 0.3, z: s.z + s.nz * 0.3}});
  }

  private buildReadables(root: THREE.Group, wm: WorldMaterials, layout: StationLayout): void {
    const sm = shapeMaterials(wm);
    const log = logSpot(layout);
    if (log) {
      const lv = layout.areas[layout.terminal!.places.lostFound]?.level ?? 0;
      const g = new THREE.Group();
      g.name = 'terminal-log';
      g.position.set(log.x, log.y, log.z);
      g.rotation.y = log.rot;
      const board = new THREE.BoxGeometry(0.23, 0.31, 0.012);
      board.translate(0, 0, 0.008);
      this.mesh(g, board, sm.wood, 'terminal-log-board', lv);
      const paper = new THREE.BoxGeometry(0.2, 0.25, 0.003);
      paper.translate(0, -0.02, 0.0155);
      this.mesh(g, paper, terminalMaterialOf(wm, 'paintWhite'), 'terminal-log-paper', lv);
      const clip = new THREE.BoxGeometry(0.09, 0.03, 0.014);
      clip.translate(0, 0.135, 0.02);
      this.mesh(g, clip, sm.steelBright, 'terminal-log-clip', lv);
      root.add(g);
      this.spots.push({kind: 'log', x: log.x, y: log.y, z: log.z, level: lv, reach: TERMINAL_FEAT.reach, los: {x: log.x + log.nx * 0.3, z: log.z + log.nz * 0.3}});
    }
    const tag = tagSpot(layout);
    if (tag) {
      const g = new THREE.Group();
      g.name = 'terminal-tag';
      g.position.set(tag.x, tag.y, tag.z);
      g.rotation.y = tag.rot;
      const card = new THREE.BoxGeometry(0.11, 0.004, 0.055);
      card.translate(0, 0.002, 0);
      this.mesh(g, card, terminalMaterialOf(wm, 'cardboard'), 'terminal-tag-card', tag.level);
      const string = new THREE.BoxGeometry(0.09, 0.002, 0.004);
      string.rotateY(0.5);
      string.translate(0.09, 0.001, 0.015);
      this.mesh(g, string, sm.black, 'terminal-tag-string', tag.level);
      root.add(g);
      this.spots.push({kind: 'tag', x: tag.x, y: tag.y, z: tag.z, level: tag.level, reach: TERMINAL_FEAT.reach - 0.2, los: {x: tag.x, z: tag.z}});
    }
  }

  /** The spots without any views (a host without world materials: tests). */
  private collectSpots(layout: StationLayout): void {
    const P = layout.terminal!.places;
    const v = valveSpot(layout);
    if (v) this.spots.push({kind: 'valve', x: v.x, y: v.y, z: v.z, level: layout.areas[P.pump]?.level ?? 0, reach: TERMINAL_FEAT.reach, los: {x: v.x + v.nx * 0.3, z: v.z + v.nz * 0.3}});
    const l = logSpot(layout);
    if (l) this.spots.push({kind: 'log', x: l.x, y: l.y, z: l.z, level: layout.areas[P.lostFound]?.level ?? 0, reach: TERMINAL_FEAT.reach, los: {x: l.x + l.nx * 0.3, z: l.z + l.nz * 0.3}});
    const t = tagSpot(layout);
    if (t) this.spots.push({kind: 'tag', x: t.x, y: t.y, z: t.z, level: t.level, reach: TERMINAL_FEAT.reach - 0.2, los: {x: t.x, z: t.z}});
  }

  private addDoorSpot(): void {
    const c = this.crest;
    if (!c) return;
    const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2;
    this.spots.push({kind: 'door', x: cx, y: c.floor + 1.2, z: cz, level: c.level, reach: TERMINAL_FEAT.doorReach, los: {x: cx, z: cz}});
  }

  /** The Coin Lockers' number plates: one merged mesh over the decal atlas, each plate posed with its door. */
  private buildPlates(root: THREE.Group, layout: StationLayout): void {
    const doors = coinLockers(layout), dec = terminalDecals(layout);
    if (!doors.length || !dec.material) return;
    const n = doors.length, pos = new Float32Array(n * 12), uvs = new Float32Array(n * 8), idx: number[] = [];
    doors.forEach((_, k) => {
      const r: AtlasRect = dec.rects.plate(k);
      uvs.set([r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]], k * 8);
      const o = k * 4;
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 12), 3));
    geo.setIndex(idx);
    const lv = layout.areas[layout.terminal!.places.lockers]?.level ?? doors[0].prop.level ?? 0;
    const mesh = this.mesh(root, geo, dec.material, 'terminal-locker-plates', lv);
    mesh.matrixAutoUpdate = false;
    const cm = this.host.containers;
    this.plates = {mesh, doors, holders: doors.map(d => cm?.holderFor(d.prop) ?? null), last: doors.map(() => NaN)};
    this.updatePlates(true);
  }

  /** Re-poses the plates whose door moved (holder frame x part hinge x the plate on the door's label). */
  private updatePlates(force = false): void {
    const P = this.plates;
    if (!P) return;
    const pos = P.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, nor = P.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    let moved = false;
    P.doors.forEach((d, k) => {
      const h = P.holders[k], rt = h?.open;
      const amount = rt ? partAmount(rt, d.part) : 0;
      if (!force && amount === P.last[k]) return;
      P.last[k] = amount;
      moved = true;
      const M = this.tmpM;
      if (rt) M.copy(rt.matrix).multiply(partLocalMatrix(rt.spec.parts[d.part], rt.model.parts[d.part].pivot, amount, this.tmpP));
      else M.compose(this.tmpV.set(d.prop.x, d.prop.y, d.prop.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.prop.rot), new THREE.Vector3(1, 1, 1));
      const cx = (d.part - 1) * 0.4, z = 0.2265, v = this.tmpV;
      const corners = [[cx - 0.05, 1.745], [cx + 0.05, 1.745], [cx + 0.05, 1.795], [cx - 0.05, 1.795]];
      corners.forEach(([x, y], j) => { v.set(x, y, z).applyMatrix4(M); pos.setXYZ(k * 4 + j, v.x, v.y, v.z); });
      v.set(0, 0, 1).transformDirection(M);
      for (let j = 0; j < 4; j++) nor.setXYZ(k * 4 + j, v.x, v.y, v.z);
    });
    if (!moved) return;
    pos.needsUpdate = true;
    nor.needsUpdate = true;
    P.mesh.geometry.computeBoundingSphere();
  }

  private applyClock(t: number | null): void {
    const v = this.clock;
    if (!v) return;
    const s = clockAt(t);
    s.water.forEach((k, i) => setWaterLevel(v, i, k));
    setHands(v, 0, s.minutes);
    v.crest.visible = s.crest > 0;
    v.crest.scale.setScalar(Math.max(1e-3, s.crest));
  }

  private setDoor(k: number): void {
    this.doorK = k;
    const e = k * k * (3 - 2 * k);
    for (const l of this.leaves) l.pivot.rotation.y = l.angle * e;
  }

  // -------------------------------------------------------------------------------------------
  // Per frame

  frame(dt: number): void {
    if (!this.layout) return;
    const d = Math.max(0, Math.min(dt, 0.25));
    // the valve wheel turns, the water clock runs its reveal
    if (this.seqT !== null) {
      this.seqT += d;
      const t = this.seqT, S = CLOCK_SEQ;
      if (this.wheel) this.wheel.rotation.z = -2.5 * Math.PI * smooth(t / S.turn);
      this.applyClock(t);
      const once = (id: string, at: number, f: () => void) => { if (t >= at && !this.fired.has(id)) { this.fired.add(id); f(); } };
      once('clank', S.turn, () => cue(this.host.sfx, 'clank', this.valvePoint(), {rate: 0.85, gain: 0.8}));
      S.streams.forEach((s, i) => once(`pour${i}`, s, () => cue(this.host.sfx, 'fuelPour', this.clockPoint(), {rate: 1.15, gain: 0.45})));
      once('chime', S.chime, () => {
        cue(this.host.sfx, 'clockChime', this.dialPoint(), {ref: 6, gain: 0.9});
        this.host.hud.toast('The water clock strikes noon — a gardeners\' crest shows on its dial');
      });
      once('door', S.door, () => this.openDoor());
      if (t > S.fill[0][0] && t < S.basin[1]) { this.dripT -= d; if (this.dripT <= 0) { this.dripT = 0.55; cue(this.host.sfx, 'drip', this.clockPoint(), {gain: 0.6, rate: 0.9 + 0.2 * Math.random()}); } }
      if (t >= S.end) this.seqT = null;
    } else if (this.state.valve && this.clock) {
      // the running clock: an occasional drip into the basin when near
      this.dripT -= d;
      if (this.dripT <= 0) {
        this.dripT = 2.2 + Math.random() * 1.6;
        const P = this.host.player, c = this.clockPoint();
        if (c && Math.hypot(P.x - c.x, P.z - c.z) < 18) cue(this.host.sfx, 'drip', c, {gain: 0.5});
      }
    }
    // the crest door's leaves
    if (this.doorT !== null) {
      this.doorT += d;
      const k = clamp01(this.doorT / TERMINAL_FEAT.door.open);
      this.setDoor(k);
      if (k >= 1) {
        this.doorT = null;
        this.unseal();
        cue(this.host.sfx, 'clank', this.doorPoint(), {rate: 0.7, gain: 0.9});
      }
    }
    // the bell
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - d);
    if (this.ringT !== null) {
      this.ringT += d;
      this.animateBell(this.ringT);
      if (!this.struck && this.ringT >= TERMINAL_FEAT.bell.strikeAt) { this.struck = true; this.strike(); }
      if (this.ringT >= TERMINAL_FEAT.bell.swing) { this.ringT = null; this.animateBell(-1); }
    }
    this.updatePlates();
    // what the player stands at
    const playing = !this.host.state || this.host.state === 'playing';
    this.target = playing ? this.aimed() : null;
    if (this.reading && (!this.target || this.target.kind !== this.reading.kind)) this.closeReader();
  }

  private valvePoint(): V3 | null { const s = this.spots.find(q => q.kind === 'valve'); return s ? {x: s.x, y: s.y, z: s.z} : null; }
  private clockPoint(): V3 | null { const p = this.clock?.prop; return p ? {x: p.x, y: p.y + 1.2, z: p.z} : null; }
  private dialPoint(): V3 | null { const p = this.clock?.prop; return p ? {x: p.x, y: p.y + (this.clock?.geom.dial.y ?? 3.7), z: p.z} : null; }
  private doorPoint(): V3 | null { const c = this.crest; return c ? {x: (c.x0 + c.x1) / 2, y: c.floor + 1.2, z: (c.z0 + c.z1) / 2} : null; }

  /** Pull / strike / swing of the bell frame's pieces at `t` s after the pull (t < 0: at rest). */
  private animateBell(t: number): void {
    const v = this.bell;
    if (!v) return;
    if (t < 0) { v.handle.rotation.set(0, 0, 0); v.striker.rotation.set(0, 0, 0); v.bell.rotation.set(0, 0, 0); return; }
    const S = TERMINAL_FEAT.bell.strikeAt;
    const pull = t < 0.3 ? t / 0.3 : Math.max(0, 1 - (t - 0.3) / 0.7);
    v.handle.rotation.x = v.pull * smooth(pull);
    const sw = t < S ? smooth(t / S) : Math.max(0, 1 - (t - S) / 0.9);
    v.striker.rotation.z = -0.42 * sw;
    // (the code bell rocks on its yoke; the model's five bells swing together about their beam)
    v.bell.rotation[v.swing] = t < S ? 0 : v.swingAmp * Math.sin(2 * Math.PI * 0.85 * (t - S)) * Math.exp(-(t - S) / 1.5);
  }

  private strike(): void {
    const b = this.layout ? bellOf(this.layout, this.bell?.anchors) : null;
    if (!b) return;
    const B = TERMINAL_FEAT.bell;
    cue(this.host.sfx, 'clockChime', b.bell, {ref: B.ref, rate: B.rate, gain: 1});
    emitWorldNoise(this.host, {x: b.bell.x, y: b.bell.y, z: b.bell.z, radius: B.radius, kind: 'bell', source: 'terminal-bell'});
    this.counts.noises++;
  }

  /** Nothing solid between the player and `to` on storey `level` (sampled every 0.1 m). */
  private clear(level: number, px: number, pz: number, to: {x: number; z: number}): boolean {
    const L = this.layout!, g = L.levels?.[level]?.grid ?? L.grid;
    if (!g) return true;
    const d = Math.hypot(to.x - px, to.z - pz), steps = Math.max(1, Math.ceil(d / 0.1));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, cx = Math.floor((px + (to.x - px) * t) / CELL), cy = Math.floor((pz + (to.z - pz) * t) / CELL);
      if (!g.inBounds(cx, cy) || g.cells[g.idx(cx, cy)] === SOLID) return false;
    }
    return true;
  }

  /** The spot the player stands at and looks toward (reach, height, angle, nothing solid between), or null. */
  aimed(): Spot | null {
    const P = this.host.player;
    let best: Spot | null = null, bs = Infinity;
    for (const s of this.spots) {
      if (s.kind === 'door' && !this.sealed) continue; // (an open crest door: nothing to do)
      const dx = P.x - s.x, dz = P.z - s.z, d = Math.hypot(dx, dz), up = s.y - P.y;
      if (d > s.reach || up < TERMINAL_FEAT.below || up > TERMINAL_FEAT.above) continue;
      const ang = d > 0.25 ? Math.acos(Math.max(-1, Math.min(1, (Math.sin(P.yaw) * dx + Math.cos(P.yaw) * dz) / d))) : 0;
      if (ang > TERMINAL_FEAT.look) continue;
      let los = s.los;
      if (s.kind === 'door') {
        // the sealed doorway is SOLID: look at the point just outside it on the player's side
        const c = this.crest!, side = this.courtSide() ? 1 : -1, out = side * (CELL / 2 + 0.3);
        los = {x: s.x + c.courtN[0] * out, z: s.z + c.courtN[1] * out};
      }
      if (!this.clear(s.level, P.x, P.z, los)) continue;
      const score = ang + 0.1 * d;
      if (score < bs) { bs = score; best = s; }
    }
    return best;
  }

  /** The player stands on the court side of the crest door. */
  courtSide(): boolean {
    const c = this.crest, P = this.host.player;
    if (!c) return true;
    return (P.x - (c.x0 + c.x1) / 2) * c.courtN[0] + (P.z - (c.z0 + c.z1) / 2) * c.courtN[1] > 0;
  }

  // -------------------------------------------------------------------------------------------
  // Prompts / E

  prompt(): string | null {
    if (!this.layout) return null;
    if (this.reading) return '<b>[E]</b> Put it down';
    const t = this.target;
    if (t) {
      switch (t.kind) {
        case 'valve': return this.state.valve ? 'Valve open — water runs to the Hill Court clock' : '<b>[E]</b> Turn the valve';
        case 'lever': return this.ringT !== null || this.cooldown > 0 ? 'The bell is still swinging' : '<b>[E]</b> Pull the bell lever';
        case 'log': return '<b>[E]</b> Read the clerk\'s log';
        case 'tag': return '<b>[E]</b> Read the luggage tag';
        case 'door': return this.courtSide() ? 'Crest door · shut, no handle on this side' : '<b>[E]</b> Draw the bolt on the crest door';
      }
    }
    return this.cacheAim()?.prompt ?? null;
  }

  interact(): boolean {
    if (!this.layout) return false;
    if (this.reading) { this.closeReader(); return true; }
    const t = this.target;
    if (t) return this.act(t);
    const c = this.cacheAim();
    if (c?.locked) {
      this.counts.lockedTries++;
      this.host.hud.toast(`Locker ${this.cacheDoor!.number} is locked — a three-digit combination`, true);
      (this.host.sfx as {denied?(): void} | null)?.denied?.();
      return true;
    }
    return false; // (unlocked: the container opens it as any locker)
  }

  /** The cache locker under the crosshair, still shut: locked (log unread) or ready to dial; null otherwise. */
  cacheAim(): {locked: boolean; prompt: string} | null {
    const get = this.opts.containerTarget, door = this.cacheDoor, h = this.cacheHolder;
    if (!get || !door || !h) return null;
    const t = get();
    if (!t || t.container !== h) return null;
    const part = t.lot ? t.lot.part ?? -1 : t.part ?? defaultPart(h);
    if (part !== door.part || h.state.parts?.[part]) return null;
    if (!cacheUnlocked(this.state)) return {locked: true, prompt: `Locker ${door.number} · locked — a three-digit combination`};
    if (!h.state.seen?.[part]) return {locked: false, prompt: `<b>[E]</b> Dial ${cacheCode(this.layout!.seed).split('').join('-')} and open locker ${door.number}`};
    return null;
  }

  private act(t: Spot): boolean {
    switch (t.kind) {
      case 'valve':
        if (this.state.valve) { this.host.hud.toast('The valve is open — the water clock is running'); return true; }
        this.state.valve = true;
        this.state.door = true;
        this.save();
        this.counts.valve++;
        this.seqT = 0;
        this.fired.clear();
        this.dripT = 0;
        cue(this.host.sfx, 'creak', this.valvePoint(), {rate: 0.8, gain: 0.9});
        this.host.hud.toast('Water knocks through the pipes toward the Hill Court');
        return true;
      case 'lever':
        if (this.ringT !== null || this.cooldown > 0) return true;
        this.ringT = 0;
        this.struck = false;
        this.cooldown = TERMINAL_FEAT.bell.cooldown;
        this.counts.bells++;
        cue(this.host.sfx, 'creak', {x: t.x, y: t.y, z: t.z}, {rate: 1.25, gain: 0.7});
        return true;
      case 'log':
      case 'tag': {
        const door = this.cacheDoor ?? coinLockers(this.layout!).find(d => d.cache) ?? null, n = door?.number ?? 0, seed = this.layout!.seed;
        this.openReader(t.kind, t.kind === 'log' ? clerkLog(seed, n) : luggageTag(seed, n));
        const first = !this.state[t.kind];
        this.state[t.kind] = true;
        if (first) this.save();
        this.counts.reads++;
        return true;
      }
      case 'door':
        if (this.courtSide()) { this.host.hud.toast('The crest door is shut — no handle on this side, only the gardeners\' crest'); return true; }
        this.openDoor();
        cue(this.host.sfx, 'clank', this.doorPoint(), {rate: 1.1, gain: 0.8});
        return true;
    }
  }

  /** Opens the crest door (the clock's reveal, or the bolt from the stair side); recorded at once. */
  openDoor(): void {
    if (!this.layout || this.doorT !== null || (this.doorK >= 1 && !this.sealed)) return;
    if (!this.state.door) { this.state.door = true; this.save(); }
    this.counts.doorOpened++;
    this.doorT = 0;
    cue(this.host.sfx, 'creak', this.doorPoint(), {rate: 0.75, gain: 0.9});
    if (!this.leaves.length) { this.doorT = TERMINAL_FEAT.door.open; } // (no view: open at the next frame)
  }

  // -------------------------------------------------------------------------------------------
  // The reader (a DOM card over the game: no input capture; Esc / E / walking away close it)

  private openReader(kind: 'log' | 'tag', text: ReadText): void {
    this.reading = {kind, text};
    const doc = typeof document !== 'undefined' ? document as Document & {body?: HTMLElement} : null;
    if (!doc?.body || typeof doc.createElement !== 'function') return;
    if (!this.keyBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Escape' && this.reading) this.closeReader(); });
      this.keyBound = true;
    }
    if (!this.el) {
      const el = doc.createElement('div');
      el.id = 'terminal-read';
      el.style.cssText = 'position:fixed;inset:0;z-index:15;display:flex;align-items:center;justify-content:center;pointer-events:none;background:rgba(5,7,9,0.55);';
      const card = doc.createElement('div');
      el.appendChild(card);
      doc.body.appendChild(el);
      this.el = el;
      this.card = card;
    }
    const card = this.card!, paper = PAPER[text.paper];
    card.style.cssText = `width:min(${text.paper === 'tag' ? 380 : 540}px,82vw);max-height:80vh;overflow:hidden;padding:28px 32px 24px;background:${paper.bg};color:${paper.ink};`
      + `font:19px/1.5 ${paper.font};box-shadow:0 14px 40px rgba(0,0,0,0.6);transform:rotate(${paper.tilt}deg);white-space:pre-wrap;`
      + (paper.head ? `border-top:24px solid ${paper.head};` : 'border-radius:4px 18px 18px 4px;');
    for (const c of Array.from((card as unknown as {children: ArrayLike<HTMLElement>}).children)) c.remove();
    const line = (s: string, css: string) => { const e = doc.createElement('div'); e.textContent = s; e.style.cssText = css; card.appendChild(e); };
    line(text.title, 'font-weight:bold;margin-bottom:10px;');
    line(text.body, '');
    if (text.sign) line(`- ${text.sign}`, 'text-align:right;font-style:italic;margin-top:12px;');
    this.el.style.display = 'flex';
  }

  closeReader(): void {
    this.reading = null;
    if (this.el) this.el.style.display = 'none';
  }

  /** QA snapshot. */
  qa(): Record<string, unknown> {
    return {
      active: !!this.layout, state: {...this.state}, sealed: this.sealed, doorK: this.doorK, seqT: this.seqT, ringT: this.ringT, cooldown: this.cooldown,
      cache: this.cacheDoor ? {number: this.cacheDoor.number, part: this.cacheDoor.part, lots: this.cacheHolder?.state.lots.filter(l => l.part === this.cacheDoor!.part).map(l => l.itemId) ?? []} : null,
      spots: this.spots.map(s => ({kind: s.kind, x: s.x, y: s.y, z: s.z, level: s.level})), target: this.target?.kind ?? null, counts: {...this.counts},
    };
  }
}

function uvInto(uv: THREE.BufferAttribute, r: AtlasRect): void {
  for (let i = 0; i < uv.count; i++) uv.setXY(i, r[0] + uv.getX(i) * (r[2] - r[0]), r[1] + uv.getY(i) * (r[3] - r[1]));
}

/** Installs the terminal's discoveries into a Game (one call in the Game constructor). */
export function installTerminalFeatures(host: TerminalFeatHost, opts: TerminalFeatOptions = {}): TerminalFeatures {
  return new TerminalFeatures(host, opts).install();
}
