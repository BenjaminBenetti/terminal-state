// Task studio-station-city-level-20261128-205735-01 (lane ARCH): THE GRAND TERMINAL's ARCHITECTURE — the builder's arch for a terminal
// layout (layout.terminal; null on every other level), wired into world/builder.ts like the Mall / Reactor / Skyways arches:
//  - CEILINGS: none under the canopy (the hall band's vault line, the bridges' and the plaza's open tops, the Sky Walk's), none over the
//    Hill Court's void (its glass lantern) and none on the open-sky roof / farm bands (ceilKey false);
//  - GABLES: the hall's two end walls stand as a concrete base to GABLE.baseY (remapFaces clips the band's end faces there); above it the
//    glazed curtain wall (world/terminalCanopy.ts buildGables). The ride gates' headwalls stop at the base too (builder: gateFaceTop);
//    the other bed ends are closed by steel shutters (no black void planes on this level: ownsBedEnd);
//  - THE CANOPY (world/terminalCanopy.ts): arched truss rows, purlins, striped decking / glazing, seeded missing panels / panes;
//  - GLASS BALUSTRADES on every flat railing run (gallery faces, bridge edges, the plaza well, court balconies, roof / farm edges:
//    ownsRail) — the collision rails stay exactly as generated, only their look is the arch's;
//  - THE SKY WALK's render-only glazed tube (glass walls, a shallow glass ridge roof on white portal frames) and THE HILL COURT's glass
//    lantern over its void (curb lining, clerestory, hipped glass roof);
//  - the EXTERIOR (world/terminalExterior.ts): the sky dome, ground, the buildings' outer shells, the south roof, the ruined skyline;
//  - the LEVEL CULLER's options: the hall, the court void and the roof-stair wells as atrium tiles, slab / storey occlusion with the
//    lantern's volume see-through (the glass over solid grid columns).
// Materials (world/terminalMaterials.ts): a bounded set shared per WorldMaterials (unlit roof / rail glass at constant opacity, white /
// dark painted steel, the deck soffit, stainless, the outdoor-lit finish, the sky) + one unlit material per skyline model texture.

import * as THREE from 'three';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import type {Area, StationLayout} from '../gen/station';
import type {TerminalInfo, TerminalRect} from '../gen/terminal/terminalTypes';
import {CELL, FLOOR, VOID} from '../gen/grid';
import type {Level, RailRun} from '../gen/levels';
import type {BuildSteps} from '../core/pacedBuild';
import type {WorldMaterials} from './materials';
import {cellCeil, type BuiltFace} from './levelGeometry';
import type {SeeRect} from './levelCulling';
import {CANOPY_DIM, GABLE, buildCanopy, buildGables, canopyPlan, facetSkinY, skinY, type CanopyPlan, type CanopyStats, type GableStats} from './terminalCanopy';
import {TERMINAL_ORDER, terminalMaterials, type TerminalMaterials} from './terminalMaterials';
import {TMesh, TMeshSet} from './terminalMesh';
import {buildTerminalExterior, type ExteriorStats} from './terminalExterior';
import {terminalArchMaterial, type TerminalArchLook} from './terminalArchTextures';
import type {TerminalSurfaceKey} from '../assets/terminalTextures.generated';

/** Balustrade / tube / lantern dimensions (m). */
export const TERMINAL_GLASS = {
  /** Balustrade: glass panel length, the shoe channel (w x h), the cap rail section, the glass's top under the cap. */
  panel: 1.5, gap: 0.012, shoeW: 0.08, shoeH: 0.1, cap: 0.06, under: 0.05,
  /** Rail chunk along x (m). */
  chunk: 48,
  /** Sky Walk tube: wall height over the deck, ridge rise over the walls, frame spacing, inner handrail height. */
  tubeWall: 3.2, tubeRise: 0.7, tubeFrame: 3.2, tubeRail: 0.95,
  /** Court lantern: clerestory height over the curb, hip roof rise, mullion spacing, curb coping width / height. */
  clerestory: 1.2, hip: 2.2, mullion: 1.6, coping: 0.5, copingH: 0.12,
  /** Bed-end shutters: half width around a track, height over the bed. */
  shutterHalf: 2.1, shutterH: 4.8,
} as const;

export interface TerminalArchStats {
  canopy: CanopyStats; gables: GableStats; exterior: ExteriorStats | null;
  balustradeRuns: number; balustradeM: number; tubeFrames: number; lanternPanes: number; shutters: number;
  meshes: number; triangles: number;
}

