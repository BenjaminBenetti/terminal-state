// Task studio-station-city-level-20261128-205735-01 (lane ARCH): THE GRAND TERMINAL's dressing materials — one shared set per
// WorldMaterials (every one in the scene before the warm-up; shared instances: three keys programs per material instance). Flat PBR
// and the existing surface sets (world/canvasTextures.ts) only: no new art. Lane ART's Codex textures (assets/terminalTextures.
// generated.ts) swap in at TERMINAL_TEXTURE_SLOTS when they land; until then every slot stands in with the existing finish.
//
//  - glassRoof   the canopy / gable / lantern glazing: UNLIT (lit from outside by the sky), transparent at a CONSTANT opacity (the glass
//                rule: no opacityNode), pale milky daylight seen through it, a little whiter at grazing angles, grimy patches (colour
//                only), depth-writing (the sky dome / skyline behind it draw first: renderOrder) — never a flashlight shadow caster;
//  - glassRail   the balustrade / Sky Walk tube glazing: unlit, faint neutral blue-grey (NEVER green), constant opacity, no depth write;
//  - whiteSteel  the trusses, purlins, mullions, frames (painted steel, dielectric-ish: metalness 1 renders black without probes);
//  - stainless   the balustrade cap rails (the station's shared brushed 'kitchenSteel' shape material: no new program);
//  - darkSteel   base shoes, glazing bars, gate shutters;
//  (the canopy's deck soffit is lane ART's Codex deckSteel set: world/terminalArchTextures.ts, through the arch)
//  - outdoor     every OUTDOOR-LIT surface (the deck tops, the south roof, the building shells, parapet backs, the ground ring): unlit,
//                vertex-coloured albedo x an overcast hemisphere matched to the roof's baked daylight (no light-field slot out there:
//                closed columns hold zero light, a field-lit material would draw them black), scene fog on;
//  - sky         the dome: a daylit overcast, fog colour at the horizon, unlit, fog off, depth write off, drawn first.
// Fog and sky are ordinary daylight haze: never green (CLAUDE.md: there is no gas on this level).

import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {Fn, abs, cameraPosition, dot, float, max, mix, normalWorld, normalize, positionWorld, smoothstep, time, uniform, vec3, vec4, vertexColor} from 'three/tsl';
import {surfaceMaterial, thinTrim, type WorldMaterials} from './materials';
import {shapeMaterial} from './shapeMaterials';
import {wmNoise} from './surfaceNodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const n = (x: unknown): N => x;
type V3 = readonly [number, number, number];

/** The terminal's sky / fog / outdoor light (sRGB hex for fog; linear triples for the shader terms). Never green. */
export const TERMINAL_SKY = {
  /** Scene FogExp2 while a terminal is built: a light neutral daylight haze (blue-grey: g never above max(r, b)). */
  fogDensity: 0.0062, fogColor: 0x7c8186,
  /** Camera far plane (m): past the fog's cull distance and the dome (radius + the grid's half diagonal < far). */
  far: 460,
  /** Sky dome radius (m, centred over the hall). */
  dome: 350,
  /** Overcast hemisphere of the outdoor-lit materials (linear): up-facing and down-facing light. */
  hemiTop: [1.08, 1.1, 1.12] as V3, hemiBottom: [0.3, 0.3, 0.31] as V3,
  /** Sky: zenith colour (linear) and cloud contrast; the horizon is the fog colour. */
  zenith: [0.34, 0.4, 0.5] as V3, clouds: 0.3,
  /** Roof glazing seen from below / above (linear): the milky daylight through the panes, the grime tint, constant opacity. */
  pane: [0.66, 0.71, 0.75] as V3, grime: [0.42, 0.42, 0.4] as V3, glassOpacity: 0.34,
  /** Balustrade glass (linear) and its constant opacity. */
  rail: [0.2, 0.24, 0.27] as V3, railOpacity: 0.2,
} as const;

/** Render order: the dome and skyline before every glass (the roof glass writes depth). */
export const TERMINAL_ORDER = {sky: -20, skyline: -10, glass: 2} as const;

