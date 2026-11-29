// Task studio-surface-military-base-20261128-204709-01 (lane LOOK): GREEN GAS PARITY for a version-3 district's UNION clear region (root
// CLAUDE.md "Toxic gas is always VISIBLE green volumetric fog": one source of truth for what hurts and what shows; a new gas shape ships
// with a visibility test). The boundary's clear region is `clear` + its lobes (the access road's corridor, the base compound):
// world/surface/fogPressure.ts fogPressureAt takes the nearest clear rect — and so must the volumetric surface variant's pressure term
// (render/volumetricShaders.ts fogAt: plain vec4 uniforms fogClear + fogClear1..3, the min of the Chebyshev distances; WebGPU's 12
// uniform-buffer limit: never a uniformArray) and the in-engine fallback (the scene fog at the eye: airMask.ts surfacePressureAt). On the
// synthetic district (tests/helpers/surfaceAirFixture.ts) given a v3-shaped boundary, with the REAL gas system, the REAL Surface air
// runtime and a REAL VolumetricAtmosphere:
//  - the uniforms carry every clear rect (an unused slot repeats `clear`; v2 = the one rect, v1 = off);
//  - the march's near term mirrored from ITS OWN uniforms == surfaceOutdoorGasAt x fogThicken(fogPressureAt) at every sampled point,
//    the road corridor and the compound included (clear there: the base look exactly), the exposure the same field;
//  - the far term is 0 in the lobes, rising in the SOLID pockets beside them; the pass OFF: the scene fog at the eye follows the union;
//  - the surface program reads the four rects with no new uniform buffer or texture, WGSL and GLSL;
//  - on GEN's REAL v3 districts (three hosts): the uniforms are the record's clear + lobes; the shader's pressure from them equals the CPU
//    field over a 2 m lattice of the whole walk bounding box and its ramp (exactly in double precision, within f32 rounding in single);
//    the road corridor and the compound are clear in the march AND the fallback, the SOLID pockets beside them fogged in both.
import {beforeAll, describe, expect, it} from 'vitest';
import * as THREE from 'three';
import {installCanvasShim} from './helpers/canvas2d';
import {fakeEnvTextures} from './helpers/openablesFixture';
import {compileQuad} from './helpers/fogCompile';
import {SA_AT, surfaceAirFixture, surfaceAirGame} from './helpers/surfaceAirFixture';
import {CELL} from '../src/gen/grid';
import type {StationLayout} from '../src/gen/stationTypes';
import {FOG_BOUNDARY_MAX_RECTS, type SurfaceBoundary} from '../src/gen/surface/surfaceTypes';
import {WorldMaterials} from '../src/world/materials';
import {ATMOSPHERE_QUALITY} from '../src/render/atmosphere';
import {VolumetricAtmosphere} from '../src/render/volumetric';
import {VF_DEPTH_MARK, VF_FOG_MARK, createFogUniforms, createMarchMaterial, outdoorMapTexture} from '../src/render/volumetricShaders';
import {SURFACE_AIR, SURFACE_GAS_LOOK, surfaceOutdoorGasAt, surfaceOutdoorMap, surfacePressureAt} from '../src/world/surface/airMask';
import {clearRectsOf, fogPressureAt} from '../src/world/surface/fogPressure';
import {fogConcentration, fogDensity, fogThicken} from '../src/world/surface/fogAir';
import {generateSurfaceDistrict} from '../src/gen/surface/index';
import type {SurfaceHost} from '../src/gen/surface/surfaceRun';
import type {SRect} from '../src/gen/surface/surfaceTypes';

installCanvasShim(false);
let mats: WorldMaterials;
beforeAll(() => { mats = new WorldMaterials(fakeEnvTextures(), 7, {w: 1.2, h: 0.19, d: 0.17}); });

/**
 * The fixture's v2 test boundary (tests/surface-fog-parity.test.ts) made a v3 union: a ROAD CORRIDOR out east between B1 and B2 and a
 * COMPOUND beyond B2 (a short ramp so the 60 x 42 m fixture holds pressures past the cap in its pockets).
 */