const rectHas = (r: TerminalRect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

/** A band ceiling at / above this is an open-sky band (the roof / farm: gen/terminal SKY_TOP 60). */
const SKY_TOP_MIN = 55;

/** The arch's finish keys: `terminal-<set>` (lane ART's sets, world/terminalArchTextures.ts). */
const KEY = 'terminal-';
const DECK_SOFFIT = KEY + 'deckSteel';
/** How each set is drawn (floors world-mapped; the canopy soffit lifted a little: the set's painted steel is very dark). */
const FINISH_LOOK: Partial<Record<TerminalSurfaceKey, TerminalArchLook>> = {
  terrazzo: {role: 'floor', reflect: 'gloss', grime: [0.22, 0.5], macro: 0.12},
  paver: {role: 'floor', reflect: 'none', grime: [0.3, 0.5], macro: 0.18},
  tactileLine: {role: 'floor', reflect: 'none', grime: [0.35, 0.5], tint: [0.88, 0.88, 0.88]},
  gravel: {role: 'floor', reflect: 'none', macro: 0.2},
  decking: {role: 'floor', reflect: 'none', grime: [0.2, 0.5], macro: 0.15},
  soil: {role: 'floor', reflect: 'none', macro: 0.25},
  deckSteel: {role: 'ceiling', reflect: 'none', tint: [1.8, 1.8, 1.8], macro: 0.15},
};

export class TerminalArch {
  readonly info: TerminalInfo;
  readonly plan: CanopyPlan;
  /** Level culler atrium tiles: the hall, the court void, the roof-stair wells. */
  readonly atrium: Uint8Array;
  /** The ride gates' headwalls stop here (the gables' concrete base). */
  readonly gateFaceTop = GABLE.baseY;
  stats: TerminalArchStats | null = null;
  private readonly M: TerminalMaterials;
  private readonly W: number;
  /** Area id -> its floor set; the platform areas. */
  private readonly floorOf = new Map<number, TerminalSurfaceKey>();
  private readonly platforms = new Set<number>();

  private constructor(readonly layout: StationLayout, readonly mats: WorldMaterials, readonly levels: readonly Level[]) {
    this.info = layout.terminal!;
    this.plan = canopyPlan(layout)!;
    this.M = terminalMaterials(mats);
    this.W = layout.grid.w;
    this.atrium = terminalAtrium(layout);
    const T = this.info, P = T.places, put = (ids: readonly number[], set: TerminalSurfaceKey) => { for (const a of ids) if (a >= 0) this.floorOf.set(a, set); };
    put(P.roof.garden, 'gravel'); put(P.roof.rill, 'paver'); put(P.roof.deck, 'decking'); put([P.roof.greenhouse], 'paver'); put([P.roof.farm], 'soil');
    put([P.concourses.north, P.concourses.south, ...P.galleries.north, ...P.galleries.south, P.court.floor, ...P.court.balconies, P.bellCourt, ...T.bridges.flatMap(b => b.areas)], 'terrazzo');
    for (const [id, a] of layout.areas.entries()) if (a?.type === 'platform') { this.platforms.add(id); this.floorOf.set(id, 'paver'); }
  }

  /** The arch of a terminal layout (null: not a terminal). */
  static for(layout: StationLayout, mats: WorldMaterials, levels: readonly Level[]): TerminalArch | null {
    if (!layout.terminal || !canopyPlan(layout)) return null;
    return new TerminalArch(layout, mats, levels);
  }

  // --- finishes: lane ART's Codex surface sets on the floors by place (FLOOR_OF) and the canopy's soffit; walls keep the station's ---
  scale(key: string): {u: number; v: number} | undefined { return key.startsWith(KEY) ? {u: 1, v: 1} : undefined; } // world-mapped at each set's span (UVs unused)
  material(key: string): THREE.Material | undefined {
    if (!key.startsWith(KEY)) return undefined;
    const set = key.slice(KEY.length) as TerminalSurfaceKey, look = FINISH_LOOK[set];
    return look ? terminalArchMaterial(this.mats, set, key, look) : undefined;
  }
  meshName(_key: string): string | undefined { return undefined; }
  /** The floor finish of storey L's cell i: the place's set (roof gravel / paver / decking / soil, public terrazzo, platform pavers with a tactile line). */
  floorKey(L: number, i: number): string | null {
    const g = this.levels[L]?.grid;
    if (!g) return null;
    const set = this.floorOf.get(g.area[i]);
    if (!set) return null;
    if (set === 'paver' && this.platforms.has(g.area[i]) && this.tactile(g, i)) return KEY + 'tactileLine';
    return KEY + set;
  }
  /** A platform cell one cell in from the bed edge (the tactile warning line), on storey 0's grid. */
  private tactile(g: Level['grid'], i: number): boolean {
    const W = this.W, edge = (j: number) => j >= W && j < W * (g.h - 1) && g.cells[j] === FLOOR && (g.cells[j - W] === VOID || g.cells[j + W] === VOID);
    if (edge(i)) return false;
    return (i >= W && edge(i - W)) || (i + W < W * g.h && edge(i + W));
  }
  doorCeilKey(_L: number, _a: Area | undefined, _b: Area | undefined): string | null { return null; }
  doorTrimKey(_level: number, _a: Area | undefined): string | null { return null; }

  /**
   * No ceiling (false) under the canopy (a band ceiling inside the hall at / above the springing line: the hall's vault, the bridges'
   * / plaza's / Sky Walk's open tops), over the court void (its lantern) and on the open-sky bands; null elsewhere (the station rule).
   */
  ceilKey(_L: number, _areaId: number, i?: number, y?: number): string | false | null {
    if (y === undefined) return null;
    if (y >= SKY_TOP_MIN) return false;
    if (i === undefined) return null;
    const x = (i % this.W + 0.5) * CELL, z = (Math.floor(i / this.W) + 0.5) * CELL, h = this.info.hall;
    if (y >= h.springY - 0.6 && x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1) return false;
    if (y >= h.springY - 0.5 && rectHas(this.info.places.court.void, x, z)) return false;
    return null;
  }

  /**
   * The hall's gable end faces: a concrete base to GABLE.baseY, nothing above (the glazed curtain wall stands there). Inside the hall,
   * the band's wall faces that lie wholly over the canopy skin (the stepped vault ceiling's risers, the trench bands' flat tops) drop:
   * they would stand through the roof (seen from the terraces) and over the glass strips.
   */
  remapFaces<F extends BuiltFace>(faces: F[]): F[] {
    const h = this.info.hall, top = GABLE.baseY, out: F[] = [];
    for (const f of faces) {
      const alongX = Math.abs(f.z0 - f.z1) < 1e-9;
      const zm = (f.z0 + f.z1) / 2;
      const gable = !alongX && !f.slope && zm > h.z0 && zm < h.z1 && ((Math.abs(f.x0 - h.gableW) < 1e-3 && f.nx > 0) || (Math.abs(f.x0 - h.gableE) < 1e-3 && f.nx < 0));
      if (!gable) { if (!this.overCanopy(f)) out.push(f); continue; }
      if (f.y0 >= top - 0.02) continue;
      out.push({...f, finish: 'concrete', y1: Math.min(f.y1, top), openings: f.openings.map(o => ({...o, top: Math.min(o.top, top)}))});
    }
    return out;
  }

  /** A face strictly inside the hall whose bottom is at / over the drawn canopy skin at its lowest point (the springing side). */
  private overCanopy(f: BuiltFace): boolean {
    const h = this.info.hall, xm = (f.x0 + f.x1) / 2, zm = (f.z0 + f.z1) / 2;
    const y0 = f.slope ? Math.min(f.y0, f.slope.b0, f.slope.b1) : f.y0; // (a sloped face's bottom edge: its lower end)
    if (y0 < h.springY - 0.6 || xm <= h.x0 + 1e-3 || xm >= h.x1 - 1e-3 || zm <= h.z0 + 1e-3 || zm >= h.z1 - 1e-3) return false;
    const s = Math.min(facetSkinY(this.plan, Math.max(h.z0, Math.min(f.z0, f.z1))), facetSkinY(this.plan, Math.min(h.z1, Math.max(f.z0, f.z1))));
    return y0 >= s - 0.3;
  }

  /** The drawn canopy soffit over (x, z) at its lower side within `r` m in z (+Infinity outside the hall). */
  private soffitAt(x: number, z: number, r = 0): number {
    const h = this.info.hall;
    if (x <= h.x0 || x >= h.x1 || z <= h.z0 || z >= h.z1) return Infinity;
    return Math.min(facetSkinY(this.plan, Math.max(h.z0, z - r)), facetSkinY(this.plan, Math.min(h.z1, z + r))) - 0.02;
  }

  /**
   * The station columns end at the ceiling over them: a bridge's / the plaza's deck (they carry it, never stand through it) or the
   * canopy's drawn soffit (never through the roof). Columns elsewhere are unchanged.
   */
  clipColumns<P extends {x: number; y: number; z: number; h: number}>(list: readonly P[]): P[] {
    return list.map(p => {
      const top = Math.min(this.rodTop(p.x, p.y + 0.1, p.z, p.y + p.h), this.soffitAt(p.x, p.z, 0.35));
      return p.y + p.h > top && top > p.y + 1 ? {...p, h: top - p.y} : p;
    });
  }

  /**
   * A hanging sign's drop-rod top at (x, z) for a sign at height y (the builder's area ceiling `ceil`): the cell ceiling the sign hangs
   * in (a bridge deck over a platform, not the hall's), never over the canopy soffit.
   */
  rodTop(x: number, y: number, z: number, ceil: number): number {
    const i = Math.floor(z / CELL) * this.W + Math.floor(x / CELL);
    let top = ceil;
    for (const lv of this.levels) {
      const g = lv.grid;
      if (i < 0 || i >= g.cells.length || g.cells[i] !== FLOOR) continue;
      const f = g.floorOf(i), c = cellCeil(g, i);
      if (f <= y + 0.05 && c > y) { top = Math.min(top, c); break; }
    }
    return Math.min(top, this.soffitAt(x, z));
  }

  /** Flat railing runs are drawn as the arch's glass balustrades (the Sky Walk's as its tube walls); sloped / parapet runs stay the builder's. */
  ownsRail(r: RailRun): boolean {
    if ((r as {hidden?: boolean}).hidden || r.kind === 'parapet') return false;
    return Math.abs(r.y1 - r.y0) < 0.05 && Math.hypot(r.x1 - r.x0, r.z1 - r.z0) > 0.05;
  }

  /** A bed end of trench `ti` standing in a gable (all of them on this level): no black void plane (a gate or a shutter closes it). */
  ownsBedEnd(ti: number, end: 'x0' | 'x1'): boolean {
    const t = this.layout.trenches[ti], h = this.info.hall;
    if (!t) return false;
    return end === 'x0' ? Math.abs(t.x0 - h.gableW) < 0.6 : Math.abs(t.x1 - h.gableE) < 0.6;
  }

  /** The Sky Walk bridge (null: absent). */
  private get skywalk(): TerminalInfo['bridges'][number] | null { return this.info.bridges.find(b => b.id === 'skywalk') ?? null; }

  /** The level culler's options (world/levelCulling.ts): the atrium tiles + slab / storey occlusion, the lantern's volume see-through. */
  cullerOptions(): {atrium: Uint8Array; slabs: {see: SeeRect[]; glass: never[]}} {
    const v = this.info.places.court.void, h = this.info.hall;
    const see: SeeRect[] = [{x0: v.x0, z0: v.z0, x1: v.x1, z1: v.z1, y0: h.springY, y1: h.springY + 12}];
    return {atrium: this.atrium, slabs: {see, glass: []}};
  }

  /**
   * The canopy, gables, balustrades, Sky Walk tube, court lantern, bed-end shutters and the exterior into `group`. `gated`: the bed
   * ends a ride gate closes (`${trench}:${end}`).
   */
  *buildSteps(group: THREE.Group, rails: readonly RailRun[], models: Readonly<Record<string, GLTF | undefined>> = {}, gated: ReadonlySet<string> = new Set()): BuildSteps<TerminalArchStats> {
    const M = this.M, all = this.levels.map(l => l.id);
    let meshes = 0, triangles = 0;
    const add = (m: THREE.Mesh | null, order = 0, over = false) => {
      if (!m) return;
      if (order) m.renderOrder = order;
      if (over) { m.userData.levels = [...all]; m.userData.noOcclusion = true; }
      if (m.material === M.glassRoof || m.material === M.glassRail || (m.material as THREE.Material).transparent) m.castShadow = false;
      group.add(m);
      meshes++;
      const g = m.geometry;
      triangles += ((g.index ? g.index.count : g.attributes.position.count) / 3) * ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1);
    };
    // 1. the canopy + gables (seen over the top from every storey: every level, never occluded)
    const set = new TMeshSet();
    const canopy = buildCanopy(this.plan, set);
    yield;
    const gables = buildGables(this.plan, set);
    const partMat: Record<string, THREE.Material> = {glass: M.glassRoof, deck: this.material(DECK_SOFFIT)!, deckTop: M.outdoor, steel: M.whiteSteel, bars: M.darkSteel};
    for (const {part, chunk, m} of set.map.values()) add(m.mesh(partMat[part], `terminal-canopy-${part}@${chunk}`, {}), part === 'glass' ? TERMINAL_ORDER.glass : 0, true);
    yield;
    // 2. balustrades
    const bal = this.buildBalustrades(rails);
    for (const m of bal.meshes) add(m.mesh, m.order);
    yield;
    // 3. the Sky Walk tube
    const tube = this.buildSkyWalk();
    for (const m of tube.meshes) add(m.mesh, m.order);
    // 4. the court lantern
    const lantern = this.buildLantern();
    for (const m of lantern.meshes) add(m.mesh, m.order, true);
    // 5. bed-end shutters
    const shut = this.buildShutters(gated);
    for (const m of shut.meshes) add(m);
    yield;
    // 6. the exterior
    let exterior: ExteriorStats | null = null;
    try {
      exterior = buildTerminalExterior(this.layout, this.mats, models, m => add(m, 0, false), this.exteriorOptions());
    } catch (e) { console.warn('terminal exterior skipped', e); }
    this.stats = {canopy, gables, exterior, balustradeRuns: bal.runs, balustradeM: bal.metres, tubeFrames: tube.frames, lanternPanes: lantern.panes, shutters: shut.count, meshes, triangles};
    return this.stats;
  }

  /** What the exterior needs: the footprint, both buildings' roof lines, the south roof. */
  private exteriorOptions(): Parameters<typeof buildTerminalExterior>[4] {
    const T = this.info, h = T.hall;
    const rects: TerminalRect[] = [h, ...T.masses];
    const foot = {x0: Math.min(...rects.map(r => r.x0)), z0: Math.min(...rects.map(r => r.z0)), x1: Math.max(...rects.map(r => r.x1)), z1: Math.max(...rects.map(r => r.z1))};
    const sky = this.levels.find(l => l.sky)?.sky;
    const northTop = sky?.top ?? h.springY + 2;
    const S = T.masses.find(m => m.side === 'S') ?? null;
    let southY = 0;
    if (S) {
      // the south building's highest band ceiling (+ the roof slab)
      for (const L of this.levels) {
        const g = L.grid;
        for (let cy = Math.ceil(S.z0 / CELL); cy < Math.floor(S.z1 / CELL); cy++) for (let cx = Math.ceil(S.x0 / CELL); cx < Math.floor(S.x1 / CELL); cx++) {
          const i = cy * this.W + cx, c = g.cells[i];
          if ((c === FLOOR || c === VOID) && g.ceil[i] < SKY_TOP_MIN && g.ceil[i] > southY) southY = g.ceil[i];
        }
      }
    }
    const south = S && southY > 0 ? {x0: S.x0, z0: S.z0, x1: S.x1, z1: S.z1, y: southY + 0.35} : null;
    return {levels: this.levels.map(l => l.id), south, northTop, southTop: south ? south.y + 1.1 : northTop, hall: h, foot, gableBase: GABLE.baseY};
  }

  /** Glass balustrades (steel shoe, glass panels, stainless cap) on every owned run; the Sky Walk's runs are its tube walls. */
  private buildBalustrades(rails: readonly RailRun[]): {meshes: {mesh: THREE.Mesh | null; order: number}[]; runs: number; metres: number} {
    const G = TERMINAL_GLASS, M = this.M, sw = this.skywalk;
    const sets = new Map<string, {level: number; glass: TMesh; cap: TMesh; shoe: TMesh}>();
    let runs = 0, metres = 0;
    for (const r of rails) {
      if (!this.ownsRail(r)) continue;
      const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
      if (sw && r.level === sw.level && cx >= sw.x0 - 0.3 && cx <= sw.x1 + 0.3 && cz > sw.z0 && cz < sw.z1) continue; // (the tube's walls)
      const key = `${r.level}:${Math.floor(cx / G.chunk)}`;
      let s = sets.get(key);
      if (!s) sets.set(key, (s = {level: r.level, glass: new TMesh(), cap: new TMesh(), shoe: new TMesh()}));
      const len = Math.hypot(r.x1 - r.x0, r.z1 - r.z0), ux = (r.x1 - r.x0) / len, uz = (r.z1 - r.z0) / len;
      const y = (r.y0 + r.y1) / 2, top = y + (r.h ?? 1.1);
      const P = (sAt: number, yy: number) => [r.x0 + ux * sAt, yy, r.z0 + uz * sAt] as const;
      const n = [-uz, 0, ux];
      const panels = Math.max(1, Math.round(len / G.panel)), pl = len / panels;
      for (let k = 0; k < panels; k++) {
        const a = k * pl + G.gap, b = (k + 1) * pl - G.gap;
        s.glass.quad2([P(a, y + G.shoeH), P(b, y + G.shoeH), P(b, top - G.under), P(a, top - G.under)], n, [[a, 0], [b, 0], [b, 1], [a, 1]]);
      }
      s.cap.beam(P(0, top - G.cap / 2), P(len, top - G.cap / 2), G.cap, G.cap);
      s.shoe.beam(P(0, y + G.shoeH / 2), P(len, y + G.shoeH / 2), G.shoeW, G.shoeH);
      runs++;
      metres += len;
    }
    const meshes: {mesh: THREE.Mesh | null; order: number}[] = [];
    for (const [key, s] of sets) {
      meshes.push({mesh: s.glass.mesh(M.glassRail, `terminal-balustrade-glass@${key}`, {level: s.level}), order: TERMINAL_ORDER.glass});
      meshes.push({mesh: s.cap.mesh(M.stainless, `terminal-balustrade-cap@${key}`, {level: s.level}), order: 0});
      meshes.push({mesh: s.shoe.mesh(M.darkSteel, `terminal-balustrade-shoe@${key}`, {level: s.level}), order: 0});
    }
    return {meshes, runs, metres};
  }

  /** The Sky Walk's glazed tube: glass walls on the deck edges, a shallow glass ridge roof, white portal frames, inner handrails. */
  private buildSkyWalk(): {meshes: {mesh: THREE.Mesh | null; order: number}[]; frames: number} {
    const sw = this.skywalk, G = TERMINAL_GLASS, M = this.M;
    if (!sw) return {meshes: [], frames: 0};
    const glass = new TMesh(), frame = new TMesh(), rail = new TMesh();
    const y0 = sw.y, yw = y0 + G.tubeWall, xc = (sw.x0 + sw.x1) / 2, yr = yw + G.tubeRise;
    const za = sw.z0, zb = sw.z1;
    // keep the roof under the canopy's lowest truss chord over the deck (the springing ends)
    const lim = Math.min(skinY(this.plan, za + 0.05), skinY(this.plan, zb - 0.05)) - CANOPY_DIM.chordDrop - 0.3;
    const ridge = Math.min(yr, lim), eave = Math.min(yw, ridge - 0.25);
    for (const [x, nx] of [[sw.x0 + 0.04, 1], [sw.x1 - 0.04, -1]] as const) {
      glass.quad2([[x, y0 + 0.1, za], [x, y0 + 0.1, zb], [x, eave, zb], [x, eave, za]], [nx, 0, 0], [[za, 0], [zb, 0], [zb, 1], [za, 1]]);
      frame.beam([x, y0 + 0.05, za], [x, y0 + 0.05, zb], 0.1, 0.1);
      frame.beam([x, eave, za], [x, eave, zb], 0.12, 0.16);
      rail.beam([x + nx * 0.09, y0 + G.tubeRail, za], [x + nx * 0.09, y0 + G.tubeRail, zb], 0.045, 0.045);
    }
    // roof planes
    for (const [x, s] of [[sw.x0 + 0.04, 1], [sw.x1 - 0.04, -1]] as const) {
      const dx = xc - x, dy = ridge - eave, l = Math.hypot(dx, dy) || 1;
      glass.quad2([[x, eave, za], [x, eave, zb], [xc, ridge, zb], [xc, ridge, za]], [-dy / l * s, Math.abs(dx) / l, 0], [[za, 0], [zb, 0], [zb, 1], [za, 1]]);
    }
    frame.beam([xc, ridge, za], [xc, ridge, zb], 0.1, 0.12);
    // portal frames
    const nf = Math.max(2, Math.round((zb - za) / G.tubeFrame));
    for (let k = 0; k <= nf; k++) {
      const z = za + ((zb - za) * k) / nf;
      for (const x of [sw.x0 + 0.04, sw.x1 - 0.04]) {
        frame.beam([x, y0, z], [x, eave, z], 0.09, 0.16);
        frame.beam([x, eave, z], [xc, ridge, z], 0.09, 0.14);
      }
    }
    return {meshes: [
      {mesh: glass.mesh(M.glassRail, 'terminal-skywalk-glass', {level: sw.level}), order: TERMINAL_ORDER.glass},
      {mesh: frame.mesh(M.whiteSteel, 'terminal-skywalk-frame', {level: sw.level}), order: 0},
      {mesh: rail.mesh(M.stainless, 'terminal-skywalk-rail', {level: sw.level}), order: 0},
    ], frames: nf + 1};
  }

  /** The Hill Court's glass lantern over its void: curb lining, coping, clerestory, a hipped glass roof on white frames. */
  private buildLantern(): {meshes: {mesh: THREE.Mesh | null; order: number}[]; panes: number} {
    const v = this.info.places.court.void, G = TERMINAL_GLASS, M = this.M;
    if (!(v.x1 - v.x0 > 1 && v.z1 - v.z0 > 1)) return {meshes: [], panes: 0};
    // the void band's top and the upstand's top round it (the roof storey's parapet line)
    const ci = Math.floor((v.z0 + v.z1) / 2 / CELL) * this.W + Math.floor((v.x0 + v.x1) / 2 / CELL);
    let voidTop = 0;
    for (const L of this.levels) { const g = L.grid, c = g.cells[ci]; if ((c === FLOOR || c === VOID) && g.ceil[ci] < SKY_TOP_MIN) voidTop = Math.max(voidTop, g.ceil[ci]); }
    if (!(voidTop > 0)) return {meshes: [], panes: 0};
    const sky = this.levels.find(l => l.sky)?.sky;
    const curb = Math.max(voidTop + 0.3, sky?.top ?? voidTop + 1.45);
    const glass = new TMesh(), frame = new TMesh(), lining = new TMesh();
    lining.color = [0.62, 0.61, 0.58];
    frame.color = [0.8, 0.8, 0.78];
    const {x0, z0, x1, z1} = v, xc = (x0 + x1) / 2, zc = (z0 + z1) / 2;
    // curb lining (inside faces of the shaft) and the coping round the opening
    lining.quad([[x0, voidTop, z0], [x1, voidTop, z0], [x1, curb, z0], [x0, curb, z0]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    lining.quad([[x0, voidTop, z1], [x1, voidTop, z1], [x1, curb, z1], [x0, curb, z1]], [0, 0, -1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    lining.quad([[x0, voidTop, z0], [x0, voidTop, z1], [x0, curb, z1], [x0, curb, z0]], [1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    lining.quad([[x1, voidTop, z0], [x1, voidTop, z1], [x1, curb, z1], [x1, curb, z0]], [-1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    const c = G.coping, ch = G.copingH;
    lining.box(xc, curb + ch / 2, z0 - c / 2, x1 - x0 + 2 * c, ch, c);
    lining.box(xc, curb + ch / 2, z1 + c / 2, x1 - x0 + 2 * c, ch, c);
    lining.box(x0 - c / 2, curb + ch / 2, zc, c, ch, z1 - z0);
    lining.box(x1 + c / 2, curb + ch / 2, zc, c, ch, z1 - z0);
    // clerestory glass + mullions
    const yb = curb + ch, yt = yb + G.clerestory;
    let panes = 0;
    const side = (ax: number, az: number, bx: number, bz: number, nn: readonly number[]) => {
      const len = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.round(len / G.mullion));
      for (let q = 0; q < k; q++) {
        const ta = q / k, tb = (q + 1) / k;
        const pa = [ax + (bx - ax) * ta, az + (bz - az) * ta], pb = [ax + (bx - ax) * tb, az + (bz - az) * tb];
        glass.quad2([[pa[0], yb, pa[1]], [pb[0], yb, pb[1]], [pb[0], yt, pb[1]], [pa[0], yt, pa[1]]], nn, [[0, 0], [1, 0], [1, 1], [0, 1]]);
        frame.beam([pa[0], yb, pa[1]], [pa[0], yt, pa[1]], 0.07, 0.1);
        panes++;
      }
      frame.beam([ax, yb, az], [bx, yb, bz], 0.1, 0.1);
      frame.beam([ax, yt, az], [bx, yt, bz], 0.1, 0.1);
    };
    side(x0, z0, x1, z0, [0, 0, -1]);
    side(x1, z1, x0, z1, [0, 0, 1]);
    side(x0, z1, x0, z0, [-1, 0, 0]);
    side(x1, z0, x1, z1, [1, 0, 0]);
    // hipped roof: ridge along the longer axis
    const yr = yt + G.hip, alongZ = z1 - z0 >= x1 - x0, hw = (alongZ ? x1 - x0 : z1 - z0) / 2;
    const ra = alongZ ? [xc, yr, z0 + hw] : [x0 + hw, yr, zc], rb = alongZ ? [xc, yr, z1 - hw] : [x1 - hw, yr, zc];
    const C = {a: [x0, yt, z0], b: [x1, yt, z0], c: [x1, yt, z1], d: [x0, yt, z1]};
    const tri = (p: readonly number[], q: readonly number[], r: readonly number[]) => { glass.tri(p, q, r, true); panes++; };
    const quadR = (p: readonly number[], q: readonly number[], r: readonly number[], s: readonly number[]) => { glass.flat([p, q, r, s], [[0, 0], [1, 0], [1, 1], [0, 1]]); glass.flat([s, r, q, p], [[0, 0], [1, 0], [1, 1], [0, 1]]); panes++; };
    if (alongZ) {
      tri(C.a, C.b, ra); tri(C.c, C.d, rb);
      quadR(C.b, C.c, rb, ra); quadR(C.d, C.a, ra, rb);
    } else {
      tri(C.b, C.c, rb); tri(C.d, C.a, ra);
      quadR(C.a, C.b, rb, ra); quadR(C.c, C.d, ra, rb);
    }
    frame.beam(ra, rb, 0.12, 0.14);
    for (const [p, r] of [[C.a, ra], [C.d, alongZ ? rb : ra], [C.b, alongZ ? ra : rb], [C.c, rb]] as const) frame.beam(p, r, 0.1, 0.12);
    // rafters across the long planes
    const L = alongZ ? z1 - z0 : x1 - x0, nr = Math.max(2, Math.round(L / 2.4));
    for (let k = 1; k < nr; k++) {
      const t = k / nr;
      if (alongZ) {
        const z = z0 + (z1 - z0) * t, zr = Math.min(rb[2], Math.max(ra[2], z));
        frame.beam([x0, yt, z], [xc, yr - (Math.abs(z - zr) / hw) * G.hip, zr], 0.06, 0.09);
        frame.beam([x1, yt, z], [xc, yr - (Math.abs(z - zr) / hw) * G.hip, zr], 0.06, 0.09);
      } else {
        const x = x0 + (x1 - x0) * t, xr = Math.min(rb[0], Math.max(ra[0], x));
        frame.beam([x, yt, z0], [xr, yr - (Math.abs(x - xr) / hw) * G.hip, zc], 0.06, 0.09);
        frame.beam([x, yt, z1], [xr, yr - (Math.abs(x - xr) / hw) * G.hip, zc], 0.06, 0.09);
      }
    }
    return {meshes: [
      {mesh: glass.mesh(M.glassRoof, 'terminal-lantern-glass', {}), order: TERMINAL_ORDER.glass},
      {mesh: frame.mesh(M.outdoor, 'terminal-lantern-frame', {}), order: 0},
      {mesh: lining.mesh(M.outdoor, 'terminal-lantern-curb', {}), order: 0},
    ], panes};
  }

  /** Closed steel shutters in the bed ends no ride gate closes (one per track), a frame round each. */
  private buildShutters(gated: ReadonlySet<string>): {meshes: (THREE.Mesh | null)[]; count: number} {
    const G = TERMINAL_GLASS, M = this.M, panel = new TMesh();
    let count = 0, level = 0;
    for (const [ti, t] of this.layout.trenches.entries()) {
      for (const end of ['x0', 'x1'] as const) {
        if (!this.ownsBedEnd(ti, end) || gated.has(`${ti}:${end}`)) continue;
        const out = end === 'x1' ? 1 : -1, x = (end === 'x1' ? t.x1 : t.x0) - out * 0.06;
        for (const zc of t.tracks) {
          const y0 = t.floorY, y1 = t.floorY + G.shutterH;
          panel.box(x, (y0 + y1) / 2, zc, 0.08, y1 - y0, 2 * G.shutterHalf);
          // ribs (the roller shutter's slats) and the frame
          for (let y = y0 + 0.35; y < y1 - 0.2; y += 0.35) panel.box(x - out * 0.05, y, zc, 0.03, 0.05, 2 * G.shutterHalf - 0.1);
          for (const s of [-1, 1]) panel.box(x - out * 0.08, (y0 + y1) / 2, zc + s * (G.shutterHalf + 0.08), 0.18, y1 - y0 + 0.2, 0.18);
          panel.box(x - out * 0.08, y1 + 0.15, zc, 0.22, 0.3, 2 * G.shutterHalf + 0.34);
          count++;
        }
      }
    }
    return {meshes: [panel.mesh(M.darkSteel, 'terminal-bed-shutters', {level})], count};
  }
}

/** The culler's atrium tiles of a terminal layout: the hall, the court void and the roof-stair wells (runs up to the roof storeys). */
export function terminalAtrium(layout: StationLayout): Uint8Array {
  const T = layout.terminal!, W = layout.grid.w, H = layout.grid.h, m = new Uint8Array(W * H);
  const rect = (r: TerminalRect) => {
    for (let cy = Math.max(0, Math.floor(r.z0 / CELL)); cy < Math.min(H, Math.ceil(r.z1 / CELL)); cy++) {
      for (let cx = Math.max(0, Math.floor(r.x0 / CELL)); cx < Math.min(W, Math.ceil(r.x1 / CELL)); cx++) {
        const x = (cx + 0.5) * CELL, z = (cy + 0.5) * CELL;
        if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) m[cy * W + cx] = 1;
      }
    }
  };
  rect(T.hall);
  rect(T.places.court.void);
  const roof = Math.min(...T.terraces.map(t => t.level), Infinity);
  for (const r of T.places.runs) {
    if (!(r.upper >= roof)) continue;
    const a = layout.areas[r.area];
    if (a) rect({x0: a.x * CELL, z0: a.y * CELL, x1: (a.x + a.w) * CELL, z1: (a.y + a.h) * CELL});
  }
  return m;
}
