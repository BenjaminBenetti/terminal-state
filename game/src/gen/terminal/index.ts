// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL (LevelId 'terminal') — a fictional "terminal city" of the
// Sorakado chain, loosely inspired by the great Japanese rail-city stations (an original design: no real name, plan or art), as ONE
// continuous StationLayout: `generateTerminalLevel(ctx)`. Contract: gen/terminal/terminalTypes.ts (layout.terminal).
//
// levels[0] = the PLATFORM storey (y 0): three platforms and two two-track beds under one tall band up to the glazed canopy, the north
// and south concourses behind the side platforms (ticket-gate lines). The player's train docks at platform 1 (the north side platform).
// Upper storeys (the Gate Bridge, the Clock Plaza, the Sky Walk, the roof garden and farm) are carved by later slices of this generator.
// Deterministic from (ctx.levelSeed, ctx.startWeapon); gear is NOT placed here (the registry appends it).
//
// Pipeline (the Market's / Bunker's): frame (seeded) → carve (Kit) → crop (fixed origin) → storeys / links / apertures / ladders / rails →
// start → ONE stationDress.dress() → whole-level enemies per storey → loose supplies → weapon finds → applyLighting → finishTraversal →
// layout.terminal → enemy archetypes ONCE + family spacing → validation (retry on issues).

import {Rng, hashString} from '../../core/rng';
import {Kit} from '../stationKit';
import {deriveRails, levelDistance, registerApertures} from '../levelGen';
import {Levels, type Level, type RailRun} from '../levels';
import {applyLighting, dress} from '../stationDress';
import {finishTraversal, placeLadders} from '../traversal';
import {cropKit} from '../office/common';
import {placeOfficeEnemies, type SpawnField} from '../office/spawns';
import {placeMallSupplies} from '../mall/supplies';
import {placeWeaponFinds} from '../weaponFinds';
import {pathRails} from '../reactor/pathsGen';
import {assignEnemyArchetypes} from '../../ai/creatureSpawn';
import {applyFamilySpacing} from '../../ai/familySpacing';
import {spawnProfile, type SpawnContextId, type SpawnProfile} from '../../ai/spawnTables';
import {lootProfile, type LootProfile} from '../../items/lootTables';
import type {LevelId, SectionGenContext} from '../../levels/types';
import type {StationLayout} from '../stationTypes';
import type {TerminalInfo} from './terminalTypes';
import {CANOPY, TERMINAL_BASES, terminalCanvas, terminalFrame, terminalSeed, type TerminalFrame} from './frame';
import {carveTerminal, type TerminalCarve} from './carve';
import {terminalIssues} from './validate';
import {TERMINAL_LAYOUT_VERSION} from './layoutVersion';
import {CELL} from '../grid';
import {TERMINAL_BRAND} from './names';

export {TERMINAL_BRAND, TERMINAL_GENERIC_NAME, terminalNameOf} from './names';
export {TERMINAL_LAYOUT_LANE, TERMINAL_LAYOUT_VERSION, terminalLayoutVersionFor} from './layoutVersion';
export {TERMINAL_BASES, TERMINAL_LEVELS, terminalFrame, terminalSeed} from './frame';
export {terminalIssues} from './validate';

/** The level id (levels/registry.ts LEVELS.terminal). */
const TERMINAL_ID = 'terminal' as LevelId;

export interface TerminalGenOptions {
  loot?: LootProfile;
  spawns?: SpawnProfile;
}

/** Storey labels (HUD / map), by layout level. */
export const TERMINAL_STOREY_LABELS: readonly string[] = ['Platforms', 'Level 1 · Gate Bridge', 'Level 2 · Clock Plaza', 'Level 3 · Sky Walk', 'Roof garden', 'Roof farm'];

/** Storey label of a terminal layout level ('' when the layout is not a terminal). */
export function terminalStoreyLabel(layout: StationLayout, level: number): string {
  return layout.terminal?.storeys.find(s => s.level === level)?.label ?? '';
}

/** Spawn context of a storey: the platform storey 'station', the bridge storeys 'floor', the open-sky roofs 'roof'. */
export function terminalSpawnContext(level: number): SpawnContextId {
  return level === 0 ? 'station' : level <= 3 ? 'floor' : 'roof';
}