const CLEAR = {x0: 20, z0: 16, x1: 40, z1: 28};
const CORRIDOR = {x0: 40, z0: 21, x1: 55, z1: 25}, COMPOUND = {x0: 51, z0: 27, x1: 59, z1: 41};
const V2: SurfaceBoundary = {clear: CLEAR, ramp: 8, edge: {x0: 0.5, z0: 0.5, x1: 59.5, z1: 41.5}};
const V3: SurfaceBoundary = {...V2, lobes: [CORRIDOR, COMPOUND], walk: [{x0: 0.5, z0: 0.5, x1: 59.5, z1: 41.5}]};
const withBoundary = (b: SurfaceBoundary): StationLayout => { const L = surfaceAirFixture(); (L.surface as {boundary?: SurfaceBoundary}).boundary = structuredClone(b); return L; };
const sstep = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The shader's fogAt from the uniforms: metres outside the NEAREST of the four rect slots x 1 / ramp, then c / thick (as v2). */
function fogTerms(f: ReturnType<VolumetricAtmosphere['fogDebug']>, c0: number, x: number, y: number, z: number): {c0: number; thick: number; p: number} {
  const [inv, gain, expo, cap] = f.p, [b0, b1] = f.bank;
  const out = Math.min(...f.rects.map(([x0, z0, x1, z1]) => Math.max(x0 - x, x - x1, z0 - z, z - z1, 0)));
  const p = out * inv, bank = 1 - sstep(b0, b1, y);
  const c = c0 + (1 - c0) * Math.min(1, Math.max(0, p)) * bank;
  const thick = p > 0 ? 1 + gain * Math.pow(Math.max(Math.min(p, cap), 1e-6), expo) * bank : 1;
  return {c0: c, thick, p};
}

/** CPU mirror of the surface variant's NEAR-term outdoor density from EXACTLY what the march reads (column bytes + uniforms). */
function marchNear(atmo: VolumetricAtmosphere, x: number, y: number, z: number): number {
  const s = atmo.surfaceDebug(), d = atmo.depthDebug(), f = atmo.fogDebug();
  if (!s.compiled || !d.on || !d.outdoor || !s.texture) return 0;
  const [rx0, rz0, rx1, rz1] = d.rect;
  if (x < rx0 || x > rx1 || z < rz0 || z > rz1) return 0;
  const img = s.texture.image as {width: number; height: number; data: Uint8Array};
  const cx = Math.min(img.width - 1, Math.max(0, Math.floor(x / CELL))), cy = Math.min(img.height - 1, Math.max(0, Math.floor(z / CELL)));
  const top = img.data[cy * img.width + cx] * SURFACE_AIR.TOP_STEP;
  const o = d.outdoor, {c0, thick} = fogTerms(f, o.c, x, y, z);
  return c0 * thick * sstep(o.y0, o.y1, y) * sstep(top - SURFACE_AIR.EDGE, top, y);
}

/** The FAR term's extinction at an open point (the excess over the base air). */
function marchFar(atmo: VolumetricAtmosphere, x: number, y: number, z: number): number {
  const d = atmo.depthDebug(), f = atmo.fogDebug(), o = d.outdoor!;
  if (!(f.p[0] > 0)) return 0;
  const {c0: c, thick} = fogTerms(f, o.c, x, y, z);
  return Math.max(c * thick - o.c, 0) * sstep(o.y0, o.y1, y) * o.vis * d.look.ext;
}

/** Street points: the city's clear rect, the road corridor, the compound, the SOLID-side pockets beside them, the far corners. */
const IN_LOBES: [number, number][] = [[44, 23], [48, 22], [53.5, 23.5], [52, 30], [55, 35], [58, 40]];
const POCKETS: [number, number][] = [[56, 12], [54, 3], [45, 40], [58, 18], [3, 3], [4, 38], [16, 23], [28, 40]];
const POINTS: [number, number][] = [[SA_AT.street.x, SA_AT.street.z], [21, 23], ...IN_LOBES, ...POCKETS];
const HEIGHTS = [0.3, 1.6, 2.5, 5, 8.5, 20];

