// Task studio-surface-military-base-20261128-204709-01 (lane GEN): the MILITARY BASE compound of a district version 3 (gen/surface/
// baseSite.ts places the site and the access road; this module lays out, carves, dresses and records what stands inside the fence).
// User: "Build a large explorable base/compound with a strong silhouette, legible purpose and memorable spaces that fit together …
// Make it a place worth discovering, fighting through and planning a haul out of."
//
// The plan (local frame: `a` = cells along the side, `d` = cells deep from the front fence; gc = the gate's centre on the avenue's axis;
// the motor-pool half on the `lo` side, a seeded mirror chooses which world side that is):
//
//   back fence  ── chain ────────────────────────────────────────────────────────────────  (towers in all four corners)
//   d 232-264      VEHICLE PARK (wrecks)        COMMAND POST (2 storeys)  OPS ANNEX (roof)
//   d 150-220      (lo back quadrant)           PARADE GROUND (flagpole)          HELIPAD (pad + windsock)
//   d 112-156      MOTOR POOL garage  ARMORY                │drive│        BARRACKS A │yard│ BARRACKS B
//   d  18-104      HARDSTAND (fuel point, parked trucks;    │     │   GATEHOUSE
//                  the LOADING point before the armory)     │     │
//   front fence ═══ HESCO ══════════════ boom gate + guard booth [GATE] ═════ HESCO ═════  (concertina outside, chicane on the road)
//
//  - The drive runs straight from the gate to the parade ground; the truck's lane (the drive, the hardstand's loading lane, the loading
//    box) is reserved: nothing stands in it. The crates' dolly route: the armory / garage doors onto the open hardstand at grade.
//  - Buildings: SurfaceBuilding kind 'military', programmes rooms/base.ts plans (BASE_FACADES: 'concrete-office' / 'industrial-shed').
//  - Fence: HESCO along the front run, chain-link elsewhere (KIT's props in rows); 1-2 on-foot BREACHES (3 m gaps) in the chain runs.
//  - Enemies: the interiors' armored soldiers + inside-fence patrols (10-18 armored in all, never outside the fence) and a few ordinary.
// Every draw on its own fork of the district's 'base' fork; every list appended after the city's (no existing index moves).

import type {Rng} from '../../core/rng';
import {CELL, FLOOR} from '../grid';
import type {Kit} from '../stationKit';
import type {LightPlacement, PickupPlacement, Side, SignPlacement, ZombieSpawn} from '../stationTypes';
import type {PropPlacement} from '../props';
import type {LevelLink} from '../levels';
import {cellsOfBox} from '../placeKit';
import {SR_BOOM_BROKEN, SR_BOOM_RAISED, SURFACE_PROP_DEFS} from './kinds';
import type {SPose, SRect, SurfaceBase, SurfaceBaseRole, SurfaceBaseZone, SurfaceBuilding, SurfaceLot, SurfaceNote, SurfaceStreet, SurfaceWindowSpan} from './surfaceTypes';
import type {SurfaceFacadeId} from './facades';
import {crArea, type CR, type CityFrame} from './cityFrame';
import type {BlockPlans, BuildingPlan} from './cityBlocks';
import {G, SKY_CEIL, type GroundMap} from './cityCarve';
import {planInteriors} from './cityInteriors';
import {FACE_ROT, type OutdoorProps} from './outdoorKinds';
import {carveBaseRoad, carveWalkApron, maskRects, type BaseSite} from './baseSite';
import {baseName} from './cityNames';
import {planBaseInterior, type BasePlanFeatures, type BaseProgramme} from './rooms/base';
import type {FogApron} from './fogFiller';

/** The base buildings' facade families (gen/surface/facades.ts: both list kind 'military'). */
export const BASE_FACADES: Readonly<Record<BaseProgramme, SurfaceFacadeId>> = {
  'base-gatehouse': 'concrete-office', 'base-barracks': 'concrete-office', 'base-command': 'concrete-office',
  'base-motor-pool': 'industrial-shed', 'base-armory': 'industrial-shed',
};

type Loc = 'front' | 'back' | 'lo' | 'hi';
type Span = readonly [number, number];
interface BuildingSpec {
  key: string; programme: BaseProgramme; name: string; role: SurfaceBaseRole;
  /** Lateral span relative to the gate's centre, depth span from the front fence (cells). */
  a: Span; d: Span;
  storeys: readonly number[]; walk: number; front: Loc; roof?: boolean;
}
interface LotSpec { key: string; role: SurfaceBaseRole | null; name: string; use: SurfaceLot['use']; a: Span; d: Span }

