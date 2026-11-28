// Task studio-station-city-level-20261128-205735-01 (lane ARCH): THE GRAND TERMINAL's ATMOSPHERE — installed into Game through its
// registries (one tagged line in game.ts, like world/mallAtmosphere.ts):
//  - the terminal is one daylit hall ~110 m long and 32 m tall under glass, with open-sky roofs and a ruined city round it: with the
//    subway's near-black FogExp2 the canopy, the far gable and the skyline would vanish. While a terminal is built the scene fog is a
//    light neutral daylight haze (TERMINAL_SKY: blue-grey, NEVER green — there is no gas on this level), the glow-card fog follows
//    (syncGlowFog), the sky dome's horizon takes the fog colour, the camera far plane covers the dome and the level culler's fog
//    distance matches. Teardown restores the indoor values exactly (MOOD).
//  - the lazy skyline models (Game.sectionModelKeys: the approved city ruins, only on a terminal layout).
// Uniform / camera values only: no light set, material or pipeline change; no per-frame work.

import * as THREE from 'three';
import type {StationLayout} from '../gen/stationTypes';
import {MOOD, syncGlowFog} from './lights';
import {fogCullDistance} from './levelCulling';
import {TERMINAL_SKY, syncTerminalHorizon} from './terminalMaterials';
import {terminalModelKeysFor} from './terminalExterior';

interface AtmosphereHost {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sectionHooks: {build?(layout: StationLayout): void; teardown?(): void}[];
  sectionModelKeys?: ((layout: StationLayout) => readonly string[])[];
  world?: {culler?: {maxDistance: number}} | null;
}

/** A fog colour is "green" when its green channel leads both others (the gas look; never on the terminal). */
export const isGreenFog = (hex: number): boolean => { const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255; return g > r + 2 && g > b + 2; };

export class TerminalAtmosphere {
  /** Whether the terminal values are applied now. */
  active = false;
  private farWas: number | null = null;

  constructor(private readonly host: AtmosphereHost) {
    host.sectionHooks.push({build: layout => this.build(layout), teardown: () => this.restore()});
    host.sectionModelKeys?.push(layout => terminalModelKeysFor(layout));
  }

  build(layout: StationLayout): void {
    if (!layout.terminal) { this.restore(); return; }
    this.apply(TERMINAL_SKY.fogDensity, TERMINAL_SKY.fogColor);
  }

  /** Terminal fog / sky horizon / far plane / culler distance (density, colour: QA may tune; a green colour is refused). */
  apply(density: number, color: number): void {
    const hex = isGreenFog(color) ? TERMINAL_SKY.fogColor : color;
    const fog = this.host.scene.fog as THREE.FogExp2 | null;
    if (fog && fog.isFogExp2) {
      fog.density = density;
      fog.color.setHex(hex);
      syncGlowFog(fog);
      syncTerminalHorizon(fog.color);
    }
    const cam = this.host.camera;
    if (this.farWas === null) this.farWas = cam.far;
    cam.far = Math.max(this.farWas, TERMINAL_SKY.far);
    cam.updateProjectionMatrix();
    const culler = this.host.world?.culler;
    if (culler) culler.maxDistance = Math.min(fogCullDistance(density), TERMINAL_SKY.far);
    this.active = true;
  }

  /** The indoor values back exactly (MOOD fog, the original far plane). */
  restore(): void {
    if (!this.active) return;
    const fog = this.host.scene.fog as THREE.FogExp2 | null;
    if (fog && fog.isFogExp2) {
      fog.density = MOOD.fogDensity;
      fog.color.setHex(MOOD.fogColor);
      syncGlowFog(fog);
    }
    if (this.farWas !== null) { this.host.camera.far = this.farWas; this.host.camera.updateProjectionMatrix(); }
    this.farWas = null;
    this.active = false;
  }
}

/** Installs the terminal atmosphere hooks (call once at startup, after the other atmospheres; inert outside the terminal). */
export function installTerminalAtmosphere(host: AtmosphereHost): TerminalAtmosphere {
  return new TerminalAtmosphere(host);
}
