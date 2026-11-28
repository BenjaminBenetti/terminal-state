// Task studio-station-city-level-20261128-205735-01 (lane FEAT): THE GRAND TERMINAL's HERO-PROP MATERIALS — lane ART's Codex sets
// (assets/terminalTextures.generated.ts: colour sRGB, normal + ORM linear, `span` m per repeat; the washi colour map; the art atlas, the
// two handless dials and the gardeners' crest) loaded BEHIND THE LOADING SCREEN on a layout with `layout.terminal`, and the ONE bounded,
// shared material set the hero props (world/terminal/terminalProps.ts) and the terminal's playable discoveries
// (world/terminal/terminalFeatures.ts) draw with. The world/subwayArchTextures.ts recipe:
//  - a module registry (setTerminalTexture / terminalTexture; tests inject stand-in textures);
//  - a section preload (installTerminalPropTextures(host): one line in Game) racing a 6 s wait (a missing / slow file leaves its finish
//    on the stand-in, never a stall); LevelResources caches per (level, url), so lane ARCH loading the same files shares them;
//  - terminalSurface(wm, key): NEVER null — a world-mapped SurfaceNodeMaterial over the set at its measured span, or (Node tests, a
//    failed fetch) a map-less stand-in at the set's measured mean albedo / roughness. One material per WorldMaterials + key; a stand-in
//    is rebuilt once the set arrives.
// The set (TERMINAL_PROP_MATS, at most 11 materials): seven PBR finishes (granite, bamboo, brass, pewter, bronze, soil, decking), the
// washi paper (vertex-coloured red / white), the clocks' water, and the two dynamic atlases the props build per layout (the decal atlas:
// dials, crest, chalkboard notes, locker numbers; the LED boards). Metals stay PARTLY metal (the station light is diffuse-only: a
// metalness-1 finish is black without probes — world/materials.ts PILLAR_*), tagged 'metal' for the probes.

import * as THREE from 'three';
import type {StationLayout} from '../../gen/stationTypes';
import {TERMINAL_ART, TERMINAL_CREST, TERMINAL_DIALS, TERMINAL_SURFACES, TERMINAL_WASHI, type TerminalSurfaceKey} from '../../assets/terminalTextures.generated';
import {SurfaceNodeMaterial, thinTrim, worldMapped, type WorldMaterials} from '../materials';
import {tagReflect, type ReflectClass} from '../../render/reflectTag';

/** The surface sets the hero props use (the rest of TERMINAL_SURFACES is lane ARCH's architecture). */
export const TERMINAL_PROP_SETS = ['granite', 'bamboo', 'brass', 'pewter', 'bronze', 'soil', 'decking'] as const satisfies readonly TerminalSurfaceKey[];
export type TerminalPropSet = (typeof TERMINAL_PROP_SETS)[number];
export type TerminalMap = 'color' | 'normal' | 'orm';
/** Single-image files: the washi colour map, the art atlas (chalkboard), the dials, the crest. */
export type TerminalImageKey = 'washi' | 'art' | 'dials' | 'crest';
const IMAGE_URL: Readonly<Record<TerminalImageKey, string>> = {washi: TERMINAL_WASHI.color.url, art: TERMINAL_ART.file.url, dials: TERMINAL_DIALS.file.url, crest: TERMINAL_CREST.file.url};
/** The materials of the set (names; QA / tests: the bound). */
export const TERMINAL_PROP_MATS = ['tm-granite', 'tm-bamboo', 'tm-brass', 'tm-pewter', 'tm-bronze', 'tm-soil', 'tm-decking', 'tm-washi', 'tm-water', 'tm-decals', 'tm-led'] as const;

/** Longest wait for the files before the world is built (then: the stand-ins). */
export const TERMINAL_TEX_WAIT_MS = 6000;
/** The LevelResources owner key (a named constant: the release packager reads a literal first `load(...)` argument as an asset path). */
const LEVEL = 'terminal';