describe('surface fog union parity: the uniforms are every clear rect', () => {
  it('v3: [clear, corridor, compound, clear]; v2: the one rect in every slot; v1: off', () => {
    expect(V3.lobes!.length).toBeLessThanOrEqual(FOG_BOUNDARY_MAX_RECTS - 1);
    const r = (q: {x0: number; z0: number; x1: number; z1: number}) => [q.x0, q.z0, q.x1, q.z1];
    const g3 = surfaceAirGame(withBoundary(V3), mats), f3 = g3.atmo.fogDebug();
    expect(f3.rects).toEqual([r(CLEAR), r(CORRIDOR), r(COMPOUND), r(CLEAR)]);
    expect(f3.clear).toEqual(r(CLEAR));
    expect(f3.p[0]).toBeCloseTo(1 / V3.ramp, 7);
    const f2 = surfaceAirGame(withBoundary(V2), mats).atmo.fogDebug();
    expect(f2.rects).toEqual([r(CLEAR), r(CLEAR), r(CLEAR), r(CLEAR)]);
    const v1 = surfaceAirGame(surfaceAirFixture(), mats).atmo.fogDebug();
    expect(v1.p[0]).toBe(0);
    expect(v1.rects).toEqual([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
    // a new world without a boundary resets every slot
    g3.atmo.setStation(surfaceAirFixture(), null);
    expect(g3.atmo.fogDebug().rects).toEqual(v1.rects);
  });
});

describe('surface fog union parity: what hurts is what shows over the union', () => {
  it('the march near term == surfaceOutdoorGasAt x fogThicken(fogPressureAt) everywhere; the exposure the same field', () => {
    const L = withBoundary(V3), g = surfaceAirGame(L, mats), m = surfaceOutdoorMap(L)!;
    expect(m.boundary).toEqual(V3);
    for (const [x, z] of POINTS) {
      for (const y of HEIGHTS) {
        const want = surfaceOutdoorGasAt(m, x, y, z) * fogThicken(fogPressureAt(V3, x, z), y);
        expect(marchNear(g.atmo, x, y, z), `march at ${x},${y},${z}`).toBeCloseTo(want, 5);
        // the shader's pressure is the field's (the nearest rect)
        expect(fogTerms(g.atmo.fogDebug(), 0, x, y, z).p).toBeCloseTo(fogPressureAt(V3, x, z), 9);
      }
      const e = g.eyeAt(x, z);
      expect(e.outdoor, `exposure at ${x},${z}`).toBeCloseTo(surfaceOutdoorGasAt(m, x, 1.6, z), 9);
      expect(e.pressure).toBeCloseTo(surfacePressureAt(m, x, 1.6, z), 9);
    }
  });

  it('the road corridor and the compound are clear (the base look, nothing breathed extra); without the lobes they would be in the ramp', () => {
    const g = surfaceAirGame(withBoundary(V3), mats), g2 = surfaceAirGame(withBoundary(V2), mats);
    for (const [x, z] of IN_LOBES) {
      expect(fogPressureAt(V3, x, z)).toBe(0);
      expect(fogPressureAt(V2, x, z), `${x},${z} is outside v2's clear`).toBeGreaterThan(0.3);
      expect(marchNear(g.atmo, x, 1.6, z)).toBeCloseTo(SURFACE_AIR.C, 6);
      expect(marchFar(g.atmo, x, 1.6, z)).toBe(0);
      expect(g.eyeAt(x, z).pressure).toBe(0);
      // the v2 boundary there: thicker, drawn and breathed (the lobes really are what clears it)
      expect(marchNear(g2.atmo, x, 1.6, z)).toBeGreaterThan(SURFACE_AIR.C * 1.2);
      expect(g2.eyeAt(x, z).pressure).toBeGreaterThan(0);
    }
  });

  it('the SOLID-side pockets beside the lobes keep their pressure fog: drawn thicker, the far term rising, breathed alike', () => {
    const L = withBoundary(V3), g = surfaceAirGame(L, mats), m = surfaceOutdoorMap(L)!;
    let n = 0;
    for (const [x, z] of POCKETS) {
      const p = fogPressureAt(V3, x, z);
      expect(p, `${x},${z}`).toBeGreaterThan(0);
      if (surfacePressureAt(m, x, 1.6, z) <= 0) continue;
      n++;
      expect(marchNear(g.atmo, x, 1.6, z)).toBeGreaterThan(SURFACE_AIR.C);
      expect(marchFar(g.atmo, x, 1.6, z)).toBeGreaterThan(0);
      expect(g.eyeAt(x, z).outdoor).toBeCloseTo(fogConcentration(SURFACE_AIR.C, p, 1.6), 9);
    }
    expect(n).toBeGreaterThanOrEqual(6);
    // walking out of the corridor sideways into its pocket: the fog thickens monotonically with the distance from the nearest clear rect
    let prev = 0;
    for (let z = 23; z >= 1; z -= 0.5) {
      const d = marchNear(g.atmo, 47, 1.6, z);
      if (z >= CORRIDOR.z0) expect(d).toBeCloseTo(SURFACE_AIR.C, 6);
      if (z > 20.5 || z < 5.5) { expect(d).toBeGreaterThanOrEqual(prev - 1e-6); prev = d; } // (B1's sealed column between: no gas)
    }
    // (B1 x 32..50, z 6..20 lies beside the corridor: its sealed column draws nothing)
    expect(marchNear(g.atmo, 41, 1.6, 13)).toBe(0);
    expect(prev / SURFACE_AIR.C).toBeGreaterThan(1.5);
    // the far term over the whole union is 0 inside clear rects only
    expect(marchFar(g.atmo, 30, 1.6, 22)).toBe(0);
    expect(marchFar(g.atmo, 54, 1.6, 23)).toBe(0);
    expect(marchFar(g.atmo, 57, 1.6, 12)).toBeGreaterThan(0);
    expect(SURFACE_GAS_LOOK.ext).toBeGreaterThan(0);
  });
});

describe('surface fog union parity: the in-engine fallback (the volumetric pass off) follows the union', () => {
  it('pass OFF: the scene fog at the eye is the base murk in the corridor / compound and thicker in the pockets beside them', () => {
    const off = surfaceAirGame(withBoundary(V3), mats, {active: false}), off2 = surfaceAirGame(withBoundary(V2), mats, {active: false});
    const read = (g: ReturnType<typeof surfaceAirGame>, x: number, z: number) => { g.eyeAt(x, z); const f = g.h.scene.fog as THREE.FogExp2; return {d: f.density, g: f.color.g, p: g.air.fog.p}; };
    const base = read(off, 28, 23);
    expect(base.p).toBe(0);
    const m = surfaceOutdoorMap(off.h.layout)!;
    for (const [x, z] of IN_LOBES) {
      const f = read(off, x, z);
      expect(f.p).toBe(0);
      expect(f.d).toBeCloseTo(base.d, 9);
      // a v2 boundary there would thicken it: the union is what the fallback reads
      expect(read(off2, x, z).d).toBeGreaterThan(base.d);
    }
    const pocket = read(off, 56, 12);
    expect(pocket.p).toBeCloseTo(surfacePressureAt(m, 56, 1.6, 12), 9);
    expect(pocket.p).toBeGreaterThan(0);
    expect(pocket.d).toBeGreaterThan(base.d);
    // and back into the compound: thinned back to the base murk exactly
    expect(read(off, 55, 35).d).toBeCloseTo(base.d, 9);
    // the mask never hides it
    off.sys.protection = () => true;
    expect(read(off, 56, 12).d).toBeCloseTo(pocket.d, 9);
    expect(clearRectsOf(V3)).toEqual([CLEAR, CORRIDOR, COMPOUND]);
  });
});

describe('surface fog union parity: the surface program reads four plain rect uniforms within WebGPU\'s limits, both backends', () => {
  const wgsl = (src: string) => ({uniformBuffers: (src.match(/var<uniform>/g) ?? []).length, textures: (src.match(/^@binding\(.*\) var \w+ : texture_/gm) ?? []).length});
  const glsl = (src: string) => ({uniformBuffers: (src.match(/^(layout\(\s*std140\s*\)\s*)?uniform\s+\w+\s*\{/gm) ?? []).length,
    textures: (src.match(/^uniform\s+(highp\s+|mediump\s+|lowp\s+)?\w*sampler\w*\s+\w+;/gm) ?? []).length});
  const textures = (outdoor: boolean) => {
    const arr = (c: number) => new THREE.DataArrayTexture(new Uint8Array(4 * c), 1, 1, 4);
    const gas = new THREE.DataArrayTexture(new Uint8Array(4 * 4 * 3), 4, 4, 3);
    gas.format = THREE.RedFormat;
    return {depth: new THREE.DepthTexture(8, 8), noise: new THREE.Data3DTexture(new Uint8Array(64), 2, 2, 4), density: arr(4), air: arr(1), vis: arr(1), shadow: null, gas,
      ...(outdoor ? {outdoor: outdoorMapTexture(new Uint8Array(16), 4, 4)} : {})};
  };
  it('the further rects in the surface variant only; no new uniform buffer / texture (<= 12 / 16)', () => {
    for (const backend of ['wgsl', 'glsl'] as const) {
      const count = backend === 'wgsl' ? wgsl : glsl;
      for (const steps of [ATMOSPHERE_QUALITY.low.steps, ATMOSPHERE_QUALITY.high.steps]) {
        const depth = compileQuad(createMarchMaterial(createFogUniforms(), textures(false), {steps, depth: true}), backend);
        const surf = compileQuad(createMarchMaterial(createFogUniforms(), textures(true), {steps, depth: true, surface: true}), backend);
        const tag = `${backend} steps=${steps}`;
        expect(surf.fragment, tag).toContain(VF_FOG_MARK);
        for (const k of [1, 2, 3]) expect(surf.fragment, `${tag}: rect ${k}`).toContain(`vfFogClear${k}`);
        expect(depth.fragment).toContain(VF_DEPTH_MARK);
        for (const k of [1, 2, 3]) expect(depth.fragment).not.toContain(`vfFogClear${k}`);
        const a = count(depth.fragment), b = count(surf.fragment);
        expect(b.uniformBuffers, `${tag}: no new uniform buffer`).toBe(a.uniformBuffers);
        expect(b.textures, `${tag}: only the column map`).toBe(a.textures + 1);
        expect(b.uniformBuffers).toBeLessThanOrEqual(12);
        expect(b.textures).toBeLessThanOrEqual(16);
      }
    }
  });
});

/** The shader's pressure from the uniforms with every operation rounded to f32 (the GPU's arithmetic: positions, rects, 1 / ramp). */
function shaderPressureF32(f: ReturnType<VolumetricAtmosphere['fogDebug']>, x: number, z: number): number {
  const F = Math.fround, X = F(x), Z = F(z);
  let out = Infinity;
  for (const [x0, z0, x1, z1] of f.rects) out = Math.min(out, Math.max(F(F(x0) - X), F(X - F(x1)), F(F(z0) - Z), F(Z - F(z1)), 0));
  return F(F(out) * F(f.p[0]));
}

describe('surface fog union parity: GEN\'s real v3 districts', () => {
  const CASES: [SurfaceHost, number][] = [['subway', 3], ['office', 2], ['mall', 8]];
  for (const [host, seed] of CASES) {
    it(`${host} ${seed}: the march's pressure is the field's over the whole district; corridor / compound clear, pockets fogged, the fallback alike`, () => {
      const L = generateSurfaceDistrict(host, {levelSeed: seed, surfaceVersion: 2, districtVersion: 3});
      const S = L.surface!, B = S.boundary!, base = S.base!, tag = `${host} ${seed} (${base.side})`;
      expect(B.lobes!.length, tag).toBeLessThanOrEqual(FOG_BOUNDARY_MAX_RECTS - 1);
      const g = surfaceAirGame(L, mats), f = g.atmo.fogDebug(), m = surfaceOutdoorMap(L)!;
      const r = (q: SRect) => [q.x0, q.z0, q.x1, q.z1];
      const slots = [B.clear, ...B.lobes!];
      while (slots.length < FOG_BOUNDARY_MAX_RECTS) slots.push(B.clear);
      expect(f.rects, tag).toEqual(slots.map(r));
      expect(f.p[0]).toBeCloseTo(1 / B.ramp, 9);
      // the whole district on a 2 m lattice (+ a ramp beyond the walk's bounding box): the shader formula from the uniforms vs the field
      const E = B.edge;
      let err64 = 0, err32 = 0, errD = 0, n = 0;
      for (let z = E.z0 - B.ramp + 0.31; z < E.z1 + B.ramp; z += 2) for (let x = E.x0 - B.ramp + 0.31; x < E.x1 + B.ramp; x += 2) {
        const cpu = fogPressureAt(B, x, z), t = fogTerms(f, SURFACE_AIR.C, x, 1.6, z);
        err64 = Math.max(err64, Math.abs(t.p - cpu));
        err32 = Math.max(err32, Math.abs(shaderPressureF32(f, x, z) - cpu));
        errD = Math.max(errD, Math.abs((t.c0 / SURFACE_AIR.C) * t.thick - fogDensity(SURFACE_AIR.C, cpu, 1.6)));
        n++;
      }
      expect(n, tag).toBeGreaterThan(100_000);
      expect(err64, `${tag}: pressure (f64)`).toBeLessThan(1e-12);
      expect(err32, `${tag}: pressure (f32)`).toBeLessThan(2e-5);
      expect(errD, `${tag}: visual density`).toBeLessThan(1e-9);
      // named points: the road corridor (its centre line, the city's clear rect to the gate), the compound (the gate, the helipad, the
      // parade ground, every building zone's centre)
      const road = S.streets.find(st => st.id === base.road[0])!;
      const onRoad: [number, number][] = [0.15, 0.5, 0.85].map(t => [road.ax + (road.bx - road.ax) * t, road.az + (road.bz - road.az) * t]);
      const inBase: [number, number][] = [[base.gate.x + (base.fence.x0 + base.fence.x1 - 2 * base.gate.x) * 0.05, base.gate.z + (base.fence.z0 + base.fence.z1 - 2 * base.gate.z) * 0.05],
        ...(base.helipad ? [[base.helipad.x, base.helipad.z] as [number, number]] : []),
        ...base.zones.filter(z => z.role === 'parade' || z.role === 'motor-pool').map(z => [(z.rect.x0 + z.rect.x1) / 2, (z.rect.z0 + z.rect.z1) / 2] as [number, number])];
      // pockets: 20 / 60 m off the compound's lobe sideways (along the side) — beyond it laterally, outside the city's clear rect
      const lobe = B.lobes![B.lobes!.length - 1], ns = base.side === 'N' || base.side === 'S';
      const pockets: [number, number][] = [20, 60].flatMap(d => ns
        ? [[lobe.x0 - d, (lobe.z0 + lobe.z1) / 2], [lobe.x1 + d, (lobe.z0 + lobe.z1) / 2]] as [number, number][]
        : [[(lobe.x0 + lobe.x1) / 2, lobe.z0 - d], [(lobe.x0 + lobe.x1) / 2, lobe.z1 + d]] as [number, number][]);
      const off = surfaceAirGame(L, mats, {active: false});
      const fogAt = (x: number, z: number) => { off.eyeAt(x, z); const q = off.h.scene.fog as THREE.FogExp2; return {d: q.density, p: off.air.fog.p, c: q.color.clone()}; };
      const cityEye = fogAt((B.clear.x0 + B.clear.x1) / 2, (B.clear.z0 + B.clear.z1) / 2);
      expect(cityEye.p, tag).toBe(0);
      for (const [x, z] of [...onRoad, ...inBase]) {
        expect(fogPressureAt(B, x, z), `${tag}: clear at ${x},${z}`).toBe(0);
        expect(marchFar(g.atmo, x, 1.6, z), `${tag}: far term at ${x},${z}`).toBe(0);
        // (the near term where the outdoor column map holds open air there: the base look exactly)
        const want = surfaceOutdoorGasAt(m, x, 1.6, z) * fogThicken(0, 1.6);
        expect(marchNear(g.atmo, x, 1.6, z), `${tag}: near term at ${x},${z}`).toBeCloseTo(want, 6);
        const e = fogAt(x, z);
        expect(e.p, `${tag}: fallback at ${x},${z}`).toBe(0);
        expect(e.d, `${tag}: fallback density at ${x},${z}`).toBeCloseTo(cityEye.d, 9);
      }
      for (const [x, z] of pockets) {
        const p = fogPressureAt(B, x, z);
        expect(p, `${tag}: pocket ${x},${z}`).toBeGreaterThan(0.3);
        expect(fogTerms(f, SURFACE_AIR.C, x, 1.6, z).p).toBeCloseTo(p, 9);
        expect(marchFar(g.atmo, x, 1.6, z), `${tag}: pocket far term ${x},${z}`).toBeGreaterThan(0);
        expect(surfacePressureAt(m, x, 1.6, z), `${tag}: pocket exposure ${x},${z}`).toBeCloseTo(p, 9);
        const e = fogAt(x, z);
        expect(e.p, `${tag}: fallback pocket ${x},${z}`).toBeCloseTo(p, 9);
        expect(e.d, `${tag}: fallback pocket density ${x},${z}`).toBeGreaterThan(cityEye.d);
        // (green: the fallback's pressure blend toward the gas colour, greener than the city's murk)
        expect(e.c.g, `${tag}: fallback pocket green ${x},${z}`).toBeGreaterThan(Math.max(e.c.r, e.c.b));
        expect(e.c.g - Math.max(e.c.r, e.c.b)).toBeGreaterThan(cityEye.c.g - Math.max(cityEye.c.r, cityEye.c.b));
      }
    }, 120_000);
  }
});
