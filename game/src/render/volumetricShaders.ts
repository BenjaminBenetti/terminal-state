// Iteration 13 (FOG): the volumetric atmosphere as TSL node graphs for three r186's WebGPURenderer (WGSL on the WebGPU
// backend, GLSL ES 3.0 on its WebGL2 fallback — one graph, both backends). Replaces the iteration-06..12 GLSL strings.
// render/volumetric.ts owns the passes; render/atmosphere.ts holds the CPU mirror of every formula.
//
//  march     (half / quarter res, MRT): per pixel, the visible surface from the scene pass depth (checkerboard of the
//            nearest / farthest full-res depth of its block), then a bounded, jittered, quadratically spaced march in FRONT
//            of it through the world-anchored medium (density map x height x moving patch / wisp noise + ground layer,
//            smoke puffs), single in-scattering from the flashlight cone (shadow-mapped), the baked fixture light field
//            (world/lightFieldNode.ts), the muzzle flash and the scatter lights (flares, occlusion-windowed); extinction of
//            dense patches and smoke. out0 = in-scatter rgb + view depth of the surface, out1.r = volumetric transmittance.
//  temporal  (same res, MRT): reprojects each pixel's surface into the previous frame, clamps the history to the current
//            3x3 neighbourhood and rejects it on depth mismatch (no ghosting, no lingering), blends.
//  composite (full res, the RenderPipeline output): depth-aware (bilateral) upsample, then scene x transmittance +
//            in-scatter in LINEAR HDR; the pipeline's output transform tone-maps (ACES, renderer exposure) + sRGB once.
//
// Task gasmask-breach-20261030 (lane GAS): the breached-window gas (world/gas/field.ts) is a separate march term like the
// smoke: its R8 concentration layers (one per level slot, the density map's grid) give extinction GAS.EXT·c, a green tinted
// in-scatter of the same lights and a small ambient emission, shaped by the shared height profile and wisped by the moving
// detail noise. Gated per step by the `gasOn` uniform (TSL If): no gas anywhere = one uniform branch per step.
//
// Task reactor-build-20261101 (lane AIR): THE REACTOR's DEPTH GAS (world/reactor/air.ts) — a 40 m open pit column cannot be
// stratified by the per-storey R8 layers (one band = one layer), so a reactor layout compiles one more march term (MarchOptions
// .depth; every other level builds exactly the previous program): c = the strata table (TABLE_N float samples — a data texture since
// task reactor-submit-roof-fog-20261102, see BINDING BUDGET below — of TABLE_N heights
// over [yLo, yHi], already x (1 − cleared) per zone; the SAME table the exposure reads) inside the layout's x / z rect, with
// mean-1 wisps (the detail noise) and slow horizontal sheets (one stretched noise lookup) so the layers read like B; its own
// thin extinction, tinted scatter of the same lights and a small emission. Gated by the `depthOn` uniform (set when any stratum
// is left), so a cleared pit costs one uniform branch per step; the table changes only when the clearing does.
//
// Task reactor-submit-roof-fog-20261102 (lane FOG): BINDING BUDGET. Every uniformArray is its OWN uniform buffer, and WebGPU's
// default device limit (three requests no higher one) is 12 uniform buffers per shader stage; the march fragment is at exactly 12.
// The strata table used to be one more uniformArray: the reactor / Office-roof variant declared 13, so on WebGPU its pipeline
// layout was rejected, the pass failed and the station rendered without any volumetric fog (WebGL2 drivers with more than 12
// fragment uniform blocks, e.g. llvmpipe, ran it). The table is now a TABLE_N x 1 R32F data texture read with textureLoad
// (depthTableTexture: same Float32 values, same linear interpolation); a new march array must REPLACE one, never add one
// (tests/reactor-x-fog-webgpu-limits.test.ts counts every variant's bindings on both backends).
//
// WGSL uniformity: textureSampleCompare (the flashlight shadow) needs uniform control flow, so the march loop has a
// compile-time trip count, no per-pixel break, and the shadow compare runs unconditionally at the top of each step; every
// other lookup is textureSampleLevel / textureLoad (fine in per-pixel branches).

import * as THREE from 'three';
import {NodeMaterial, type Node} from 'three/webgpu';
import * as TSL from 'three/tsl';
import {RM, lfSlotAt, lightFieldSample, rideMaskInside} from '../world/lightFieldNode';
import {MAX_SLOTS} from '../world/lightField';
import {GAS} from '../world/gas/field';
import {REACTOR_AIR, REACTOR_GAS_LOOK} from '../world/reactor/air'; // task reactor-build-20261101 (lane AIR): the depth gas table size / look
import {SURFACE_AIR} from '../world/surface/airMask'; // task studio-surface-run-opus-rebuild-20261116-020827-01 (lane AIR): the district's outdoor column map
import {BILATERAL_K, DENSITY_MAP_RANGE} from './atmosphere';
import {GLOW_SCATTER_NEAR_M, SCATTER_SLOTS, SMOKE_LIMITS, VIS_WINDOWS} from './smoke';
import {applyAmbientOcclusion, type AoComposite} from './ambientOcclusion'; // task studio-perf-ao-train-continuity-20261110-022206-01 (lane AO)

/** Uniform array sizes (render/smoke.ts SMOKE_LIMITS). */
export const VF_LIMITS = {smoke: SMOKE_LIMITS.emitters, puffsPer: SMOKE_LIMITS.puffsPerEmitter, puffs: SMOKE_LIMITS.emitters * SMOKE_LIMITS.puffsPerEmitter, scatter: SCATTER_SLOTS, windows: VIS_WINDOWS} as const; // (scatter: + the reserved glow-light slots, task studio-reactor-glowing-zombies-20261115-013245-01)

/** Names of the TSL variables that mark our programs (shader-error attribution in the generated GLSL / WGSL). */
export const VF_MARK = {march: 'vfMarchAcc', temporal: 'vfTemporalOut', composite: 'vfCompositeFog'} as const;

// three's per-kind TSL typings reject most mixed chains; the graphs are checked by compiling them for both backends in
// Node (tests/fog-tsl.test.ts) and in the browser.
type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const n = (x: unknown): N => x;
const {
  Fn, If, Loop, clamp, dot, exp, float, floor, getScreenPosition, getViewPosition, int, interleavedGradientNoise, ivec2, length,
  max, min, mix, outputStruct, pow, property, screenCoordinate, select, smoothstep, sqrt, texture, texture3D, textureSize,
  uniform, uniformArray, uv, vec2, vec3, vec4, abs, cos, sin, step,
} = TSL as unknown as Record<string, N>;

const V2 = () => new THREE.Vector2(1, 1), V3 = () => new THREE.Vector3(), V4 = () => new THREE.Vector4(), M4 = () => new THREE.Matrix4();
const arr4 = (k: number) => Array.from({length: k}, V4);

/**
 * Task reactor-submit-roof-fog-20261102 (lane FOG): the depth gas strata table (world/reactor/air.ts, TABLE_N samples) as a TABLE_N x 1
 * single-channel 32-bit float data texture — a sampled texture, NOT one more uniform buffer (the march is at WebGPU's default 12 per
 * stage). Exact Float32 values (the exposure's own table, bit for bit), read with textureLoad only: nearest filters (an R32F texture is
 * not filterable without float32-filterable / OES_texture_float_linear; WebGL2 would call a linear one incomplete), no mipmaps.
 * The writer mutates `image.data` and sets needsUpdate (render/volumetric.ts setDepthGas).
 */