/** How each set is finished on the props. */
interface Look { reflect: ReflectClass; metalness?: number; roughness?: number; normal?: number; thin?: boolean; tint?: readonly [number, number, number] }
const LOOKS: Readonly<Record<TerminalPropSet, Look>> = {
  granite: {reflect: 'none', normal: 0.9},
  bamboo: {reflect: 'none', thin: true},
  // (diffuse-only station light: brass / pewter / bronze keep a diffuse part, like the station pillars' 0.65)
  brass: {reflect: 'metal', metalness: 0.65, roughness: 1.1, thin: true},
  pewter: {reflect: 'metal', metalness: 0.62, roughness: 1.1, thin: true, tint: [1.45, 1.45, 1.45]},
  bronze: {reflect: 'metal', metalness: 0.7, roughness: 1},
  soil: {reflect: 'none'},
  decking: {reflect: 'none'},
};

const TEX = new Map<string, THREE.Texture>();
/** Registers (or clears) a loaded map of a set / an image (the preload; tests inject stand-ins). */
export function setTerminalTexture(key: TerminalPropSet | TerminalImageKey, map: TerminalMap, t: THREE.Texture | null): void {
  if (t) TEX.set(`${key}:${map}`, t); else TEX.delete(`${key}:${map}`);
}
/** A loaded map (null: not delivered — the finish draws its stand-in). Images register as their 'color' map. */
export const terminalTexture = (key: TerminalPropSet | TerminalImageKey, map: TerminalMap = 'color'): THREE.Texture | null => TEX.get(`${key}:${map}`) ?? null;
/** The image of a single-image file (canvas compositing), or null. */
export function terminalImage(key: TerminalImageKey): CanvasImageSource | null {
  const img = terminalTexture(key)?.image as CanvasImageSource | undefined;
  return img && typeof (img as {width?: number}).width === 'number' && (img as {width: number}).width > 0 ? img : null;
}
function clearAll(): void { TEX.clear(); }

const cache = new WeakMap<WorldMaterials, Map<string, THREE.Material>>();
function per(wm: WorldMaterials): Map<string, THREE.Material> {
  let m = cache.get(wm);
  if (!m) cache.set(wm, (m = new Map()));
  return m;
}

/** The world-mapped PBR finish over set `key` (never null; see the header). */
export function terminalSurface(wm: WorldMaterials, key: TerminalPropSet): SurfaceNodeMaterial {
  const set = TERMINAL_SURFACES[key], look = LOOKS[key];
  const color = terminalTexture(key, 'color'), name = `tm-${key}`, p = per(wm);
  const cached = p.get(name) as SurfaceNodeMaterial | undefined;
  if (cached && cached.userData.terminalSource === (color?.uuid ?? null)) return cached;
  const tint = look.tint ?? [1, 1, 1];
  let m: SurfaceNodeMaterial;
  if (color) {
    const normal = terminalTexture(key, 'normal'), orm = terminalTexture(key, 'orm');
    m = new SurfaceNodeMaterial({map: color, roughness: look.roughness ?? 1, metalness: orm ? (look.metalness ?? 1) : 0,
      ...(normal ? {normalMap: normal} : {}), ...(orm ? {roughnessMap: orm, metalnessMap: orm} : {roughness: set.rough * (look.roughness ?? 1)})});
    if (normal) m.normalScale.set(look.normal ?? 1, look.normal ?? 1);
    m.color.setRGB(tint[0], tint[1], tint[2]);
  } else {
    m = new SurfaceNodeMaterial({roughness: Math.min(1, set.rough * (look.roughness ?? 1)), metalness: (look.metalness ?? 0) * (set.metal > 0.5 ? 1 : 0)});
    m.color.setRGB(Math.min(1, set.mean[0] * tint[0]), Math.min(1, set.mean[1] * tint[1]), Math.min(1, set.mean[2] * tint[2]));
  }
  m.name = name;
  m.userData.terminalSet = key;
  m.userData.terminalSource = color?.uuid ?? null; // (a uuid, not the texture: Material.copy JSON-clones userData)
  m.userData.lightAlbedo = set.mean.map((v, i) => Math.min(0.8, v * tint[i]));
  worldMapped(m, {span: [set.span[0], set.span[1]]});
  tagReflect(m, look.reflect);
  if (look.thin) thinTrim(m);
  if (cached) cached.dispose();
  p.set(name, m);
  return m;
}

