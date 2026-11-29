// Task studio-station-city-level-20261128-205735-01 (lane ARCH): THE GRAND TERMINAL's BAKED DAYLIGHT — an overcast sky added into the
// station light field's direct light (FieldSource.extraDirectSteps; the mall's glass-roof skylight model, world/mallSkylight.ts
// bakeSkylight, with per-cell escape heights and transmittance). PURE (no three.js / DOM).
//
// Sky columns (glazed cells) and where their rays escape:
//  - under the canopy's GLAZED STRIPS, full-width end bays and missing deck panels (world/terminalCanopy.ts canopyGlazedMask): rays
//    escape just under the hall band's vault ceiling (the canopy skin), through dirty glass (CANOPY transmittance). The decking between
//    the strips is opaque: the band ceiling there clips the rays, so the platforms get striped daylight. The Clock Plaza's well, the
//    bridges' open edges and the galleries' open fronts pass it on down / sideways (the union of free bands, like every light ray);
//  - the HILL COURT's void under its glass lantern: escape at the void's top, through the lantern glass;
//  - OUTDOORS — the roof terraces and the farm (columns whose top band is an open-sky band): escape 2 m over their floor, no glass, so
//    the roof is lit by the whole sky above its parapets and walls (a wall / closed column blocks its azimuths).
// Never green (no gas on this level): a cool, faintly blue overcast. The bake is deterministic (no randomness).

import {CELL} from '../gen/grid';
import type {StationLayout} from '../gen/stationTypes';
import type {BuildSteps} from '../core/pacedBuild';
import type {ExtraDirectContext} from './lightField';
import {bakeSkylight, skyBandsOf, type SkyStats} from './mallSkylight';
import {canopyGlazedMask, canopyPlan, CANOPY_DIM} from './terminalCanopy';

/** Terminal daylight tunables (field units: FIELD_EMAX 12 = the encode ceiling; a fixture pool is ~2-4; open sky ~ 5.6 x radiance). */
export const TERMINAL_DAYLIGHT = {
  /** Overcast sky radiance per steradian (the hall's daylight: measured open platform ~1.6, under a bridge deck ~0.2-0.8, the plaza ~1.9). */
  radiance: 2.2,
  /** Cool overcast (linear RGB, ~unit luminance). Never green. */
  tint: [0.93, 0.98, 1.06] as readonly [number, number, number],
  /**
   * Radiance factors: the canopy's dirty glazing, the court lantern, and OPEN sky — outdoors the bake's own bounce and the open
   * hemisphere already give ~5.6 x the radiance (0.43 -> ~3.7 on the roof terraces: bright, well under the encode ceiling).
   */
  canopy: 0.6, lantern: 0.66, open: 0.43,
  /** Escape height under a glazed band ceiling (m below it) and over an outdoor floor (m above it). */
  under: 0.6, over: 2,
  /** A column is outdoors when its top band reaches this height (the roof / farm sky bands: gen/terminal SKY_TOP 60). */
  skyBand: 55,
  /** Receivers within this horizontal distance of a sky column (m), azimuths, longest march (m). */
  reach: 14, azimuths: 8, march: 60,
} as const;

let last: (SkyStats & {glazedCols: number; courtCols: number; outdoorCols: number}) | null = null;
/** The last terminal daylight bake's stats (QA / the report). */
export const terminalDaylightStats = (): typeof last => last;

/** The sky columns, escape heights and transmittance of a terminal layout over a W x H grid (union bands `bands`). */
export function terminalSkyColumns(layout: Pick<StationLayout, 'seed' | 'terminal'>, W: number, H: number, bands: {start: Int32Array; f: Float32Array; c: Float32Array}):
  {glazed: Uint8Array; top: Float32Array; trans: Float32Array; glazedCols: number; courtCols: number; outdoorCols: number} | null {
  const T = layout.terminal, plan = canopyPlan(layout);
  if (!T || !plan) return null;
  const D = TERMINAL_DAYLIGHT, n = W * H;
  const canopy = canopyGlazedMask(plan, W, H, CELL);
  const glazed = new Uint8Array(n), top = new Float32Array(n), trans = new Float32Array(n);
  const cv = T.places.court.void;
  let glazedCols = 0, courtCols = 0, outdoorCols = 0;
  for (let i = 0; i < n; i++) {
    const b0 = bands.start[i], b1 = bands.start[i + 1];
    if (b0 === b1) continue;
    const tb = b1 - 1, c = bands.c[tb], f = bands.f[tb];
    const x = (i % W + 0.5) * CELL, z = (Math.floor(i / W) + 0.5) * CELL;
    if (c >= D.skyBand) { glazed[i] = 1; top[i] = f + D.over; trans[i] = D.open; outdoorCols++; continue; }
    if (canopy[i] && c >= plan.spring - 1) { glazed[i] = 1; top[i] = c - D.under; trans[i] = D.canopy; glazedCols++; continue; }
    if (x > cv.x0 && x < cv.x1 && z > cv.z0 && z < cv.z1 && c >= plan.spring - 1) { glazed[i] = 1; top[i] = c - 0.1; trans[i] = D.lantern; courtCols++; }
  }
  return {glazed, top, trans, glazedCols, courtCols, outdoorCols};
}

/**
 * The FieldSource hook of a terminal layout ({} for every other layout: nothing changes there). One bakeSkylight pass per level slot
 * (the bake yields between them).
 */
export function terminalSkyField(layout: StationLayout): {extraDirectSteps?: (ctx: ExtraDirectContext) => BuildSteps<Record<string, number>>} {
  if (!layout.terminal) return {};
  return {extraDirectSteps: function* (ctx) {
    const D = TERMINAL_DAYLIGHT, n = ctx.W * ctx.H;
    const bands = ctx.bands ?? skyBandsOf(ctx.geos, n);
    const sky = terminalSkyColumns(layout, ctx.W, ctx.H, bands);
    if (!sky) return {};
    const tot = {ms: 0, skyCols: 0, receivers: 0, voxels: 0, marches: 0, steps: 0, maxE: 0};
    for (let s = 0; s < ctx.geos.length; s++) {
      yield;
      const st = bakeSkylight({W: ctx.W, H: ctx.H, cell: CELL, slots: [ctx.geos[s]], layers: [ctx.layers[s]], E: [ctx.E[s]], D: [ctx.D[s]], EL: [ctx.EL[s]], bands},
        {roofY: 0, glazed: sky.glazed, top: sky.top, trans: sky.trans, radiance: D.radiance, glazing: 1, tint: D.tint, reach: D.reach, azimuths: D.azimuths, march: D.march});
      tot.ms += st.ms; tot.skyCols = st.skyCols; tot.receivers += st.receivers; tot.voxels += st.voxels; tot.marches += st.marches; tot.steps += st.steps; tot.maxE = Math.max(tot.maxE, st.maxE);
    }
    last = {...tot, glazedCols: sky.glazedCols, courtCols: sky.courtCols, outdoorCols: sky.outdoorCols};
    return {...last};
  }};
}

/** The bake input digest of the terminal daylight (world/lights.ts stationBakeInput `extra`; '' for every other layout). */
export function terminalDaylightDigest(layout: StationLayout): string {
  const T = layout.terminal;
  if (!T) return '';
  return JSON.stringify(['terminal-daylight-1', layout.seed, T.hall, T.places.court.void, TERMINAL_DAYLIGHT, CANOPY_DIM]);
}