/** The compound plan (cells; `a` relative to the gate's centre, `d` from the front fence). */
export const BASE_PLAN: {buildings: readonly BuildingSpec[]; lots: readonly LotSpec[]; fuel: {a: Span; d: Span}; drive: {half: number; depth: number}; loading: {a: number; d: number}} = {
  buildings: [
    {key: 'gatehouse', programme: 'base-gatehouse', name: 'Gatehouse', role: 'gate', a: [18, 44], d: [14, 32], storeys: [3.4], walk: 1, front: 'lo'},
    {key: 'garage', programme: 'base-motor-pool', name: 'Motor Pool', role: 'motor-pool', a: [-140, -76], d: [112, 156], storeys: [6.0], walk: 1, front: 'front'},
    {key: 'armory', programme: 'base-armory', name: 'Armory', role: 'armory', a: [-68, -32], d: [112, 140], storeys: [4.2], walk: 1, front: 'front'},
    {key: 'barracks-a', programme: 'base-barracks', name: 'Barracks A', role: 'barracks', a: [60, 88], d: [44, 124], storeys: [3.6, 3.4], walk: 2, front: 'hi'},
    {key: 'barracks-b', programme: 'base-barracks', name: 'Barracks B', role: 'barracks', a: [112, 140], d: [44, 124], storeys: [3.6, 3.4], walk: 2, front: 'lo'},
    {key: 'hq', programme: 'base-command', name: 'Command Post', role: 'command', a: [-36, 36], d: [232, 264], storeys: [3.8, 3.6], walk: 2, front: 'front'},
    {key: 'annex', programme: 'base-command', name: 'Operations Annex', role: 'command', a: [42, 70], d: [234, 264], storeys: [3.8], walk: 1, front: 'front', roof: true},
  ],
  lots: [
    {key: 'hardstand', role: 'motor-pool', name: 'Motor pool hardstand', use: 'parking', a: [-146, -14], d: [18, 104]},
    {key: 'parade', role: 'parade', name: 'Parade ground', use: 'plaza', a: [-56, 56], d: [150, 220]},
    {key: 'helipad', role: 'helipad', name: 'Helipad', use: 'yard', a: [64, 134], d: [150, 220]},
    {key: 'vehicle-park', role: 'motor-pool', name: 'Vehicle park', use: 'parking', a: [-150, -70], d: [170, 250]},
  ],
  fuel: {a: [-146, -118], d: [18, 46]},
  drive: {half: 12, depth: 150},
  loading: {a: -50, d: 98},
};
/** Fence / gate / breach / patrol numbers (cells unless noted). */
export const BASE_FENCE = {gate: 24, breach: 6, breaches: [1, 2] as const, hescoIn: 1.1, chainIn: 0.5, sideFrom: 3, tower: 6.5, concertinaOut: 1.2,
  armored: [10, 18] as const, outdoorArmored: 2, plain: [2, 4] as const, patrolGap: 3} as const;

const OPP: Record<Side, Side> = {N: 'S', S: 'N', W: 'E', E: 'W'};
/** Prop yaw whose local +X points toward a side. */
const ROT_X: Record<Side, number> = {E: 0, W: Math.PI, S: -Math.PI / 2, N: Math.PI / 2};
/** Camera / pose yaw facing a side (forward = (-sin, -cos)). */
const YAW: Record<Side, number> = {N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2};
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const toM = (r: CR): SRect => ({x0: r.x0 * CELL, z0: r.y0 * CELL, x1: r.x1 * CELL, z1: r.y1 * CELL});

