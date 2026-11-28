// Task studio-station-city-level-20261128-205735-01 (lane ARCH): THE GRAND TERMINAL's ARCHITECTURE SURFACE SETS at runtime — lane ART's
// Codex-generated tileable PBR sets (assets/terminalTextures.generated.ts TERMINAL_SURFACES: colour sRGB, normal + ORM linear; provenance
// assets/derivatives/terminal-textures-20261128.json) that the arch's floors and the canopy's deck soffit draw with, loaded BEHIND THE
// LOADING SCREEN as the terminal's level resources. The world/subwayArchTextures.ts recipe:
//  - a module registry (setTerminalArchTexture / terminalArchTexture; tests may inject stand-in textures);
//  - a section runtime (installTerminalArchTextures: one line in Game) whose preload fetches exactly the sets the arch uses on a
//    terminal layout, racing a 6 s wait (a missing / slow set leaves its finish on the stand-in, never a stall);
//  - terminalArchMaterial: NEVER null — a world-mapped SurfaceNodeMaterial over the set at its measured span, or, while the colour map is
//    not registered (Node tests, a failed fetch), a map-less stand-in at the set's measured mean albedo / roughness. One material per
//    WorldMaterials + name; a stand-in is rebuilt once the set arrives. Only these sets: the hero props' textured look is lane FEAT's.

import * as THREE from 'three';
import {TERMINAL_SURFACES, type TerminalSurfaceKey} from '../assets/terminalTextures.generated';
import {SurfaceNodeMaterial, worldMapped, type WorldMaterials} from './materials';
import type {MarketTexHost} from './marketTextures';
import {requestSurfaceAnisotropy} from '../render/anisotropy';
import {tagReflect} from '../render/reflectTag';

type TexMap = 'color' | 'normal' | 'orm';
const MAPS: readonly TexMap[] = ['color', 'normal', 'orm'];

/** The sets the terminal's architecture draws (floors, the canopy soffit). */
export const TERMINAL_ARCH_TEX_KEYS: readonly TerminalSurfaceKey[] = ['terrazzo', 'paver', 'tactileLine', 'gravel', 'decking', 'soil', 'deckSteel'];

/** Longest wait for the sets before the world is built (then: the stand-in finishes). */
export const TERMINAL_ARCH_TEX_WAIT_MS = 6000;
/** The LevelResources owner key (a named constant: the release packager reads a literal first `load(...)` argument as an asset path). */
const LEVEL = 'terminal';
/** Ceiling of the light-bake albedo (userData.lightAlbedo, linear). */
const LIGHT_ALBEDO_MAX = 0.8;

const TEX = new Map<string, THREE.Texture>();
/** Registers (or clears) a loaded map of a set (the runtime; tests inject stand-in textures). */
export function setTerminalArchTexture(key: TerminalSurfaceKey, map: TexMap, t: THREE.Texture | null): void {
  if (t) TEX.set(`${key}:${map}`, t); else TEX.delete(`${key}:${map}`);
}
/** A loaded map of a set (null: not delivered — the finish draws its stand-in). */
export const terminalArchTexture = (key: TerminalSurfaceKey, map: TexMap): THREE.Texture | null => TEX.get(`${key}:${map}`) ?? null;

/** How a finish uses its set. */
export interface TerminalArchLook {
  role: 'wall' | 'floor' | 'ceiling';
  /** Reflection class (render/reflectTag.ts): 'gloss' = the polished terrazzo path, 'none' = never the probes. */
  reflect: 'none' | 'gloss';
  /** LINEAR multiplier on the map. Default white. */
  tint?: readonly [number, number, number];
  /** World-mapping floor grime [strength, height m] and low-frequency tone variation. */
  grime?: [number, number];
  macro?: number;
  /** Multiplier on the ORM roughness (stand-in: on the set's mean). Default 1. */
  roughness?: number;
}

const cache = new WeakMap<WorldMaterials, Map<string, SurfaceNodeMaterial>>();

/** The world-mapped PBR finish `name` over set `key` (never null; see the header). */
export function terminalArchMaterial(mats: WorldMaterials, key: TerminalSurfaceKey, name: string, look: TerminalArchLook): SurfaceNodeMaterial {
  const set = TERMINAL_SURFACES[key];
  const color = terminalArchTexture(key, 'color');
  let per = cache.get(mats);
  if (!per) cache.set(mats, (per = new Map()));
  const cached = per.get(name);
  if (cached && cached.userData.terminalArchTex === key && cached.userData.terminalArchSource === (color?.uuid ?? null)) return cached;
  const tint = look.tint ?? [1, 1, 1];
  let m: SurfaceNodeMaterial;
  if (color) {
    const normal = terminalArchTexture(key, 'normal'), orm = terminalArchTexture(key, 'orm');
    requestSurfaceAnisotropy(color, look.role);
    m = new SurfaceNodeMaterial({map: color, roughness: look.roughness ?? 1, metalness: orm ? 1 : 0,
      ...(normal ? {normalMap: normal} : {}), ...(orm ? {roughnessMap: orm, metalnessMap: orm} : {roughness: set.rough * (look.roughness ?? 1)})});
  } else {
    m = new SurfaceNodeMaterial({roughness: Math.min(1, set.rough * (look.roughness ?? 1)), metalness: 0});
  }
  m.color.setRGB(color ? tint[0] : set.mean[0] * tint[0], color ? tint[1] : set.mean[1] * tint[1], color ? tint[2] : set.mean[2] * tint[2]);
  m.name = name;
  m.userData.terminalArchTex = key;
  m.userData.terminalArchSource = color?.uuid ?? null;
  m.userData.lightAlbedo = [0, 1, 2].map(i => Math.min(LIGHT_ALBEDO_MAX, set.mean[i] * tint[i]));
  worldMapped(m, {span: [set.span[0], set.span[1]], grime: look.grime, macro: look.macro});
  tagReflect(m, look.reflect);
  per.set(name, m);
  return m;
}

/** The sets' section runtime: preloads the arch's sets on a terminal layout (behind the loading screen). */
export class TerminalArchTextures {
  readonly counts = {loaded: 0, missing: 0};
  constructor(readonly host: MarketTexHost) {
    host.sectionPreloads?.push(layout => {
      if (!(layout as {terminal?: unknown}).terminal) { TEX.clear(); return Promise.resolve(); }
      return Promise.race([this.preload(TERMINAL_ARCH_TEX_KEYS), new Promise<void>(r => setTimeout(r, TERMINAL_ARCH_TEX_WAIT_MS))]);
    });
  }

  /** Every map of `keys` (colour sRGB / anisotropy 8, normal + ORM linear / anisotropy 4, repeating); never rejects. */
  async preload(keys: readonly TerminalSurfaceKey[]): Promise<void> {
    TEX.clear();
    await Promise.all([...new Set(keys)].flatMap(k => MAPS.map(async m => {
      const t = await this.host.levelResources.load(LEVEL, TERMINAL_SURFACES[k][m].url, {srgb: m === 'color', repeat: true, anisotropy: m === 'color' ? 8 : 4}).catch(() => null);
      setTerminalArchTexture(k, m, t);
      if (t) this.counts.loaded++; else this.counts.missing++;
    })));
  }
}

/** Installs the terminal architecture sets' preload into a Game (one call in the Game constructor; inert on every other level). */
export function installTerminalArchTextures(host: MarketTexHost): TerminalArchTextures {
  return new TerminalArchTextures(host);
}