export function depthTableTexture(): THREE.DataTexture {
  const N = REACTOR_AIR.TABLE_N;
  const t = new THREE.DataTexture(new Float32Array(N), N, 1, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace;
  t.name = 'fog-depth-table';
  t.needsUpdate = true;
  return t;
}

/**
 * Every uniform of the three passes (values set per frame by VolumetricAtmosphere.sync; plain objects, no GPU — except the depth
 * table's tiny data texture). Each uniformArray below is its own uniform buffer (binding budget: see the header).
 */
export function createFogUniforms() {
  return {
    // camera / frame
    fullSize: uniform(V2()), lowSize: uniform(V2()),
    projInv: uniform(M4()), camWorld: uniform(M4()), camPos: uniform(V3()),
    near: uniform(0.05), far: uniform(70), maxDist: uniform(36), frame: uniform(0), fogDensity: uniform(0), nearFade: uniform(V2()),
    // medium
    density: uniform(0), heightFalloff: uniform(0.32), refHeight: uniform(1.6), noiseAmount: uniform(1),
    scaleP: uniform(V3()), scaleD: uniform(V3()), offAir: uniform(V3()), offTrack: uniform(V3()), offDet: uniform(V3()),
    cover: uniform(V4()), peak: uniform(2.3), pocketDense: uniform(0.55), detail: uniform(0.4), ground: uniform(V3()), warp: uniform(2),
    ext: uniform(V3()), phase: uniform(V3()),
    mapXform: uniform(new THREE.Vector4(0, 0, 1, 1)), mapFloor: uniform(new THREE.Vector2(0, 1)), mapSlots: uniform(1),
    // Task office-seamless-20261029: per density-map layer [y0, yRange] of its floor heights (render/atmosphere.ts densityLayerRange)
    mapFloors: uniformArray(arr4(MAX_SLOTS), 'vec4'),
    // flashlight
    flashPos: uniform(V3()), flashDir: uniform(new THREE.Vector3(0, 0, -1)), flashCone: uniform(new THREE.Vector2(1, 1)),
    flashColor: uniform(V3()), flashRange: uniform(new THREE.Vector2(30, 1.2)), shadowMatrix: uniform(M4()), shadowBias: uniform(0), shadowOn: uniform(0),
    // fixtures (light field), muzzle
    fieldGain: uniform(0),
    muzzlePos: uniform(V3()), muzzleColor: uniform(V3()), muzzleRange: uniform(new THREE.Vector2(8, 2)),
    // occlusion windows, scatter lights (flares), smoke
    win: uniformArray(arr4(VF_LIMITS.windows), 'vec4'), winY: uniformArray(arr4(VF_LIMITS.windows), 'vec4'),
    scatCount: uniform(0, 'int'), scatPos: uniformArray(arr4(VF_LIMITS.scatter), 'vec4'), scatCol: uniformArray(arr4(VF_LIMITS.scatter), 'vec4'),
    smokeCount: uniform(0, 'int'), smokeBound: uniformArray(arr4(VF_LIMITS.smoke), 'vec4'), smokeTint: uniformArray(arr4(VF_LIMITS.smoke), 'vec4'),
    puff: uniformArray(arr4(VF_LIMITS.puffs), 'vec4'), puffD: uniformArray(new Array<number>(VF_LIMITS.puffs).fill(0), 'float'),
    // task gasmask-breach-20261030: breach gas — on (0 / 1), [extinction / m, scatter albedo, emission, noise], tint (linear)
    gasOn: uniform(0), gasK: uniform(new THREE.Vector4(GAS.EXT, GAS.SCATTER, GAS.EMISSION, GAS.NOISE)), gasTint: uniform(new THREE.Vector3(...GAS.TINT)),
    // task reactor-build-20261101 (lane AIR): the Reactor's depth gas — on (0 / 1), rect [x0, z0, x1, z1], range [yLo, yHi, 1 / (yHi − yLo), 0],
    // the strata table, look [extinction / m, scatter albedo, emission, wisps], sheets [xz scale, y scale, amount, 0], tint (linear)
    // (lane FOG, task reactor-submit-roof-fog-20261102: the table is a data texture node, depthTableTexture — no uniform buffer)
    depthOn: uniform(0), depthRect: uniform(new THREE.Vector4(0, 0, 0, 0)), depthRange: uniform(new THREE.Vector4(0, 1, 1, 0)),
    depthTab: texture(depthTableTexture()),
    depthK: uniform(new THREE.Vector4(REACTOR_GAS_LOOK.ext, REACTOR_GAS_LOOK.scatter, REACTOR_GAS_LOOK.emission, REACTOR_GAS_LOOK.wisps)),
    depthSheet: uniform(new THREE.Vector4(REACTOR_GAS_LOOK.sheetXZ, REACTOR_GAS_LOOK.sheetY, REACTOR_GAS_LOOK.sheets, 0)), depthTint: uniform(new THREE.Vector3(...REACTOR_GAS_LOOK.tint)),
    // task reactor-expansion-20261101 (lane GASLIGHT): the regional term's OUTDOOR part [y0, y1, c, vis] (world/gaslightRules.ts outdoorGasAt:
    // the Office roof deck air / the Reactor's surface air; c 0 = none) and the pit's sky LIGHT SHAFTS — dir (normalised) + on, the pit
    // rect (their bound), [roofY, -, -, fade], [-, -, -, noise scale], [cover, coverSoft, 0, 0], colour x gain; task reactor-submit-roof-
    // fog-20261102 (lane ROOF): + the roof OPENING they fall through [x, z, radius, rim soft] (the beam stripes went with the open top)
    depthOut: uniform(new THREE.Vector4(0, 1, 0, 1)),
    shaftDir: uniform(new THREE.Vector4(0, -1, 0, 0)), shaftRect: uniform(new THREE.Vector4(0, 0, 0, 0)), shaftA: uniform(new THREE.Vector4(0, 6, 0, 0.05)),
    shaftB: uniform(new THREE.Vector4(1, 0.5, 0.7, 0.045)), shaftC: uniform(new THREE.Vector4(0.5, 0.16, 0, 0)), shaftCol: uniform(new THREE.Vector3()),
    shaftHole: uniform(new THREE.Vector4(0, 0, 0, 1)),
    // task reactor-surface-redesign-credits-20261103 (primary): the Reactor's OUTDOOR haze cap [y0, y1, -, on] — the haze term fades out
    // between y0 and y1 over its surface deck (reactor-variant programs only; render/atmosphere.ts AtmosphereParams.skyCap)
    skyCap: uniform(new THREE.Vector4(0, 1, 0, 0)),
    // task studio-surface-run-opus-rebuild-20261116-020827-01 (lane AIR, follow-up 1): the SEALED VEHICLE CAB the eye sits in (world/surface/
    // airMask.ts CabVolume) — centre + heading [x, y, z, yaw], half extents + pitch [hx, hy, hz, pitch] (off: hx = 0). Plain uniforms of the shared group (no
    // uniform buffer of their own); read by the surface variant only: no gas term is drawn inside the cab, everything beyond it as before
    cabC: uniform(new THREE.Vector4(0, 0, 0, 0)), cabH: uniform(new THREE.Vector4(0, 0, 0, 0)),
    // task studio-surface-run-field-followup-20261116-211729-01 (lane FOG): a version-2 district's FOG PRESSURE (world/surface/fogPressure.ts,
    // world/surface/fogAir.ts) — the clear rect [x0, z0, x1, z1], [1 / ramp (0 = off), thickening gain, expo, cap], the bank [y0, y1, -, -].
    // Plain uniforms of the shared group (no uniform buffer of their own); read by the surface variant only
    fogClear: uniform(new THREE.Vector4(0, 0, 0, 0)), fogP: uniform(new THREE.Vector4(0, 0, 1, 1)), fogBank: uniform(new THREE.Vector4(1e4, 2e4, 0, 0)),
    // task studio-surface-military-base-20261128-204709-01 (lane LOOK): a version-3 district's clear region is a UNION (surface.boundary
    // lobes: the access road's corridor, the base compound) — the further clear rects [x0, z0, x1, z1] (FOG_BOUNDARY_MAX_RECTS - 1 of
    // them; an unused one repeats `fogClear`, so v2 is the one rect exactly). Plain vec4 uniforms of the shared group (WebGPU's 12
    // uniform-buffer limit: never a uniformArray)
    fogClear1: uniform(new THREE.Vector4(0, 0, 0, 0)).setName('vfFogClear1'), fogClear2: uniform(new THREE.Vector4(0, 0, 0, 0)).setName('vfFogClear2'),
    fogClear3: uniform(new THREE.Vector4(0, 0, 0, 0)).setName('vfFogClear3'),
    // temporal
    prevView: uniform(M4()), prevProj: uniform(M4()), historyValid: uniform(0), blend: uniform(0.85),
    // composite
    intensity: uniform(1),
  };
}
export type FogUniforms = ReturnType<typeof createFogUniforms>;

/** Data textures the march reads (render/volumetric.ts owns and binds them). */
export interface FogTextures {
  /** Full-res scene depth (the scene pass's DepthTexture). */
  depth: THREE.Texture;
  noise: THREE.Data3DTexture;
  density: THREE.DataArrayTexture;
  air: THREE.DataArrayTexture;
  vis: THREE.DataArrayTexture;
  /** The flashlight's shadow depth texture (compare sampler), or null: no shadow term compiled. */
  shadow: THREE.Texture | null;
  /**
   * Task gasmask-breach-20261030: breach gas concentration, R8, the density map's w / h / slots (render/volumetric.ts
   * allocates it per station). Absent: an all-zero 1x1 stand-in (the same graph; the term stays off).
   */
  gas?: THREE.DataArrayTexture;
  /**
   * Task studio-surface-run-opus-rebuild-20261116-020827-01 (lane AIR): the Surface Run district's outdoor COLUMN MAP (world/surface/airMask.ts:
   * R8, the density map's w x h, nearest, clamp — byte = the column's indoor top in SURFACE_AIR.TOP_STEP). Read by the surface variant only.
   */
  outdoor?: THREE.DataTexture;
}

let outdoorStandIn: THREE.DataTexture | null = null;
/** Task studio-surface-run-opus-rebuild-20261116-020827-01 (lane AIR): 1x1 zero column map (an outdoor column) when FogTextures.outdoor is absent. */
function outdoorPlaceholder(): THREE.DataTexture {
  return (outdoorStandIn ??= outdoorMapTexture(new Uint8Array(1), 1, 1));
}

/**
 * Task studio-surface-run-opus-rebuild-20261116-020827-01 (lane AIR): the district's column map as the march samples it — R8 unsigned byte,
 * NEAREST (the exposure's nearest-cell lookup, bit for bit), clamp to edge (beyond the grid the edge columns continue), no mipmaps.
 */
export function outdoorMapTexture(data: Uint8Array, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.colorSpace = THREE.NoColorSpace;
  t.name = 'fog-surface-columns';
  t.needsUpdate = true;
  return t;
}

let gasStandIn: THREE.DataArrayTexture | null = null;
/** 1x1x1 zero R8 layer (FogTextures.gas absent). */
function gasPlaceholder(): THREE.DataArrayTexture {
  if (gasStandIn) return gasStandIn;
  const t = new THREE.DataArrayTexture(new Uint8Array(1), 1, 1, 1);
  t.format = THREE.RedFormat;
  t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.colorSpace = THREE.NoColorSpace;
  t.name = 'fog-gas-placeholder';
  t.needsUpdate = true;
  return (gasStandIn = t);
}

// ---------------------------------------------------------------------------------------------
// Shared helpers (TSL mirrors of render/atmosphere.ts)

const PI4 = 4 * Math.PI;
/** Henyey-Greenstein. */
const hg = (c: N, g: N): N => float(1).sub(n(g).mul(g)).div(float(PI4).mul(pow(max(float(1).add(n(g).mul(g)).sub(n(g).mul(2).mul(c)), 1e-4), 1.5)));
/** Dual-lobe phase: forward lobe ph.x, backward lobe ph.y, backward weight ph.z. */
const phaseOf = (u: FogUniforms, c: N): N => mix(hg(c, n(u.phase).x), hg(c, n(u.phase).y), n(u.phase).z);
/** three's getDistanceAttenuation. */
const distAtt = (d: N, cutoff: N, decay: N): N => {
  const a = float(1).div(max(pow(max(d, 1e-4), decay), 0.01));
  const q = n(d).div(max(cutoff, 1e-4)).toVar();
  const q2 = q.mul(q);
  const w = clamp(float(1).sub(q2.mul(q2)), 0, 1);
  return select(n(cutoff).greaterThan(0), n(a).mul(w.mul(w)), a);
};

// ---------------------------------------------------------------------------------------------
// March

export interface MarchOptions {
  steps: number;
  /**
   * Task reactor-build-20261101 (lane AIR): compile the Reactor's depth gas term (layout.reactor only; render/volumetric.ts keys the
   * program by it at setStation, before the warm-up). Absent / false: exactly the previous program.
   */
  depth?: boolean;
  /**
   * Task studio-surface-run-opus-rebuild-20261116-020827-01 (lane AIR): with `depth`, the regional term's OUTDOOR part only above each column's
   * indoor top (FogTextures.outdoor: the Surface Run district — sealed interiors never draw the outdoor air). One more sampled texture,
   * no uniform (the column lookup reuses the density map's transform). Absent / false: exactly the previous program.
   */
  surface?: boolean;
}

/** Task reactor-build-20261101 (lane AIR): name of the depth-gas variable (marks the reactor variant of the march). */
export const VF_DEPTH_MARK = 'vfDepthSig';
/** Task studio-surface-run-opus-rebuild-20261116-020827-01 (lane AIR): name of the column-top variable (marks the surface variant). */
export const VF_SURFACE_MARK = 'vfSurfaceTop';
/** Task studio-surface-run-opus-rebuild-20261116-020827-01 (lane AIR, follow-up 1): name of the cab ray interval (marks the cab cut). */
export const VF_CAB_MARK = 'vfCabSpan';
/** Task studio-surface-run-field-followup-20261116-211729-01 (lane FOG): name of the fog-pressure variable (marks the pressure terms). */
export const VF_FOG_MARK = 'vfFogPressure';
/** (lane FOG) Samples of the far term (the pressure fog beyond the march's reach, out to the visible surface) and its farthest reach (m). */
export const VF_FOG_FAR = {samples: 12, maxDist: 420} as const;

/**
 * The march material (two outputs). Rebuilt when the step count or the shadow texture changes (quality change, the
 * flashlight's shadow map appearing).
 */
export function createMarchMaterial(u: FogUniforms, tex: FogTextures, o: MarchOptions): NodeMaterial {
  const STEPS = Math.max(1, Math.round(o.steps));
  const depthT = texture(tex.depth);
  const noiseT = texture3D(tex.noise);
  const densT = texture(tex.density);
  const airT = texture(tex.air);
  const visT = texture(tex.vis);
  const gasT = texture(tex.gas ?? gasPlaceholder());
  const shadowT = tex.shadow ? texture(tex.shadow) : null;
  const outT = o.depth && o.surface ? texture(tex.outdoor ?? outdoorPlaceholder()) : null; // (lane AIR, Surface Run: the column map)
  const out0 = property('vec4'), out1 = property('vec4');

  // occlusion window w (render/smoke.ts): 2D line of sight on the source's storey grid, faded above / below its band
  const windowAt = (p: N, w: N): N => {
    const wn = n(u.win).element(w).toVar();
    const wy = n(u.winY).element(w);
    const wuv = n(p).xz.sub(wn.xy).mul(wn.z).toVar();
    const inside = wuv.x.greaterThanEqual(0).and(wuv.y.greaterThanEqual(0)).and(wuv.x.lessThanEqual(1)).and(wuv.y.lessThanEqual(1));
    const band = smoothstep(n(wy).x.sub(0.35), n(wy).x.add(0.05), n(p).y).mul(float(1).sub(smoothstep(n(wy).y.sub(0.05), n(wy).y.add(0.35), n(p).y)));
    const v = n(visT.sample(clamp(wuv, 0, 1)).depth(int(max(wn.w, 0))).level(0)).r;
    return select(wn.w.lessThan(0), float(1), select(inside, n(v).mul(band), float(0)));
  };

  const march = Fn(() => {
    const uvN = n(uv());
    const lowTexel = floor(uvN.mul(u.lowSize)).toVar();
    // depth of this low-res pixel: checkerboard of the nearest / farthest of its full-res block corners
    const ratio = n(u.fullSize).div(u.lowSize);
    const fmax = n(u.fullSize).sub(1);
    const b0 = clamp(floor(lowTexel.mul(ratio)), vec2(0, 0), fmax).toVar();
    const b1 = clamp(floor(lowTexel.add(1).mul(ratio)).sub(1), b0, fmax).toVar();
    const d00 = n(depthT.load(ivec2(int(b0.x), int(b0.y)))).r;
    const d10 = n(depthT.load(ivec2(int(b1.x), int(b0.y)))).r;
    const d01 = n(depthT.load(ivec2(int(b0.x), int(b1.y)))).r;
    const d11 = n(depthT.load(ivec2(int(b1.x), int(b1.y)))).r;
    const dmin = min(min(d00, d10), min(d01, d11)), dmax = max(max(d00, d10), max(d01, d11));
    const checker = lowTexel.x.add(lowTexel.y).mod(2);
    const depth = n(select(checker.lessThan(0.5), dmin, dmax)).toVar();
    const uvC = lowTexel.add(0.5).div(u.lowSize);
    const viewPos = n(getViewPosition(uvC, depth, u.projInv)).toVar();
    const viewDepth = n(viewPos.z).negate().toVar();
    const world = n(u.camWorld).mul(vec4(viewPos, 1)).xyz;
    const toS = world.sub(u.camPos).toVar();
    const sceneDist = length(toS).toVar();
    const dir = toS.div(max(sceneDist, 1e-4)).toVar();
    const dist = min(sceneDist, u.maxDist).toVar();
    const jit = n(interleavedGradientNoise(n(screenCoordinate).xy.add(n(u.frame).mod(64).mul(5.588238)))).toVar();
    const acc = n(vec3(0, 0, 0)).toVar(VF_MARK.march);
    const tv = n(float(1)).toVar('vfTrans');
    const flashOn = n(u.flashColor).x.add(n(u.flashColor).y).add(n(u.flashColor).z).greaterThan(0);
    const muzzleOn = n(u.muzzleColor).x.add(n(u.muzzleColor).y).add(n(u.muzzleColor).z).greaterThan(0);
    const sc = {p: n(u.scaleP), d: n(u.scaleD)};
    // task studio-surface-run-opus-rebuild-20261116-020827-01 (lane AIR, follow-up 1): the ray's span [tIn, tOut] inside the sealed cab
    // (world/surface/airMask.ts cabRaySpan, the slab test in the cab's own frame; empty when off) — the surface variant only
    let cabSpan: N = null;
    if (outT) {
      const cc = n(u.cabC), ch = n(u.cabH), cs = n(cos(cc.w)).toVar(), sn = n(sin(cc.w)).toVar(), cp = n(cos(ch.w)).toVar(), sp = n(sin(ch.w)).toVar();
      // world -> the cab's frame: the yaw undone, then the pitch (airMask.ts cabRotate)
      const toCab = (v: N): N => {
        const lx = n(v).x.mul(cs).sub(n(v).z.mul(sn)), lz = n(v).x.mul(sn).add(n(v).z.mul(cs));
        return vec3(lx, n(v).y.mul(cp).add(lz.mul(sp)), n(v).y.negate().mul(sp).add(lz.mul(cp)));
      };
      const lo = n(toCab(n(u.camPos).sub(cc.xyz))).toVar();
      const ld = n(toCab(dir)).toVar();
      const inv = n(step(0, ld).mul(2).sub(1)).div(max(abs(ld), 1e-6)).toVar(); // (sign never 0: a parallel axis -> ±1e6)
      const ta = n(ch.xyz.negate().sub(lo)).mul(inv).toVar(), tb = n(ch.xyz.sub(lo)).mul(inv).toVar();
      const t1 = min(ta, tb).toVar(), t2 = max(ta, tb).toVar();
      const tIn = max(max(max(n(t1).x, n(t1).y), n(t1).z), 0).toVar(), tOut = min(min(n(t2).x, n(t2).y), n(t2).z).toVar();
      cabSpan = n(select(n(ch.x).greaterThan(0).and(tOut.greaterThan(tIn)), vec2(tIn, tOut), vec2(1e9, -1))).toVar(VF_CAB_MARK);
    }
    // task studio-surface-run-field-followup-20261116-211729-01 (lane FOG): the fog pressure at a point (world/surface/fogPressure.ts
    // fogPressureAt: metres outside the clear rect / ramp; 0 when off) and what it does to the outdoor air there (world/surface/fogAir.ts:
    // the concentration c0 .. 1 at pressure 1, the visual thickening, both x the bank) — the surface variant only
    const fogAt = (q: N, c0: N, mark = false): {c: N; thick: N} => {
      const fp = n(u.fogP), fb = n(u.fogBank);
      // (task studio-surface-military-base-20261128-204709-01, lane LOOK) metres outside the NEAREST clear rect (fogPressureAt: the
      // min over `clear` + the lobes; the Chebyshev distance to each)
      const outR = (r: N): N => { const cl = n(r); return max(max(max(n(cl.x).sub(n(q).x), n(q).x.sub(cl.z)), max(n(cl.y).sub(n(q).z), n(q).z.sub(cl.w))), 0); };
      const out = min(min(outR(u.fogClear), outR(u.fogClear1)), min(outR(u.fogClear2), outR(u.fogClear3)));
      const pr = n(out.mul(fp.x)).toVar(mark ? VF_FOG_MARK : undefined);
      const bank = float(1).sub(smoothstep(fb.x, fb.y, n(q).y));
      const c = n(c0).add(float(1).sub(c0).mul(clamp(pr, 0, 1)).mul(bank));
      const thick = select(pr.greaterThan(0), float(1).add(n(fp.y).mul(pow(max(min(pr, fp.w), 1e-6), fp.z)).mul(bank)), float(1));
      return {c, thick};
    };
    // (lane FOG) the in-scattered light of the last step: the far term's pressure fog is lit as the march's end was (the surface variant)
    const lastL: N = outT ? n(vec3(0, 0, 0)).toVar('vfFogLight') : null;

    Loop(STEPS, ({i}: {i: N}) => {
      const uu = float(i).add(jit).div(STEPS).toVar();
      const t = n(dist).mul(uu).mul(uu).toVar();
      const w = n(dist).mul(uu).mul(2 / STEPS).toVar();
      const p = n(u.camPos).add(n(dir).mul(t)).toVar();
      // (lane AIR, follow-up 1) 0 inside the sealed cab, 1 everywhere else (the surface variant only)
      const cabKeep: N = cabSpan ? n(float(1).sub(step(n(cabSpan).x, t).mul(step(t, n(cabSpan).y)))).toVar() : null;
      // flashlight shadow FIRST, unconditionally (uniform control flow for textureSampleCompare)
      let shadow: N = float(1);
      if (shadowT) {
        const s4 = n(u.shadowMatrix).mul(vec4(p, 1)).toVar();
        const sw = max(s4.w, 1e-5);
        const c = s4.xyz.div(sw).toVar();
        const suv = vec2(c.x, c.y.oneMinus());
        // assigned to a var at the top of the step: a sample inside select()'s branch would be non-uniform control flow
        const cmp = n(shadowT.sample(clamp(suv, 0, 1)).compare(c.z.add(u.shadowBias))).r.toVar('vfShadowCmp');
        const inFr = s4.w.greaterThan(1e-5).and(c.x.greaterThanEqual(0)).and(c.x.lessThanEqual(1)).and(c.y.greaterThanEqual(0)).and(c.y.lessThanEqual(1)).and(c.z.greaterThanEqual(0)).and(c.z.lessThanEqual(1));
        shadow = n(select(inFr.and(n(u.shadowOn).greaterThan(0.5)), cmp, float(1))).toVar();
      }
      // --- the medium (render/atmosphere.ts mediumAt) ---
      const slot = n(lfSlotAt(p)).toVar();
      const layer = int(min(slot, n(u.mapSlots).sub(1)));
      const muv = n(p).xz.sub(n(u.mapXform).xy).mul(n(u.mapXform).zw).toVar();
      const m = n(densT.sample(muv).depth(layer).level(0)).toVar();
      const mult0 = m.r.mul(DENSITY_MAP_RANGE).toVar();
      const mf = n(u.mapFloors).element(layer).toVar();
      const h = n(p).y.sub(n(mf).x.add(m.g.mul(n(mf).y))).toVar();
      // --- task studio-perf-ao-train-continuity-20261110-022206-01 (lane PORTAL): inside the RIDE MASK's box (world/rideMask.ts) the haze
      // is the plain track-bed tunnel medium whatever rooms the density map has there — its bed multiplier, the box's bed as the floor,
      // the full track draft (render/atmosphere.ts mediumAt `ride`) — the same in a station's portal and in the transit. HAZE ONLY: the
      // gas terms below keep the map's own `m` / `h` / layer (what hurts stays visible). Off: rideIn is false, every value as before.
      const rideIn = n(rideMaskInside(p)).toVar();
      const mult = n(select(rideIn, n(RM.bed).x, mult0)).toVar();
      const hHaze = n(select(rideIn, n(p).y.sub(n(RM.open).w), h)).toVar();
      // --- (end lane PORTAL)
      const hf = clamp(exp(n(u.heightFalloff).negate().mul(hHaze.sub(u.refHeight))), 0.25, 2.5);
      // task reactor-surface-redesign-credits-20261103 (primary; user screenshot "strange fog pillars" on the Reactor's surface): the
      // height profile never drops under 0.25 and the light field lights a whole column, so over the surface deck the haze of the band
      // picked there (the outdoor storey's, the pit's under the aperture) rose into the sky as lamp / beam lit pillars. Above the deck
      // only open air remains: the haze (not the gas, smoke or depth strata) fades out a few metres over it (reactor programs only).
      // (every other program: exactly the previous medium)
      const base0 = (o.depth ? n(u.density).mul(mult).mul(select(n(u.skyCap).w.greaterThan(0.5), float(1).sub(smoothstep(n(u.skyCap).x, n(u.skyCap).y, n(p).y)), float(1)))
        : n(u.density).mul(mult)).toVar();
      const D = n(noiseT.sample(n(p).mul(sc.d).add(u.offDet)).level(0)).toVar();
      const wk = n(u.warp).mul(u.noiseAmount).mul(2);
      const wp = n(p).add(vec3(D.b.sub(0.5).mul(wk), D.r.sub(0.5).mul(wk).mul(0.3), D.a.sub(0.5).mul(wk))).toVar();
      const nAir = n(noiseT.sample(wp.mul(sc.p).add(u.offAir)).level(0)).r;
      const wt = n(select(rideIn, float(1), n(airT.sample(muv).depth(layer).level(0)).r)).toVar(); // (lane PORTAL: the full track draft in the ride box)
      const nPatch = n(nAir).toVar();
      If(wt.greaterThan(0.002), () => {
        const nTrk = n(noiseT.sample(wp.mul(sc.p).add(u.offTrack)).level(0)).r;
        nPatch.assign(mix(nPatch, nTrk, wt));
      });
      const cv = n(u.cover);
      const cover = clamp(cv.x.add(cv.y.mul(mult.sub(1))), 0.03, 0.7).toVar();
      const dense = smoothstep(float(1).sub(cover).sub(cv.z), float(1).sub(cover).add(cv.z), nPatch).toVar();
      const amt = n(u.noiseAmount);
      const pocket = n(cv.w).add(n(u.pocketDense).sub(cv.w).mul(smoothstep(1, 1.6, mult))).toVar();
      const patchF = float(1).add(amt.mul(pocket.add(n(u.peak).sub(pocket).mul(dense)).sub(1)));
      const detailF = float(1).add(amt.mul(u.detail).mul(D.g.sub(0.5)).mul(2));
      const gr = n(u.ground);
      const gh = gr.y.mul(float(1).add(gr.z.mul(D.g.sub(0.5)).mul(2)));
      const groundT = gr.x.mul(mult).mul(exp(max(hHaze, 0).negate().div(max(gh, 0.05)))).mul(float(1).add(amt.mul(dense.mul(1.2).sub(0.7))));
      const sigma = base0.mul(n(hf).mul(patchF).mul(detailF).add(groundT)).toVar();
      const excess = max(sigma.sub(base0.mul(hf)), 0).toVar();
      // --- smoke puffs (tinted scattering, own extinction), gated by their emitter's occlusion window ---
      const smokeTint = n(vec3(0, 0, 0)).toVar();
      const smokeSig = n(float(0)).toVar();
      Loop({start: 0, end: VF_LIMITS.smoke, type: 'int', condition: '<', name: 'k'}, ({k}: {k: N}) => {
        If(k.lessThan(u.smokeCount), () => {
          // the ray interval of the emitter's bounding sphere: puffs are only evaluated inside it
          const sb = n(u.smokeBound).element(k).toVar();
          const oc = n(u.camPos).sub(sb.xyz).toVar();
          const bq = dot(oc, dir).toVar();
          const disc = bq.mul(bq).sub(dot(oc, oc).sub(sb.w.mul(sb.w))).toVar();
          const sq = sqrt(max(disc, 0));
          If(disc.greaterThan(0).and(t.greaterThanEqual(n(bq).negate().sub(sq))).and(t.lessThanEqual(n(bq).negate().add(sq))), () => {
            const st = n(u.smokeTint).element(k).toVar();
            const np = int(st.w);
            const s = n(float(0)).toVar();
            Loop({start: 0, end: VF_LIMITS.puffsPer, type: 'int', condition: '<', name: 'j'}, ({j}: {j: N}) => {
              If(j.lessThan(np), () => {
                const pi = k.mul(VF_LIMITS.puffsPer).add(j).toVar();
                const pf = n(u.puff).element(pi).toVar();
                const dv = n(p).sub(pf.xyz);
                const q = dot(dv, dv).div(max(pf.w.mul(pf.w), 1e-6)).toVar();
                If(q.lessThan(1), () => {
                  const fq = float(1).sub(q);
                  s.addAssign(n(n(u.puffD).element(pi)).mul(fq).mul(fq));
                });
              });
            });
            If(s.greaterThan(0), () => {
              const sk = s.mul(windowAt(p, k.add(VF_LIMITS.scatter))).mul(float(0.45).add(D.g.mul(1.1))).toVar();
              smokeTint.addAssign(st.xyz.mul(sk));
              smokeSig.addAssign(sk);
            });
          });
        });
      });
      // --- task gasmask-breach-20261030: breach gas (world/gas/field.ts), its storey's layer = this step's slot ---
      const gasSig = n(float(0)).toVar('vfGasSig');
      If(n(u.gasOn).greaterThan(0.5), () => {
        // wobble the lookup by the moving detail noise (< half a cell: never reaches a neighbour room through a wall)
        const wob = vec2(D.b.sub(0.5), D.a.sub(0.5)).mul(GAS.WOBBLE * 2);
        const gc = n(gasT.sample(n(p).xz.add(wob).sub(n(u.mapXform).xy).mul(n(u.mapXform).zw)).depth(layer).level(0)).r.toVar();
        If(gc.greaterThan(0.002), () => {
          // the shared height profile (world/gas/field.ts gasProfile) on the density map's local floor / ceiling
          const span = max(m.b.sub(m.g).mul(n(mf).y), 0.5).toVar();
          const prof = float(1).sub(clamp(h.div(span), 0, 1).mul(GAS.HEIGHT_FALLOFF));
          const band = smoothstep(-0.15, 0, h).mul(float(1).sub(smoothstep(span, span.add(0.15), h)));
          const wisp = clamp(float(1).add(n(u.gasK).w.mul(D.g.sub(0.5)).mul(2)), 0, 2);
          gasSig.assign(gc.mul(prof).mul(band).mul(wisp).mul(n(u.gasK).x));
        });
      });
      if (cabKeep) gasSig.mulAssign(cabKeep); // (lane AIR, follow-up 1: the breach / puff gas is never drawn inside the sealed cab either)
      // --- task reactor-build-20261101 (lane AIR): the Reactor's depth gas strata (world/reactor/air.ts table), reactor layouts only ---
      let depthSig: N = null;
      if (o.depth) {
        const NT = REACTOR_AIR.TABLE_N;
        depthSig = n(float(0)).toVar(VF_DEPTH_MARK);
        If(n(u.depthOn).greaterThan(0.5), () => {
          const dr = n(u.depthRect), rg = n(u.depthRange);
          // task reactor-expansion-20261101 (lane GASLIGHT): the rect only (the strata below yHi, the outdoor part above its ramp)
          const inside = n(p).x.greaterThanEqual(dr.x).and(n(p).x.lessThanEqual(dr.z)).and(n(p).z.greaterThanEqual(dr.y)).and(n(p).z.lessThanEqual(dr.w));
          If(inside, () => {
            // linear between the table's samples (the exposure's world/reactor/air.ts tableAt); (lane FOG) two texel loads of the table texture
            const fu = clamp(n(p).y.sub(rg.x).mul(rg.z), 0, 1).mul(NT - 1).toVar();
            const fl = n(min(floor(fu), NT - 2)).toVar();
            const i0 = int(fl).toVar();
            const t0 = n(n(u.depthTab).load(ivec2(i0, int(0)))).r;
            const t1 = n(n(u.depthTab).load(ivec2(i0.add(1), int(0)))).r;
            const dcT = n(select(n(p).y.lessThan(rg.y), mix(t0, t1, fu.sub(fl)), float(0)));
            // (lane GASLIGHT) + the outdoor part c · smoothstep(y0, y1, y) x its visual scale (world/gaslightRules.ts outdoorGasAt)
            const dO = n(u.depthOut);
            let outW: N = float(1);
            let outC: N = n(dO.z);
            if (outT) {
              // task studio-surface-run-opus-rebuild-20261116-020827-01 (lane AIR): x the column's outdoor weight (world/surface/airMask.ts
              // outdoorWeight: the nearest cell's indoor top — the density map's uv — then smoothstep(top − EDGE, top, y)): sealed interiors 0
              const top = n(n(outT.sample(muv).level(0)).r.mul(255 * SURFACE_AIR.TOP_STEP)).toVar(VF_SURFACE_MARK);
              outW = smoothstep(top.sub(SURFACE_AIR.EDGE), top, n(p).y).mul(cabKeep); // (follow-up 1: x 0 inside the sealed cab)
              // (lane FOG) a v2 district: the concentration raised and the look thickened by the fog pressure here (1 / c0 exactly when off)
              const fz = fogAt(p, dO.z, true);
              outC = n(fz.c).mul(fz.thick);
            }
            const dc = n(dcT.add(n(outC).mul(smoothstep(dO.x, dO.y, n(p).y)).mul(dO.w).mul(outW))).toVar();
            If(dc.greaterThan(0.002), () => {
              // slow horizontal sheets (stretched noise, drifting with the air) x the moving wisps — both mean 1 (the exposure is the mean)
              const shv = n(u.depthSheet);
              const sh = n(noiseT.sample(vec3(n(p).x.mul(shv.x), n(p).y.mul(shv.y), n(p).z.mul(shv.x)).add(u.offAir)).level(0)).r;
              const sheets = float(1).add(n(shv.z).mul(n(sh).sub(0.5)).mul(2));
              const wisp = float(1).add(n(u.depthK).w.mul(D.g.sub(0.5)).mul(2));
              depthSig.assign(dc.mul(clamp(sheets.mul(wisp), 0, 2.5)).mul(n(u.depthK).x));
            });
          });
        });
      }
      // --- in-scattering ---
      If((depthSig ? sigma.add(smokeSig).add(gasSig).add(depthSig) : sigma.add(smokeSig).add(gasSig)).greaterThan(0), () => {
        const L = n(vec3(0, 0, 0)).toVar();
        If(flashOn, () => {
          const lv = n(p).sub(u.flashPos).toVar();
          const ld = max(length(lv), 1e-4).toVar();
          const l = lv.div(ld).toVar();
          const spot = smoothstep(n(u.flashCone).x, n(u.flashCone).y, dot(l, u.flashDir)).toVar();
          const nf = smoothstep(n(u.nearFade).x, n(u.nearFade).y, t);
          L.addAssign(n(u.flashColor).mul(spot.mul(nf).mul(distAtt(ld, n(u.flashRange).x, n(u.flashRange).y)).mul(shadow).mul(phaseOf(u, dot(l, n(dir).negate())))));
        });
        If(n(u.fieldGain).greaterThan(0), () => {
          const f = lightFieldSample(p, {slot});
          L.addAssign(n(u.fieldGain).mul(n(f.amb).mul(1 / Math.PI).add(n(f.dirColor).mul(phaseOf(u, dot(f.dir, dir))))));
        });
        If(muzzleOn, () => {
          const mv = n(p).sub(u.muzzlePos).toVar();
          const md = max(length(mv), 1e-4).toVar();
          L.addAssign(n(u.muzzleColor).mul(distAtt(max(md, 0.5), n(u.muzzleRange).x, n(u.muzzleRange).y).mul(phaseOf(u, dot(mv.div(md), n(dir).negate())))));
        });
        // task reactor-expansion-20261101 (lane GASLIGHT): the sky's LIGHT SHAFTS into the pit (reactor-variant programs only;
        // world/gaslightRules.ts shaftAt): toward the sky up to the roof plane — task reactor-submit-roof-fog-20261102 (lane ROOF): inside
        // the roof's single OPENING disc (soft rim; was the whole open top striped by its beams) — x drifting gas patches x the fade with
        // depth; it lights the haze and every gas term like any other light
        if (o.depth) {
          If(n(u.shaftDir).w.greaterThan(0.5), () => {
            const sd = n(u.shaftDir), sr = n(u.shaftRect), sa = n(u.shaftA), sb2 = n(u.shaftB), sc2 = n(u.shaftC), sh0 = n(u.shaftHole);
            const inPit = n(p).x.greaterThanEqual(sr.x).and(n(p).x.lessThanEqual(sr.z)).and(n(p).z.greaterThanEqual(sr.y)).and(n(p).z.lessThanEqual(sr.w)).and(n(p).y.lessThan(sa.x));
            If(inPit, () => {
              const tUp = n(sa.x).sub(n(p).y).toVar();
              const k = tUp.div(max(n(sd.y).negate(), 0.05));
              const q = n(p).xz.sub(vec2(sd.x, sd.z).mul(k)).toVar();
              const dq = n(length(q.sub(vec2(sh0.x, sh0.y)))).toVar();
              If(dq.lessThan(sh0.z), () => {
                const rim = float(1).sub(smoothstep(n(sh0.z).sub(sh0.w), sh0.z, dq));
                const pn = n(noiseT.sample(vec3(q.x.mul(sb2.w), 0.37, q.y.mul(sb2.w)).add(u.offAir)).level(0)).r;
                const openSky = smoothstep(n(sc2.x).sub(sc2.y), n(sc2.x).add(sc2.y), pn);
                const sh = n(rim).mul(openSky).mul(exp(n(sa.w).negate().mul(tUp)));
                L.addAssign(n(u.shaftCol).mul(sh).mul(phaseOf(u, dot(sd.xyz, n(dir).negate()))));
              });
            });
          });
        }
        // scatter lights (thrown flares), occlusion-windowed, no closer than 0.3 m (no singular glow); the reserved glow slots (an
        // irradiated zombie's light, inside its body) no closer than GLOW_SCATTER_NEAR_M
        Loop({start: 0, end: VF_LIMITS.scatter, type: 'int', condition: '<', name: 'k'}, ({k}: {k: N}) => {
          If(k.lessThan(u.scatCount), () => {
            const sp = n(u.scatPos).element(k).toVar();
            const scc = n(u.scatCol).element(k).toVar();
            const sv = n(p).sub(sp.xyz).toVar();
            const sd = max(length(sv), 1e-4).toVar();
            If(sp.w.lessThanEqual(0).or(sd.lessThanEqual(sp.w)), () => {
              const vis = windowAt(p, k);
              const near = select(k.greaterThanEqual(SMOKE_LIMITS.scatterLights), float(GLOW_SCATTER_NEAR_M), float(0.3));
              L.addAssign(scc.xyz.mul(distAtt(max(sd, near), sp.w, scc.w).mul(phaseOf(u, dot(sv.div(sd), n(dir).negate()))).mul(vis)));
            });
          });
        });
        if (lastL) lastL.assign(L); // (lane FOG: the far term's light)
        const tr = n(u.fogDensity).mul(t);
        // gas: tinted single scatter of the same lights + its faint ambient emission (u.gasK.y albedo, .z emission)
        const gasTint = n(u.gasTint).mul(gasSig);
        if (!depthSig) {
          const scat = vec3(sigma, sigma, sigma).add(smokeTint.mul(n(u.ext).z)).add(gasTint.mul(n(u.gasK).y));
          acc.addAssign(L.mul(scat).add(gasTint.mul(n(u.gasK).z)).mul(w.mul(exp(tr.mul(tr).negate())).mul(tv)));
          tv.mulAssign(exp(excess.mul(n(u.ext).x).add(smokeSig.mul(n(u.ext).y)).add(gasSig).mul(w).negate()));
        } else {
          // task reactor-build-20261101 (lane AIR): + the depth strata's own tinted scatter / emission / extinction
          const depthTint = n(u.depthTint).mul(depthSig);
          const scat = vec3(sigma, sigma, sigma).add(smokeTint.mul(n(u.ext).z)).add(gasTint.mul(n(u.gasK).y)).add(depthTint.mul(n(u.depthK).y));
          acc.addAssign(L.mul(scat).add(gasTint.mul(n(u.gasK).z)).add(depthTint.mul(n(u.depthK).z)).mul(w.mul(exp(tr.mul(tr).negate())).mul(tv)));
          tv.mulAssign(exp(excess.mul(n(u.ext).x).add(smokeSig.mul(n(u.ext).y)).add(gasSig).add(depthSig).mul(w).negate()));
        }
      });
    });
    // task studio-surface-run-field-followup-20261116-211729-01 (lane FOG): THE FAR TERM — beyond the march's reach the base outdoor air is
    // the scene fog (world/surface/airFog.ts), but the fog PRESSURE's excess over it continues to the visible surface (VF_FOG_FAR samples:
    // what stands in the outer fog is seen through the fog that is there): the same concentration x thickening as the steps, lit by the
    // last step's light with the outdoor look's scatter / emission / tint, under the scene fog's own attenuation. v2 districts only (1 /
    // ramp > 0); a v1 district / every other program: nothing
    if (outT && lastL) {
      const fp = n(u.fogP), dO = n(u.depthOut);
      If(n(fp.x).greaterThan(0).and(n(u.depthOn).greaterThan(0.5)).and(n(dO.z).greaterThan(0)).and(sceneDist.greaterThan(n(dist).add(0.5))), () => {
        const NF = VF_FOG_FAR.samples;
        const t0 = n(dist).toVar(), dtF = n(max(n(min(sceneDist, VF_FOG_FAR.maxDist)).sub(t0), 0).div(NF)).toVar();
        const tau = n(float(0)).toVar(), inS = n(float(0)).toVar();
        Loop(NF, ({i}: {i: N}) => {
          const tf = n(t0).add(n(float(i).add(0.5)).mul(dtF)).toVar();
          const q = n(u.camPos).add(n(dir).mul(tf)).toVar();
          const fz = fogAt(q, dO.z);
          const sig = n(max(n(fz.c).mul(fz.thick).sub(dO.z), 0)).mul(smoothstep(dO.x, dO.y, n(q).y)).mul(dO.w).mul(n(u.depthK).x).toVar();
          const trF = n(u.fogDensity).mul(tf);
          const a = float(1).sub(exp(sig.mul(dtF).negate()));
          inS.addAssign(a.mul(exp(tau.negate())).mul(exp(trF.mul(trF).negate())));
          tau.addAssign(sig.mul(dtF));
        });
        const rad = n(u.depthTint).mul(n(lastL).mul(n(u.depthK).y).add(n(u.depthK).z));
        acc.addAssign(rad.mul(inS).mul(tv));
        tv.mulAssign(exp(tau.negate()));
      });
    }
    out0.assign(vec4(acc, viewDepth));
    out1.assign(vec4(tv, 0, 0, 1));
    return vec4(0, 0, 0, 0);
  });

  const mat = new NodeMaterial();
  mat.name = 'volumetric-march';
  mat.colorNode = march();
  mat.outputNode = outputStruct(out0, out1);
  mat.depthTest = false;
  mat.depthWrite = false;
  mat.blending = THREE.NoBlending;
  return mat;
}

/**
 * Texture size as a SIGNED ivec2 var. three r186 types textureSize() as uvec2, but GLSL ES 3.0's textureSize returns ivec2
 * and three emits it without a cast, so arithmetic on the raw node (`size - 1`, clamp against ivec2 texel coordinates)
 * produced `ivec2 - uvec2` = a WebGL2 compile error ("no operation for highp ivec2 and const uvec2"; the fallback fog
 * never ran). The explicit conversion is ivec2(ivec2) in GLSL and vec2<i32>(vec2<u32>) in WGSL.
 */
const texSize = (t: N): N => ivec2(textureSize(t)).toVar();

// ---------------------------------------------------------------------------------------------
// Temporal accumulation

/** Temporal material: `cur0/cur1` = the march targets' textures, `hist0/hist1` = texture nodes swapped per frame (ping-pong). */
export function createTemporalMaterial(u: FogUniforms, cur0: THREE.Texture, cur1: THREE.Texture, hist0: N, hist1: N): NodeMaterial {
  const c0 = texture(cur0), c1 = texture(cur1);
  const o0 = property('vec4'), o1 = property('vec4');
  const temporal = Fn(() => {
    const uvN = n(uv());
    const size = n(texSize(c0));
    const px = ivec2(floor(uvN.mul(vec2(size)))).toVar();
    const hi = n(size).sub(1);
    const cur = n(c0.load(px)).toVar();
    const curT = n(c1.load(px)).r.toVar();
    const mn = n(cur.rgb).toVar(), mx = n(cur.rgb).toVar();
    const mnT = n(curT).toVar(), mxT = n(curT).toVar();
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (!i && !j) continue;
      const q = clamp(px.add(ivec2(i, j)), ivec2(0, 0), hi);
      const c = n(c0.load(q)).rgb;
      const ct = n(c1.load(q)).r;
      mn.assign(min(mn, c)); mx.assign(max(mx, c));
      mnT.assign(min(mnT, ct)); mxT.assign(max(mxT, ct));
    }
    const outc = n(cur.rgb).toVar(VF_MARK.temporal), outT = n(curT).toVar();
    If(n(u.historyValid).greaterThan(0.5), () => {
      const uvC = vec2(px).add(0.5).div(vec2(size));
      const ray = n(getViewPosition(uvC, float(0.5), u.projInv)).toVar();
      const vpos = ray.mul(n(cur.a).div(max(ray.z.negate(), 1e-4)));
      const wpos = n(u.camWorld).mul(vec4(vpos, 1)).toVar();
      const pv = n(u.prevView).mul(wpos).toVar();
      const puv = n(getScreenPosition(pv.xyz, u.prevProj)).toVar();
      const pdepth = pv.z.negate();
      If(pdepth.greaterThan(1e-4).and(puv.x.greaterThanEqual(0)).and(puv.x.lessThanEqual(1)).and(puv.y.greaterThanEqual(0)).and(puv.y.lessThanEqual(1)), () => {
        const hs = n(n(hist0).sample(puv).level(0)).toVar();
        const hT = n(n(hist1).sample(puv).level(0)).r;
        const rel = n(hs.a).sub(pdepth).abs().div(max(pdepth, 0.1));
        const k = n(u.blend).mul(float(1).sub(smoothstep(0.04, 0.12, rel))).toVar();
        outc.assign(mix(cur.rgb, clamp(hs.rgb, mn, mx), k));
        outT.assign(mix(curT, clamp(hT, mnT, mxT), k));
      });
    });
    o0.assign(vec4(outc, cur.a));
    o1.assign(vec4(outT, 0, 0, 1));
    return vec4(0, 0, 0, 0);
  });
  const mat = new NodeMaterial();
  mat.name = 'volumetric-temporal';
  mat.colorNode = temporal();
  mat.outputNode = outputStruct(o0, o1);
  mat.depthTest = false;
  mat.depthWrite = false;
  mat.blending = THREE.NoBlending;
  return mat;
}