/** The compound's local frame on the grid. */
export class BaseFrame {
  readonly ns: boolean;
  readonly Fw: number;
  readonly Fd: number;
  readonly fence: CR;
  /** The gate's centre (local a, rounded) and the access road's carriageway (local a span). */
  readonly gc: number;
  readonly road: [number, number];
  constructor(readonly site: BaseSite, readonly mirror: boolean) {
    const f = site.fence;
    this.fence = f;
    this.ns = site.side === 'N' || site.side === 'S';
    this.Fw = this.ns ? f.x1 - f.x0 : f.y1 - f.y0;
    this.Fd = this.ns ? f.y1 - f.y0 : f.x1 - f.x0;
    const av = site.avenue;
    const lat = (p: number) => (this.ns ? (mirror ? f.x1 - p : p - f.x0) : (mirror ? f.y1 - p : p - f.y0));
    this.gc = Math.round(lat(av.pos + av.cw / 2));
    const r0 = lat(av.pos), r1 = lat(av.pos + av.cw);
    this.road = [Math.min(r0, r1), Math.max(r0, r1)];
  }
  /** Continuous local (a, d) -> continuous grid cells (x, y). */
  xy(a: number, d: number): {x: number; y: number} {
    const f = this.fence, s = this.site.side;
    const lat = this.ns ? (this.mirror ? f.x1 - a : f.x0 + a) : (this.mirror ? f.y1 - a : f.y0 + a);
    const dep = s === 'N' ? f.y1 - d : s === 'S' ? f.y0 + d : s === 'W' ? f.x1 - d : f.x0 + d;
    return this.ns ? {x: lat, y: dep} : {x: dep, y: lat};
  }
  /** World metres of a continuous local point. */
  world(a: number, d: number): {x: number; z: number} {
    const p = this.xy(a, d);
    return {x: r3(p.x * CELL), z: r3(p.y * CELL)};
  }
  /** Cell rect of a local span. */
  rect(a0: number, a1: number, d0: number, d1: number): CR {
    const p = this.xy(a0, d0), q = this.xy(a1, d1);
    return {x0: Math.round(Math.min(p.x, q.x)), x1: Math.round(Math.max(p.x, q.x)), y0: Math.round(Math.min(p.y, q.y)), y1: Math.round(Math.max(p.y, q.y))};
  }
  /** World side of a local direction. */
  side(l: Loc): Side {
    const s = this.site.side;
    if (l === 'front') return OPP[s];
    if (l === 'back') return s;
    const lo: Side = this.ns ? (this.mirror ? 'E' : 'W') : (this.mirror ? 'S' : 'N');
    return l === 'lo' ? lo : OPP[lo];
  }
}

export interface BaseBuildIn {
  kit: Kit; gm: GroundMap; f: CityFrame; site: BaseSite; plans: BlockPlans; rec: SurfaceBuilding[]; outdoor: Set<number>; props: PropPlacement[];
  op: OutdoorProps; rng: Rng; streets: SurfaceStreet[];
  /** The next lot id (after the city's lots) and the layout list lengths the base's lists are appended after. */
  lotId0: number; pickups0: number; zombies0: number;
  /** A SurfaceBuilding record for a plan (index.ts buildingRecord). */
  record: (b: BuildingPlan) => SurfaceBuilding;
}
export interface BaseBuildOut {
  base: SurfaceBase;
  street: SurfaceStreet;
  plans: BuildingPlan[];
  lots: SurfaceLot[];
  apron: FogApron;
  pickups: PickupPlacement[]; zombies: ZombieSpawn[]; lights: LightPlacement[]; signs: SignPlacement[]; windows: SurfaceWindowSpan[]; links: LevelLink[];
  spawnZones: (SRect & {weight: number})[];
  notes: SurfaceNote[];
  /** Interior enemies per base building id; planned-but-pending base item ids (ARMS not merged yet); interior planner ms. */
  enemies: Map<number, number>;
  pending: string[];
  ms: number;
  /** QA: the base's outdoor placements that did not fit (kind, role, position, reason). */
  misses: {kind: string; role: string; x: number; z: number; why: string}[];
}