/** The paper lanterns' washi: the washi colour map x the vertex colour (red / white per variant), box-UV mapped (never null). */
export function terminalWashi(wm: WorldMaterials): SurfaceNodeMaterial {
  const map = terminalTexture('washi'), p = per(wm), cached = p.get('tm-washi') as SurfaceNodeMaterial | undefined;
  if (cached && cached.userData.terminalSource === (map?.uuid ?? null)) return cached;
  const m = new SurfaceNodeMaterial({map: map ?? null, vertexColors: true, roughness: 0.82, metalness: 0});
  if (!map) m.color.setRGB(TERMINAL_WASHI.mean[0], TERMINAL_WASHI.mean[1], TERMINAL_WASHI.mean[2]);
  m.name = 'tm-washi';
  m.userData.terminalSource = map?.uuid ?? null;
  m.userData.lightAlbedo = [0.6, 0.3, 0.26];
  tagReflect(m, 'none');
  if (cached) cached.dispose();
  p.set('tm-washi', m);
  return m;
}

/** The clocks' / basins' water (opaque dark water: drawn inside the glass vessels, no second transparent layer). */
export function terminalWater(wm: WorldMaterials): SurfaceNodeMaterial {
  const p = per(wm);
  let m = p.get('tm-water') as SurfaceNodeMaterial | undefined;
  if (!m) {
    m = new SurfaceNodeMaterial({color: 0x1d3c40, roughness: 0.06, metalness: 0});
    m.name = 'tm-water';
    m.userData.lightAlbedo = [0.02, 0.05, 0.05];
    tagReflect(m, 'gloss');
    p.set('tm-water', m);
  }
  return m;
}

/** Every file the props draw with (URLs; QA / tests). */
export function terminalPropUrls(): string[] {
  const out: string[] = [];
  for (const k of TERMINAL_PROP_SETS) for (const m of ['color', 'normal', 'orm'] as const) out.push(TERMINAL_SURFACES[k][m].url);
  return [...out, ...Object.values(IMAGE_URL)];
}

/** What the preload needs from Game (structural: tests drive it with a fake). */
export interface TerminalTexHost {
  levelResources: {load(level: string, url: string, spec: {srgb: boolean; repeat: boolean; anisotropy?: number}): Promise<THREE.Texture | null>};
  sectionPreloads?: ((layout: StationLayout) => Promise<void>)[];
}

/** The props' section runtime: preloads every file on a terminal layout (behind the loading screen); inert elsewhere. */
export class TerminalPropTextures {
  readonly counts = {loaded: 0, missing: 0};
  constructor(readonly host: TerminalTexHost) {}

  install(): this {
    this.host.sectionPreloads?.push(layout => {
      if (!layout.terminal) { clearAll(); return Promise.resolve(); }
      return Promise.race([this.preload(), new Promise<void>(r => setTimeout(r, TERMINAL_TEX_WAIT_MS))]);
    });
    return this;
  }

  /** Every map (colour sRGB, normal / ORM linear, repeating; the atlases clamped); never rejects. */
  async preload(): Promise<void> {
    clearAll(); // (a previous level's maps were released with it: this layout's own loads register them again)
    const jobs: Promise<void>[] = [];
    for (const k of TERMINAL_PROP_SETS) for (const m of ['color', 'normal', 'orm'] as const) {
      jobs.push(this.host.levelResources.load(LEVEL, TERMINAL_SURFACES[k][m].url, {srgb: m === 'color', repeat: true, anisotropy: m === 'color' ? 4 : 2}).catch(() => null)
        .then(t => { setTerminalTexture(k, m, t); if (t) this.counts.loaded++; else this.counts.missing++; }));
    }
    for (const k of Object.keys(IMAGE_URL) as TerminalImageKey[]) {
      jobs.push(this.host.levelResources.load(LEVEL, IMAGE_URL[k], {srgb: true, repeat: k === 'washi', anisotropy: 4}).catch(() => null)
        .then(t => { setTerminalTexture(k, 'color', t); if (t) this.counts.loaded++; else this.counts.missing++; }));
    }
    await Promise.all(jobs);
  }
}

/** Installs the props' preload into a Game (one call in the Game constructor). */
export function installTerminalPropTextures(host: TerminalTexHost): TerminalPropTextures {
  return new TerminalPropTextures(host).install();
}