const c3 = (v: V3) => new THREE.Color(v[0], v[1], v[2]);
const fogLinear = () => new THREE.Color().setHex(TERMINAL_SKY.fogColor, THREE.SRGBColorSpace);

/** Module uniforms (one terminal at a time; QA tunes them through terminalSkyTune). */
export const TERMINAL_U = {
  hemiTop: uniform(c3(TERMINAL_SKY.hemiTop)), hemiBottom: uniform(c3(TERMINAL_SKY.hemiBottom)),
  horizon: uniform(fogLinear()), zenith: uniform(c3(TERMINAL_SKY.zenith)), clouds: uniform(TERMINAL_SKY.clouds as number),
};

/** QA: tune the outdoor look (linear rgb triples / numbers); returns the current values. */
export function terminalSkyTune(o: Partial<Record<'hemiTop' | 'hemiBottom' | 'horizon' | 'zenith', [number, number, number]> & {clouds: number}> = {}): Record<string, unknown> {
  for (const k of ['hemiTop', 'hemiBottom', 'horizon', 'zenith'] as const) { const v = o[k]; if (v && v.every(Number.isFinite)) (TERMINAL_U[k].value as THREE.Color).setRGB(v[0], v[1], v[2]); }
  if (typeof o.clouds === 'number' && Number.isFinite(o.clouds)) TERMINAL_U.clouds.value = Math.max(0, o.clouds);
  const out: Record<string, unknown> = {clouds: TERMINAL_U.clouds.value};
  for (const k of ['hemiTop', 'hemiBottom', 'horizon', 'zenith'] as const) out[k] = (TERMINAL_U[k].value as THREE.Color).toArray();
  return out;
}

/** The horizon (= fog) colour tracks the scene fog the atmosphere sets. */
export function syncTerminalHorizon(fogColor: THREE.Color): void { (TERMINAL_U.horizon.value as THREE.Color).copy(fogColor); }

const hemi = (nn: N): N => mix(TERMINAL_U.hemiBottom, TERMINAL_U.hemiTop, n(nn).y.mul(0.5).add(0.5));

/** The sky along view direction dir: the fog colour at the horizon, a pale daylit overcast above with slow soft cloud. */
const skyAt = (dir: N): N => {
  const up = n(max(n(dir).y, 0));
  const base = n(mix(TERMINAL_U.horizon, TERMINAL_U.zenith, smoothstep(0.02, 0.75, up)));
  const q = n(n(dir).xz.div(max(up, 0.08).add(0.15)));
  const drift = n(time).mul(0.002);
  const c1 = n(wmNoise(n(vec3(n(q.x).mul(1.3).add(drift), n(q.y).mul(1.3), n(time).mul(0.0015)))));
  const c2 = n(wmNoise(n(vec3(n(q.x).mul(4.1), n(q.y).mul(4.1).sub(drift.mul(2)), 7.7))));
  const deck = n(c1).mul(0.6).add(n(c2).mul(0.4));
  // cloud: brighter, whiter billows (an overcast lit from above), never a tint
  const billow = n(deck).sub(0.45).mul(TERMINAL_U.clouds).mul(smoothstep(0.0, 0.3, up));
  return n(mix(base, vec3(0.78, 0.8, 0.82), max(billow, 0)).mul(float(1).add(n(billow).min(0).mul(0.6))));
};

/** The terminal's dressing materials. */
export interface TerminalMaterials {
  glassRoof: THREE.Material; glassRail: THREE.Material; whiteSteel: THREE.Material; stainless: THREE.Material; darkSteel: THREE.Material;
  outdoor: THREE.Material; sky: THREE.Material;
}

const cache = new WeakMap<WorldMaterials, TerminalMaterials>();