/** Lays out, carves, plans and dresses the Military Base (after the city's dressing; before the levels / records). */
export function buildBase(c: BaseBuildIn): BaseBuildOut {
  const {kit, gm, site, op, rng} = c;
  const g = kit.g;
  const mirror = rng.fork('mirror').chance(0.5);
  const F = new BaseFrame(site, mirror);
  const nm = baseName(rng.fork('name'));
  // --- the access road ----------------------------------------------------------------------------------------------------------
  const roadId = c.streets.length;
  const road = carveBaseRoad(kit, gm, site, roadId, nm.road);
  for (const a of road.areas) c.outdoor.add(a);
  // --- the compound ground: its lots, then the rest of the fence rect minus the building footprints --------------------------------
  const lots: SurfaceLot[] = [];
  const baseAreas: number[] = [];
  const ground = (r: CR, label: string) => {
    const a = kit.addArea({x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0}, 'concourse', 'street', SKY_CEIL, -1, {label, publicSpace: true});
    for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) { const i = g.idx(x, y); g.floor[i] = 0; gm.cls[i] = G.lot; }
    gm.outdoor.push(a.id);
    c.outdoor.add(a.id);
    baseAreas.push(a.id);
    return a;
  };
  const taken = new Uint8Array(g.w * g.h);
  const mark = (r: CR) => { for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) taken[g.idx(x, y)] = 1; };
  const bRects = BASE_PLAN.buildings.map(s => F.rect(F.gc + s.a[0], F.gc + s.a[1], s.d[0], s.d[1]));
  for (const r of bRects) mark(r);
  for (const L of BASE_PLAN.lots) {
    const r = F.rect(F.gc + L.a[0], F.gc + L.a[1], L.d[0], L.d[1]);
    const a = ground(r, `${nm.name} · ${L.name}`);
    mark(r);
    lots.push({id: c.lotId0 + lots.length, block: -1, rect: toM(r), use: L.use, grade: 0, area: a.id, label: L.name, driveways: []});
  }
  const fill = new Uint8Array(g.w * g.h);
  const fr = site.fence;
  for (let y = fr.y0; y < fr.y1; y++) for (let x = fr.x0; x < fr.x1; x++) { const i = g.idx(x, y); if (!taken[i]) fill[i] = 1; }
  for (const r of maskRects(fill, g.w, g.h)) if (crArea(r) > 0) ground(r, `${nm.name} · Compound`);
  // --- the buildings: plans, records, interiors -------------------------------------------------------------------------------------
  const cond = rng.fork('condition');
  const plans: BuildingPlan[] = BASE_PLAN.buildings.map((s, k) => ({
    id: c.plans.buildings.length + k, block: -1, r: bRects[k], kind: 'military', programme: s.programme, name: s.name, storeys: [...s.storeys], walk: s.walk,
    parapet: s.programme === 'base-motor-pool' || s.programme === 'base-armory' ? 0.4 : 0.8, facade: BASE_FACADES[s.programme],
    condition: s.programme === 'base-armory' ? 'intact' : cond.chance(0.7) ? 'intact' : 'damaged', destination: true, frontage: F.side(s.front),
    ...(s.roof ? {roof: true} : {}),
  }));
  for (const b of plans) c.rec[b.id] = c.record(b);
  const inner = planInteriors(kit, gm, c.outdoor, plans, c.rec, rng.fork('interiors'), planBaseInterior, {id: -1, trackSide: 'N', trackV: 0, loadSide: 'N'}, c.props, true);
  // --- the walkable apron of the irregular edge (before the outdoor dressing: the concertina stands on it) --------------------------
  const apron = carveWalkApron(kit, c.f, site, gm, c.lotId0 + lots.length);
  for (const a of apron.areas) c.outdoor.add(a);
  // --- reserves: doorway fronts, the drive, the loading lane and box ------------------------------------------------------------------
  for (const b of plans) for (const e of c.rec[b.id].entrances) {
    if (e.door === 'boarded' || !e.cells.length) continue;
    const xs = e.cells.map(i => i % g.w), ys = e.cells.map(i => Math.floor(i / g.w));
    const x0 = Math.min(...xs), x1 = Math.max(...xs) + 1, y0 = Math.min(...ys), y1 = Math.max(...ys) + 1;
    if (e.side === 'N') op.reserveRect(x0 - 2, y0 - 8, x1 + 2, y0);
    else if (e.side === 'S') op.reserveRect(x0 - 2, y1, x1 + 2, y1 + 8);
    else if (e.side === 'W') op.reserveRect(x0 - 8, y0 - 2, x0, y1 + 2);
    else op.reserveRect(x1, y0 - 2, x1 + 8, y1 + 2);
  }
  const reserve = (a0: number, a1: number, d0: number, d1: number) => { const r = F.rect(F.gc + a0, F.gc + a1, d0, d1); op.reserveRect(r.x0, r.y0, r.x1, r.y1); };
  const P = BASE_PLAN, dh = P.drive.half;
  reserve(-dh, dh, 0, P.drive.depth);
  reserve(P.lots[0].a[0], dh, 84, 112); // the hardstand's loading lane: from the drive past the armory and the garage doors
  reserve(P.loading.a - 12, P.loading.a + 12, P.loading.d - 14, P.loading.d + 12);
  // --- the fence, the gate, the towers -----------------------------------------------------------------------------------------------
  const misses: BaseBuildOut['misses'] = [];
  const put = (kind: string, x: number, z: number, rot: number, o: Parameters<OutdoorProps['place']>[4] & {role: string}) => {
    const p = op.place(kind, x, z, rot, o);
    if (!p) misses.push({kind, role: o.role, x: r3(x), z: r3(z), why: op.why});
    return p;
  };
  const runs: SurfaceBase['runs'] = [];
  const breaches: SurfaceBase['breaches'] = [];
  const Fw = F.Fw, Fd = F.Fd, gc = F.gc, half = BASE_FENCE.gate / 2;
  const segW = (k: 'srHesco' | 'srChainFence') => (k === 'srHesco' ? 2.1 : 3.0) / CELL;
  // the sections of ONE barrier row (fence, sandbags, jersey barriers) stand a few cm apart, meeting inside a 0.5 m cell: each may share
  // the cells its own row's earlier sections took (never another row's / prop's)
  const own = new Uint8Array(g.w * g.h);
  const line = (kind: string, pts: readonly {x: number; z: number}[], rot: number, o: {role: string; variant?: number; ignoreReserve?: boolean}) => {
    const mine: number[] = [];
    for (const p of pts) {
      const pp = put(kind, p.x, p.z, rot, {...o, floorTol: 0.2, over: own});
      if (!pp) continue;
      const [x0, y0, x1, y1] = cellsOfBox(pp.x, pp.z, pp.hx, pp.hz);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = g.idx(x, y); if (!own[i]) { own[i] = 1; mine.push(i); } }
    }
    for (const i of mine) own[i] = 0;
  };
  /** A straight fence row along a (front / back) or d (lo / hi) from t0 to t1 (cells) at depth / lateral `at`. */
  const row = (kind: 'srHesco' | 'srChainFence', loc: Loc, t0: number, t1: number, at: number, rk: SurfaceBase['runs'][number]['kind']) => {
    const len = t1 - t0, w = segW(kind);
    if (len < w) return;
    const n = Math.floor(len / w), pitch = len / n;
    const along = loc === 'front' || loc === 'back';
    const pts = Array.from({length: n}, (_, k) => { const t = t0 + pitch * (k + 0.5); return along ? F.world(t, at) : F.world(at, t); });
    line(kind, pts, FACE_ROT[F.side(loc)], {role: 'base-fence', ignoreReserve: true}); // (the perimeter is continuous: no doorway front cuts it)
    const a = along ? F.world(t0, loc === 'front' ? 0 : Fd) : F.world(loc === 'lo' ? 0 : Fw, t0);
    const b = along ? F.world(t1, loc === 'front' ? 0 : Fd) : F.world(loc === 'lo' ? 0 : Fw, t1);
    runs.push({x0: a.x, z0: a.z, x1: b.x, z1: b.z, kind: rk});
  };
  // the on-foot breaches: 1-2 gaps in the chain runs (sides / back), away from the corners
  const br = rng.fork('breaches');
  const nb = br.int(BASE_FENCE.breaches[0], BASE_FENCE.breaches[1]);
  const bSides = br.shuffle(['lo', 'hi', 'back'] as Loc[]).slice(0, nb);
  const gaps = new Map<Loc, number>();
  for (const s of bSides) {
    const L = s === 'back' ? Fw : Fd;
    gaps.set(s, Math.round(br.range(0.3, 0.7) * L));
  }
  const chainRun = (loc: Loc, t0: number, t1: number, at: number) => {
    const gp = gaps.get(loc);
    if (gp === undefined) { row('srChainFence', loc, t0, t1, at, 'chain'); return; }
    const g0 = gp - BASE_FENCE.breach / 2, g1 = gp + BASE_FENCE.breach / 2;
    row('srChainFence', loc, t0, g0, at, 'chain');
    row('srChainFence', loc, g1, t1, at, 'chain');
    const p = loc === 'back' ? F.world(gp, Fd) : F.world(loc === 'lo' ? 0 : Fw, gp);
    breaches.push({x: p.x, z: p.z, side: F.side(loc), width: BASE_FENCE.breach * CELL});
  };
  const sideFrom = BASE_FENCE.sideFrom, chainIn = BASE_FENCE.chainIn;
  row('srHesco', 'front', 0, gc - half, BASE_FENCE.hescoIn, 'hesco');
  row('srHesco', 'front', gc + half, Fw, BASE_FENCE.hescoIn, 'hesco');
  chainRun('back', 0, Fw, Fd - chainIn);
  chainRun('lo', sideFrom, Fd - 1, chainIn);
  chainRun('hi', sideFrom, Fd - 1, Fw - chainIn);
  // corner watchtowers (their ladders on the back face: the front faces out of the compound's front / back)
  const T = BASE_FENCE.tower;
  const towers: {a: number; d: number}[] = [{a: T, d: T}, {a: Fw - T, d: T}, {a: T, d: Fd - T}, {a: Fw - T, d: Fd - T}];
  const zones: SurfaceBaseZone[] = [];
  towers.forEach((t, k) => {
    const p = F.world(t.a, t.d);
    put('srWatchtower', p.x, p.z, FACE_ROT[F.side(t.d < Fd / 2 ? 'front' : 'back')], {role: 'base-tower', floorTol: 0.2});
    zones.push({id: `tower-${k}`, role: 'tower', name: `Watchtower ${k + 1}`, rect: toM(F.rect(t.a - 3.2, t.a + 3.2, t.d - 3.2, t.d + 3.2))});
  });
  // the gate: the boom post at the opening's lo edge (its arm toward the hi side: raised or snapped), the guard booth behind it, sandbags
  const gr = rng.fork('gate');
  const post = F.world(gc - half - 0.6, 3.6);
  put('srBoomGate', post.x, post.z, ROT_X[F.side('hi')], {role: 'base-gate', variant: gr.chance(0.6) ? SR_BOOM_RAISED : SR_BOOM_BROKEN, floorTol: 0.2});
  const booth = F.world(gc - half - 5, 9);
  put('srGuardBooth', booth.x, booth.z, FACE_ROT[F.side('hi')], {role: 'base-gate', floorTol: 0.2});
  // the gate's sandbag fighting positions either side of the drive (a row of three on the booth's side, two on the gatehouse's)
  line('srSandbagWall', [0, 1, 2].map(k => F.world(gc - half - 20 + k * 3.3, 5)), FACE_ROT[F.side('front')], {role: 'base-gate'});
  line('srSandbagWall', [0, 1].map(k => F.world(gc + half + 3 + k * 3.3, 5)), FACE_ROT[F.side('front')], {role: 'base-gate'});
  // the jersey chicane on the road's last 25 m (staggered rows from alternate kerbs: a slow weave, a >= 10 m lane past every row)
  const [ra0, ra1] = F.road, rw = ra1 - ra0;
  const first = gr.chance(0.5);
  [-12, -30, -48].forEach((d, k) => {
    const fromLo = (k % 2 === 0) === first;
    const n = Math.max(1, Math.floor((rw * 0.42) / 4.1));
    line('srJerseyBarrier', Array.from({length: n}, (_, j) => F.world(fromLo ? ra0 + 2.2 + j * 4.1 : ra1 - 2.2 - j * 4.1, d)), ROT_X[F.side('hi')], {role: 'base-chicane'});
  });
  // concertina along the outside of the front HESCO (off the road corridor: verges included)
  const sw = site.avenue.sw + 4;
  const wire = (t0: number, t1: number) => {
    const w = 3.0 / CELL;
    for (let t = t0 + w / 2; t + w / 2 <= t1; t += w) { const p = F.world(t, -BASE_FENCE.concertinaOut); put('srConcertina', p.x, p.z, FACE_ROT[F.side('front')], {role: 'base-wire', floorTol: 0.2}); }
  };
  wire(2, ra0 - sw);
  wire(ra1 + sw, Fw - 2);
  // --- the motor pool: the fuel point and the parked vehicles (existing wreck kinds), off the loading lane ----------------------------
  const mp = rng.fork('motor-pool');
  const fuel = P.fuel;
  const fp = F.world(gc + (fuel.a[0] + fuel.a[1]) / 2, fuel.d[0] + 12);
  put('srWreckArmyTruck', fp.x, fp.z, ROT_X[F.side('hi')], {role: 'base-fuel', floorTol: 0.2});
  for (const [da, dd, kind] of [[-8, 22, 'waterPumpSkid'], [4, 22, 'portableGenerator'], [-10, 4, 'srTrafficCone'], [0, 4, 'srTrafficCone'], [10, 4, 'srTrafficCone']] as const) {
    const p = F.world(gc + (fuel.a[0] + fuel.a[1]) / 2 + da, fuel.d[0] + dd);
    put(kind, p.x, p.z, FACE_ROT[F.side('front')], {role: 'base-fuel', floorTol: 0.2});
  }
  line('srJerseyBarrier', [0, 1, 2].map(k => F.world(gc + fuel.a[1] + 3, fuel.d[0] + 6 + k * 4.1)), ROT_X[F.side('front')], {role: 'base-fuel'});
  const bays: readonly string[] = mp.shuffle(['srWreckArmyTruck', 'srWreckArmyTruck', 'srWreckSuv', 'srWreckSedanRust', 'srWreckSuv']);
  bays.forEach((kind, k) => {
    const p = F.world(gc - 104 + k * 13, 66 + mp.int(-2, 2));
    put(kind, p.x, p.z, ROT_X[F.side(mp.chance(0.5) ? 'front' : 'back')], {role: 'base-parked', floorTol: 0.2});
  });
  // the vehicle park behind: two rows of wrecks nose-out
  const vp = P.lots[3];
  const park: string[] = mp.shuffle(['srWreckArmyTruck', 'srWreckArmyTruck', 'srWreckArmyTruck', 'srWreckSuv', 'srWreckSuv', 'srWreckSedanStripped', 'srWreckSedanBurnt', 'srWreckCar']);
  park.forEach((kind, k) => {
    const rowD = k < 4 ? vp.d[0] + 18 : vp.d[1] - 18;
    const p = F.world(gc + vp.a[0] + 10 + (k % 4) * 18, rowD);
    put(kind, p.x, p.z, ROT_X[F.side(k < 4 ? 'front' : 'back')], {role: 'base-parked', floorTol: 0.2});
  });
  // --- the parade ground's flagpole, the helipad's windsock -------------------------------------------------------------------------
  const flag = F.world(gc, P.lots[1].d[1] - 6);
  put('srFlagpole', flag.x, flag.z, ROT_X[F.side('hi')], {role: 'base-parade', floorTol: 0.2});
  const hp = P.lots[2];
  const sock = F.world(gc + hp.a[1] - 3, hp.d[0] + 3);
  put('srWindsock', sock.x, sock.z, ROT_X[F.side('hi')], {role: 'base-helipad', floorTol: 0.2});
  const pad = F.world(gc + (hp.a[0] + hp.a[1]) / 2, (hp.d[0] + hp.d[1]) / 2);
  // --- (auth-recovery continuation, lane KIT) the Meshy wrecks: the crashed helicopter BESIDE the pad (off its 20 m square: the pad stays
  // readable) and one or two wrecked utility trucks continuing the motor pool's bay row (off the drive, the loading lane / box and every
  // dolly route). Each on its own stream, placed after every other prop (no earlier stream draws move); the first slot that fits wins.
  const heli = rng.fork('heli-wreck');
  const nose = heli.chance(0.5), padA = gc + (hp.a[0] + hp.a[1]) / 2, padD = (hp.d[0] + hp.d[1]) / 2, padHalf = 20 / CELL / 2;
  const heliOff = padHalf + SURFACE_PROP_DEFS.srHeliWreck.d / CELL / 2 + 0.6; // the wreck's half depth (its blades) + a little clearance
  const heliSlots = heli.shuffle([
    {at: F.world(padA, padD + heliOff), rot: ROT_X[F.side(nose ? 'hi' : 'lo')]}, // beyond the pad, lengthwise along a
    {at: F.world(padA + heliOff, padD), rot: ROT_X[F.side(nose ? 'front' : 'back')]}, // beside it (hi), lengthwise along d
    {at: F.world(padA - heliOff, padD), rot: ROT_X[F.side(nose ? 'front' : 'back')]}, // beside it (lo)
  ]);
  const firstFit = (kind: string, slots: readonly {at: {x: number; z: number}; rot: number}[], role: string, n = 1) => {
    let placed = 0;
    for (const s of slots) if (placed < n && op.fits(kind, s.at.x, s.at.z, s.rot, {floorTol: 0.2}) !== null && put(kind, s.at.x, s.at.z, s.rot, {role, floorTol: 0.2})) placed++;
    if (!placed && slots.length) put(kind, slots[0].at.x, slots[0].at.z, slots[0].rot, {role, floorTol: 0.2}); // (records the miss)
  };
  firstFit('srHeliWreck', heliSlots, 'base-helipad');
  const hv = rng.fork('utility-truck-wreck');
  const hvSlots = hv.shuffle([
    {at: F.world(gc - 104 + 5 * 13, 66 + hv.int(-2, 2)), rot: ROT_X[F.side(hv.chance(0.5) ? 'front' : 'back')]}, // the bay row's next two bays
    {at: F.world(gc - 104 + 6 * 13, 66 + hv.int(-2, 2)), rot: ROT_X[F.side(hv.chance(0.5) ? 'front' : 'back')]},
    {at: F.world(gc - 70 + hv.int(-4, 4), 34), rot: ROT_X[F.side(hv.chance(0.5) ? 'lo' : 'hi')]}, // abandoned across the open hardstand
  ]);
  firstFit('srWreckHumvee', hvSlots, 'base-parked', hv.int(1, 2));
  // --- enemies: the interiors' + inside-fence patrols (armored 10-18 in all), a few ordinary -------------------------------------------
  const zombies: ZombieSpawn[] = [...inner.zombies];
  const armored: number[] = [];
  const finds: number[] = [];
  const crates: SurfaceBase['crates'] = [];
  const pending: string[] = [];
  for (const b of plans) {
    const q = inner.plans.get(b.id);
    const fb = q?.features?.base as BasePlanFeatures | undefined;
    if (!q || !fb) continue;
    for (const i of fb.finds) finds.push(c.pickups0 + q.pickups + i);
    for (const i of fb.armored) armored.push(c.zombies0 + q.zombies + i);
    crates.push(...fb.crates);
    pending.push(...fb.pending);
  }
  const er = rng.fork('patrols');
  const target = er.int(Math.max(BASE_FENCE.armored[0], armored.length + BASE_FENCE.outdoorArmored), BASE_FENCE.armored[1]);
  const nArm = Math.max(0, target - armored.length), nPlain = er.int(BASE_FENCE.plain[0], BASE_FENCE.plain[1]);
  const inside = new Set(baseAreas);
  const spots: {x: number; z: number}[] = zombies.filter(z => !z.level).map(z => ({x: z.x, z: z.z}));
  const free = (): ZombieSpawn | null => {
    for (let t = 0; t < 80; t++) {
      const a = er.range(12, Fw - 12), d = er.range(12, Fd - 12);
      const p = F.xy(a, d), x = Math.floor(p.x), y = Math.floor(p.y);
      if (!g.inBounds(x, y)) continue;
      const i = g.idx(x, y);
      let ok = g.cells[i] === FLOOR && inside.has(g.area[i]) && g.rampIdx[i] < 0;
      for (let oy = -1; oy <= 1 && ok; oy++) for (let ox = -1; ox <= 1; ox++) if (!g.walkable(x + ox, y + oy) || g.blocked[g.idx(x + ox, y + oy)]) { ok = false; break; }
      if (!ok) continue;
      const wx = r3((x + 0.5) * CELL), wz = r3((y + 0.5) * CELL);
      if (spots.some(s => Math.hypot(s.x - wx, s.z - wz) < BASE_FENCE.patrolGap)) continue;
      spots.push({x: wx, z: wz});
      return {x: wx, z: wz, yaw: r3(er.range(-Math.PI, Math.PI)), type: er.chance(0.3) ? 'coated' : 'shambler', area: g.area[i], y: r3(g.floor[i])};
    }
    return null;
  };
  for (let k = 0; k < nArm; k++) { const z = free(); if (!z) continue; armored.push(c.zombies0 + zombies.length); zombies.push({...z, armored: true}); }
  for (let k = 0; k < nPlain; k++) { const z = free(); if (z) zombies.push(z); }
  // --- zones, notes, spawn zones, the record -----------------------------------------------------------------------------------------
  P.buildings.forEach((s, k) => zones.push({id: s.key, role: s.role, name: s.name, rect: toM(bRects[k]), building: plans[k].id}));
  for (const L of P.lots) zones.push({id: L.key, role: L.role ?? 'parade', name: L.name, rect: toM(F.rect(gc + L.a[0], gc + L.a[1], L.d[0], L.d[1]))});
  zones.push({id: 'fuel', role: 'fuel', name: 'Fuel point', rect: toM(F.rect(gc + fuel.a[0], gc + fuel.a[1], fuel.d[0], fuel.d[1]))});
  const lp = F.world(gc + P.loading.a, P.loading.d);
  const loading: SPose = {x: lp.x, z: lp.z, yaw: YAW[F.side('front')], level: 0, y: 0};
  const gateP = F.world(gc, 0);
  const gate = {x: gateP.x, z: gateP.z, side: F.side('front'), width: BASE_FENCE.gate * CELL};
  const doorOf = (id: number) => { const e = c.rec[id].entrances.find(q => q.door !== 'boarded') ?? c.rec[id].entrances[0]; return e ? {x: e.x, z: e.z} : null; };
  const arm = plans.find(b => b.programme === 'base-armory')!;
  const notes: SurfaceNote[] = [
    {x: gateP.x, z: gateP.z, text: `${nm.name}: military base, restricted`, kind: 'hazard'},
    {...(doorOf(arm.id) ?? lp), text: 'Armory: weapons and ammunition', kind: 'supply'},
    {x: lp.x, z: lp.z, text: 'Motor pool: the truck can load here', kind: 'route'},
    {...F.world(gc, (P.lots[1].d[0] + P.lots[1].d[1]) / 2), text: 'Armored soldiers inside the fence', kind: 'enemy'},
  ];
  // ordinary ambient spawn zones only (the runtime spawner never makes armored soldiers): the road, the open ground inside
  const rm = toM(site.road);
  const spawnZones: (SRect & {weight: number})[] = [{...rm, weight: r3(Math.max(rm.x1 - rm.x0, rm.z1 - rm.z0))}];
  for (const L of [P.lots[1], P.lots[3]]) { const m = toM(F.rect(gc + L.a[0], gc + L.a[1], L.d[0], L.d[1])); spawnZones.push({...m, weight: r3(Math.max(m.x1 - m.x0, m.z1 - m.z0) * 0.5)}); }
  const base: SurfaceBase = {
    name: nm.name, side: site.side, fence: toM(site.fence), areas: baseAreas, runs, gate, breaches, road: [roadId], zones, loading, finds, armored, crates,
    helipad: {x: pad.x, z: pad.z, size: 20, yaw: YAW[F.side('front')]},
  };
  return {
    base, street: road.street, plans, lots, apron, pickups: inner.pickups, zombies, lights: inner.lights, signs: inner.signs, windows: inner.windows, links: inner.links,
    spawnZones, notes, enemies: inner.enemies, pending, ms: inner.ms, misses,
  };
}