/** Generation attempts before the last generated layout is returned with its issues. */
const ATTEMPTS = 8;
/** Validation issues of rejected attempts (QA / tests). */
export const TERMINAL_REJECTS = new Map<string, number>();
/** Timing of the last generateTerminalLevel call (ms), its attempts / carve failures and the last attempt's issues (QA / tests). */
export const TERMINAL_GEN_STATS = {ms: 0, attempts: 0, carveFails: 0, issues: [] as string[]};

/** The ONE continuous terminal layout (the station + every storey + layout.terminal). */
export function generateTerminalLevel(ctx: SectionGenContext, opts: TerminalGenOptions = {}): StationLayout {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const version = ctx.layoutVersion ?? TERMINAL_LAYOUT_VERSION;
  const loot = opts.loot ?? lootProfile(TERMINAL_ID);
  const spawns = opts.spawns ?? spawnProfile(TERMINAL_ID);
  const seed = terminalSeed(ctx.levelSeed);
  let f = terminalFrame(ctx.levelSeed);
  let fallback: StationLayout | null = null;
  TERMINAL_GEN_STATS.carveFails = 0;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const s = attempt === 0 ? seed : hashString('retry' + attempt, seed);
    const layout = tryLevel(f, s, seed, attempt, ctx, loot, spawns, version);
    TERMINAL_GEN_STATS.attempts = attempt + 1;
    if (!layout) { TERMINAL_GEN_STATS.carveFails++; f = terminalFrame(ctx.levelSeed, TERMINAL_GEN_STATS.carveFails); continue; }
    const issues = terminalIssues(layout);
    TERMINAL_GEN_STATS.issues = issues;
    if (!issues.length) { fallback = layout; break; }
    for (const i of new Set(issues.map(q => q.replace(/-?[\d.]+/g, '#')))) TERMINAL_REJECTS.set(i, (TERMINAL_REJECTS.get(i) ?? 0) + 1);
    fallback ??= layout;
  }
  TERMINAL_GEN_STATS.ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  if (fallback) return fallback;
  throw new Error('terminal level generation failed');
}

function tryLevel(f: TerminalFrame, genSeed: number, seed: number, attempt: number, ctx: SectionGenContext, loot: LootProfile, spawns: SpawnProfile, version: number): StationLayout | null {
  const rng = new Rng(genSeed);
  const {W, H} = terminalCanvas(f);
  const use = [0];
  const k = new Kit(rng, {levels: use.length, w: W, h: H});
  const tc = carveTerminal(k, f, rng.fork('carve'));
  if (!tc) return null;
  // --- Crop (fixed origin: canvas cells = grid cells) ----------------------------------------------------------------------------
  const c = cropKit(k, use, 0, 0, W, H);
  const levels: Level[] = c.grids.map((grid, id) => ({id, role: id === 0 ? 'main' : 'ring', grid, baseY: TERMINAL_BASES[id]}));
  const P1 = tc.platforms.p1;
  const layout: StationLayout = {
    seed, attempt, name: f.name, archetype: 'side-mezzanine', towards: ['Harbour Line', 'Hill Line'], grid: c.grids[0], areas: k.areas, doors: k.doors,
    props: [], lights: [], signs: [], pickups: [], zombies: [], storefronts: [], decor: [],
    playerSpawn: {x: 0, z: 0, yaw: 0}, trench: c.trenches[0], trenches: c.trenches, platform: P1.id,
    platforms: [P1.id, tc.platforms.island.id, tc.platforms.p4.id],
    traversal: {stairs: c.flights, ladders: [], underpasses: []}, levels, levelLinks: [], rails: [],
  };
  P1.towardsS = layout.towards[1];
  tc.platforms.island.towardsN = layout.towards[0]; tc.platforms.island.towardsS = layout.towards[1];
  tc.platforms.p4.towardsN = layout.towards[0];
  registerApertures(layout.levels);
  layout.traversal.ladders = placeLadders(layout);
  layout.rails = terminalRails(layout);
  layout.startWeapon = ctx.startWeapon ?? 'rifle';
  const start = startOf(layout, tc);

  // --- Dressing, populations, lighting, the record ---------------------------------------------------------------------------------
  dress(layout, rng.fork('dress'));
  const keep: SpawnField['keep'] = [];
  for (const kk of layout.levelLinks) keep.push({level: kk.lower, x: kk.bottom.x, z: kk.bottom.z}, {level: kk.upper, x: kk.top.x, z: kk.top.z});
  const [sx, sy] = layout.grid.cellOf(start.x, start.z);
  const field: SpawnField = {dist: levelDistance(layout.levels, sx, sy, 0, layout.levelLinks), keep};
  for (const L of layout.levels) {
    const cx = terminalSpawnContext(L.id);
    if (spawns.contexts[cx]) placeOfficeEnemies(layout, rng.fork(`terminal-enemies-${L.id}`), field, [L.id], spawns, cx);
    placeMallSupplies(layout, rng.fork(`terminal-supplies-${L.id}`), field, [L.id], L.id === 0 ? 'pit' : 'ring', loot);
  }
  placeWeaponFinds(layout, rng.fork('weaponFinds'), layout.startWeapon ?? 'rifle');
  applyLighting(layout, rng.fork('lighting'));
  finishTraversal(layout);
  layout.terminal = terminalRecord(layout, tc, version);
  assignEnemyArchetypes(layout, spawns);
  applyFamilySpacing(layout, spawns);
  return layout;
}