// ---------------------------------------------------------------------------------------------
// Composite (RenderPipeline output, linear HDR; the pipeline tone-maps after it)

/**
 * scene x transmittance + in-scatter x intensity, with the depth-aware upsample of the low-res fog. `sceneColor` /
 * `sceneDepth`: the scene pass texture nodes (loaded FIRST so the scene pass is ordered before the fog pass);
 * `fog0` / `fog1`: the fog pass's texture nodes (in-scatter + view depth, transmittance).
 * Task studio-perf-ao-train-continuity-20261110-022206-01 (lane AO): `ao` (render/ambientOcclusion.ts) = the ambient occlusion
 * lookup, applied to the SCENE colour before the fog (in-scatter is never darkened), behind its `aoOn` gate; absent: exactly the
 * previous composite.
 */
export function createCompositeNode(u: FogUniforms, sceneColor: N, sceneDepth: N, fog0: N, fog1: N, ao?: AoComposite): Node {
  return Fn(() => {
    const uvN = n(uv());
    const fsize = n(texSize(sceneDepth));
    const px = ivec2(floor(uvN.mul(vec2(fsize)))).toVar();
    const d = n(n(sceneDepth).load(px)).r.toVar();
    const sc = n(n(sceneColor).load(px)).toVar();
    // view depth of this full-res pixel (positive)
    const vp = n(getViewPosition(uvN, d, u.projInv));
    const z = n(vp.z).negate().toVar();
    const lsize = n(texSize(fog0));
    const lp = uvN.mul(vec2(lsize)).sub(0.5).toVar();
    const lb = floor(lp).toVar();
    const fr = lp.sub(lb).toVar();
    const lhi = n(lsize).sub(1);
    const acc = n(vec3(0, 0, 0)).toVar(VF_MARK.composite), accT = n(float(0)).toVar(), wsum = n(float(0)).toVar();
    const best = n(vec3(0, 0, 0)).toVar(), bestT = n(float(1)).toVar(), bestDz = n(float(1e9)).toVar();
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const q = clamp(ivec2(int(lb.x).add(i), int(lb.y).add(j)), ivec2(0, 0), lhi);
      const s = n(n(fog0).load(q)).toVar();
      const st = n(n(fog1).load(q)).r.toVar();
      const wb = n(i ? fr.x : float(1).sub(fr.x)).mul(j ? fr.y : float(1).sub(fr.y));
      const dz = n(s.a).sub(z).abs().div(max(z, 0.05)).toVar();
      const wgt = max(wb, 1e-3).mul(exp(dz.mul(-BILATERAL_K))).toVar();
      acc.addAssign(s.rgb.mul(wgt));
      accT.addAssign(st.mul(wgt));
      wsum.addAssign(wgt);
      If(dz.lessThan(bestDz), () => { bestDz.assign(dz); best.assign(s.rgb); bestT.assign(st); });
    }
    const ok = wsum.greaterThan(1e-4);
    const fog = n(select(ok, acc.div(max(wsum, 1e-4)), best)).mul(u.intensity);
    const tv = mix(float(1), clamp(select(ok, accT.div(max(wsum, 1e-4)), bestT), 0, 1), clamp(u.intensity, 0, 1));
    const surf = ao ? applyAmbientOcclusion(ao, sc.rgb, d, z, uvN) : sc.rgb; // (lane AO)
    return vec4(n(surf).mul(tv).add(fog), 1);
  })() as unknown as Node;
}