/** The roof glazing (see the header). Its `color` / `opacity` stand for the shader (QA rasterisers read them). */
function roofGlass(): MeshBasicNodeMaterial {
  const S = TERMINAL_SKY;
  const m = new MeshBasicNodeMaterial({name: 'terminal-glass-roof', transparent: true, depthWrite: true, side: THREE.DoubleSide, opacity: S.glassOpacity});
  m.color = c3(S.pane);
  const p = n(positionWorld);
  const grime = n(smoothstep(0.5, 0.85, n(wmNoise(n(p).mul(0.31))))).mul(0.55);
  const v = n(normalize(n(cameraPosition).sub(p)));
  const fres = n(float(1).sub(abs(dot(normalize(n(normalWorld)), v))).pow(3));
  m.colorNode = vec4(n(mix(vec3(...S.pane), vec3(...S.grime), grime)).add(n(fres).mul(0.18)), 1);
  m.userData.terminalGlass = 'roof';
  return m;
}

/** Balustrade / Sky Walk glass (see the header). */
function railGlass(): MeshBasicNodeMaterial {
  const S = TERMINAL_SKY;
  const m = new MeshBasicNodeMaterial({name: 'terminal-glass-rail', transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: S.railOpacity});
  m.color = c3(S.rail);
  const p = n(positionWorld);
  const v = n(normalize(n(cameraPosition).sub(p)));
  const fres = n(float(1).sub(abs(dot(normalize(n(normalWorld)), v))).pow(2.5));
  m.colorNode = vec4(n(vec3(...S.rail)).add(n(fres).mul(0.22)), 1);
  m.userData.terminalGlass = 'rail';
  return m;
}

/** The outdoor-lit finish: vertex-coloured albedo x the overcast hemisphere, faint world-space patches, fog on. */
function outdoorMaterial(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({name: 'terminal-outdoor', vertexColors: true});
  m.color = new THREE.Color(0.5, 0.5, 0.5);
  m.colorNode = Fn(() => {
    const nn = n(normalWorld);
    const v = n(wmNoise(n(positionWorld).mul(0.29))).mul(0.22).add(0.89);
    return vec4(n(vertexColor()).rgb.mul(v).mul(hemi(nn)), 1);
  })();
  return m;
}

/** The sky dome material (BackSide, fog off, depth write off: everything draws over it). */
function skyMaterial(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({name: 'terminal-sky', side: THREE.BackSide, depthWrite: false, fog: false});
  m.color = c3(TERMINAL_SKY.zenith);
  const dir = n(normalize(n(positionWorld).sub(cameraPosition)));
  m.colorNode = vec4(skyAt(dir), 1);
  return m;
}

/** The terminal's dressing materials (shared per WorldMaterials). */
export function terminalMaterials(mats: WorldMaterials): TerminalMaterials {
  let d = cache.get(mats);
  if (d) return d;
  const named = <M extends THREE.Material>(m: M, name: string): M => { m.name = name; return m; };
  d = {
    glassRoof: roofGlass(),
    glassRail: railGlass(),
    // (the mall's white / dark painted steel values: the same surface set, so one shared program)
    whiteSteel: named(thinTrim(surfaceMaterial('paintedSteel', {color: 0xe9e9e4, metalness: 0.15}, {grime: [0.12, 0.5], macro: 0.08})), 'terminal-white-steel'),
    stainless: shapeMaterial(mats, 'kitchenSteel'),
    darkSteel: named(thinTrim(surfaceMaterial('paintedSteel', {color: 0x3a3d40, metalness: 0.35}, {grime: [0.2, 0.5], macro: 0.12})), 'terminal-dark-steel'),
    outdoor: outdoorMaterial(),
    sky: skyMaterial(),
  };
  cache.set(mats, d);
  return d;
}

/** Albedo (linear) of the outdoor-lit parts, written into their vertex colours (defined in the pure canopy module). */
export {OUTDOOR_ALBEDO} from './terminalCanopy';

/**
 * Lane ART's Codex texture slots (assets/terminalTextures.generated.ts when it lands): the existing stand-in used until then. The arch
 * reads only this table, so the swap is one line per slot.
 */
export const TERMINAL_TEXTURE_SLOTS = {
  /** The gable base / portal headwalls: the station's concrete. */
  concrete: 'concrete',
  /** The bridge decks / plaza: the station's terrazzo (the builder's public floor). */
  plazaFloor: null,
} as const;