/** The terminal's railings: the derived drop edges + every other drop the bands derive, no rail across a storey seam (the Market's rule). */
function terminalRails(layout: StationLayout): RailRun[] {
  const base = deriveRails(layout.levels);
  const extra = new Levels(layout.levels, layout.levelLinks, base).unrailedDrops();
  return pathRails(layout, [...base, ...extra.map(r => ({...r, h: r.h ?? 1.1}))]);
}

/**
 * Player start: on platform 1, 2.5 m back from its edge, toward the Clock Plaza end of the platform (the parked train centres on it:
 * its doors open onto the platform with the plaza's span overhead), facing the track (south).
 */
function startOf(layout: StationLayout, tc: TerminalCarve): {x: number; z: number; yaw: number} {
  const g = layout.grid, P = tc.platforms.p1;
  const sx0 = Math.round(tc.hx0 + (tc.hx1 - tc.hx0) * (tc.f.mirror ? 1 - tc.f.plazaAt + 0.1 : tc.f.plazaAt - 0.1)), sy0 = P.y + P.h - 5;
  let spot: [number, number] | null = null;
  search: for (let r = 0; r < 30; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const x = sx0 + dx, y = sy0 + dy;
    if (y < P.y + 3 || y > P.y + P.h - 3 || !g.inBounds(x, y) || g.area[g.idx(x, y)] !== P.id) continue;
    let ok = true;
    for (let qy = -2; qy <= 2 && ok; qy++) for (let qx = -2; qx <= 2; qx++) if (!g.walkable(x + qx, y + qy)) { ok = false; break; }
    if (ok) { spot = [x, y]; break search; }
  }
  const [wx, wz] = g.center(...(spot ?? [sx0, sy0]));
  layout.playerSpawn = {x: wx, z: wz, yaw: 0}; // forward = (-sin yaw, -cos yaw) = (0, -1): north, toward the concourse gates
  return {x: wx, z: wz, yaw: 0};
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

function terminalRecord(layout: StationLayout, tc: TerminalCarve, version: number): TerminalInfo {
  const m = (v: number) => r3(v * CELL);
  return {
    v: version,
    name: layout.name,
    brand: TERMINAL_BRAND.toUpperCase(),
    storeys: layout.levels.map(L => ({level: L.id, baseY: TERMINAL_BASES[L.id], label: TERMINAL_STOREY_LABELS[L.id]})),
    hall: {x0: m(tc.hx0), z0: m(tc.hy0), x1: m(tc.hx1), z1: m(tc.hy1), floorY: 0, springY: CANOPY.springY, apexY: CANOPY.apexY, gableW: m(tc.hx0), gableE: m(tc.hx1)},
    masses: [
      {side: 'N', x0: m(tc.hx0), z0: m(tc.hy0 - tc.f.ND), x1: m(tc.hx1), z1: m(tc.hy0), top: 0},
      {side: 'S', x0: m(tc.hx0), z0: m(tc.hy1), x1: m(tc.hx1), z1: m(tc.hy1 + tc.f.SD), top: 0},
    ],
    bridges: [],
    terraces: [],
    platform: tc.platforms.p1.id,
  };
}
