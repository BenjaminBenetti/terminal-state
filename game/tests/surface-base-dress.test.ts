// Task studio-surface-military-base-20261128-204709-01 (lane LOOK, old brief step 5): the Military Base's DRESSING on GEN's real v3 record
// (world/surface/archBase.ts, drawn by archPlan.ts / arch.ts) — the perimeter's barbed-wire outriggers (every chain-link panel on the fence
// line, leaning out of the compound), the restricted-area boards (runtime text on the panels' and the gate HESCO's OUTER faces, flanking
// every on-foot breach), the helipad / parade-ground paint (runtime paint data) — and the district culler over the compound: from the access
// road, the gate, inside the compound and the city edge nothing the depth-buffered oracle (tests/helpers/visibleMeshes.ts) sees is culled at
// the district's normal draw range (the fog cull distance; never cut). Below v3 nothing of it exists. Node geometry evidence only.
import * as THREE from 'three';
import {describe, expect, it} from 'vitest';
import {installCanvasShim} from './helpers/canvas2d';
import {fakeEnvTextures} from './helpers/openablesFixture';
import {visibleMeshes} from './helpers/visibleMeshes';
import {generateSurfaceDistrict} from '../src/gen/surface/index';
import type {StationLayout} from '../src/gen/stationTypes';
import type {SurfaceBase} from '../src/gen/surface/surfaceTypes';
import type {SurfaceHost} from '../src/gen/surface/surfaceRun';
import {WorldMaterials} from '../src/world/materials';
import {buildWorld, type BuiltWorld} from '../src/world/builder';
import {fogCullDistance} from '../src/world/levelCulling';
import {LOOK_SKY} from '../src/world/surface/lookSky';
import {LOOK_TUNE, SIDE_NORMAL, surfaceLookPlan} from '../src/world/surface/archPlan';
import {SURFACE_BASE_SIGN_KEY} from '../src/world/surface/archMaterials';
import {BASE_BOARD_TEXT, BASE_FENCE_DRESS, BASE_PAINT, baseMarkings, planBaseDress} from '../src/world/surface/archBase';

installCanvasShim(false);

const REAL: [SurfaceHost, number][] = [['subway', 3], ['subway', 6], ['office', 2], ['office', 4], ['mall', 5], ['mall', 8]];
const v3 = (host: SurfaceHost, seed: number): StationLayout => generateSurfaceDistrict(host, {levelSeed: seed, surfaceVersion: 2, districtVersion: 3});
const FAR = Math.min(fogCullDistance(LOOK_SKY.fogDensity), LOOK_SKY.far);
const D = BASE_FENCE_DRESS;

/** A bare base record (no props) for the paint's unit checks. */
function bareBase(over: Partial<SurfaceBase>): SurfaceBase {
  return {name: 'Fort Test', side: 'E', fence: {x0: 0, z0: 0, x1: 100, z1: 100}, areas: [], runs: [], gate: {x: 0, z: 50, side: 'W', width: 12}, breaches: [], road: [],
    zones: [], loading: {x: 0, z: 0, rot: 0} as never, finds: [], armored: [], crates: [], ...over} as SurfaceBase;
}
/** The rect's corners after its rotation about its centre (archPlan's decal convention: local x along (cos rot, sin rot)). */
function corners(d: {x0: number; z0: number; x1: number; z1: number; rot?: number}): [number, number][] {
  const cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2, hx = (d.x1 - d.x0) / 2, hz = (d.z1 - d.z0) / 2, c = Math.cos(d.rot ?? 0), s = Math.sin(d.rot ?? 0);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [cx + c * u * hx - s * v * hz, cz + s * u * hx + c * v * hz]);
}

describe('Military Base dressing: the paint (runtime data)', () => {
  it("the helipad: the touchdown ring, the 'H' upright along the pad's yaw forward, the dashed yellow edge, all inside the pad", () => {
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const pad = {x: 40, z: 60, size: 20, yaw};
      const m = baseMarkings(bareBase({helipad: pad}));
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const white = m.filter(d => d.kind === 'white'), yellow = m.filter(d => d.kind === 'yellow');
      expect(white.length).toBe(BASE_PAINT.ringSegs + 3);
      expect(yellow.length).toBeGreaterThan(16);
      // the ring: every segment's centre on the circle of diameter ring * size
      const R = (BASE_PAINT.ring * pad.size) / 2;
      for (const d of white.slice(0, BASE_PAINT.ringSegs)) expect(Math.hypot((d.x0 + d.x1) / 2 - pad.x, (d.z0 + d.z1) / 2 - pad.z)).toBeCloseTo(R, 6);
      // the 'H': two uprights of length hH * size along forward, the bar across between them
      const [u1, u2, bar] = white.slice(BASE_PAINT.ringSegs);
      for (const u of [u1, u2]) {
        expect(u.x1 - u.x0).toBeCloseTo(BASE_PAINT.hH * pad.size, 9);
        expect(Math.abs(Math.cos(u.rot!) * fx + Math.sin(u.rot!) * fz)).toBeCloseTo(1, 9);
      }
      expect(Math.abs(Math.cos(bar.rot!) * fx + Math.sin(bar.rot!) * fz)).toBeCloseTo(0, 9);
      expect(Math.hypot((u1.x0 + u1.x1) / 2 - (u2.x0 + u2.x1) / 2, (u1.z0 + u1.z1) / 2 - (u2.z0 + u2.z1) / 2)).toBeCloseTo((BASE_PAINT.hW - BASE_PAINT.hS) * pad.size, 9);
      // everything on the pad square
      for (const d of m) for (const [x, z] of corners(d)) {
        expect(Math.abs(x - pad.x)).toBeLessThanOrEqual(pad.size / 2 + 1e-6);
        expect(Math.abs(z - pad.z)).toBeLessThanOrEqual(pad.size / 2 + 1e-6);
      }
    }
  });

  it('the parade ground: its border inset in the zone, the formation ticks inside it; nothing without a pad or a parade zone', () => {
    const rect = {x0: 10, z0: 20, x1: 66, z1: 55};
    const m = baseMarkings(bareBase({zones: [{id: 'p', role: 'parade', name: 'Parade Ground', rect}]}));
    expect(m.length).toBeGreaterThan(4 + 20);
    const b = BASE_PAINT.border;
    for (const d of m) {
      expect(d.kind).toBe('white');
      expect(d.x0).toBeGreaterThanOrEqual(rect.x0 + b - 1e-9);
      expect(d.x1).toBeLessThanOrEqual(rect.x1 - b + 1e-9);
      expect(d.z0).toBeGreaterThanOrEqual(rect.z0 + b - 1e-9);
      expect(d.z1).toBeLessThanOrEqual(rect.z1 - b + 1e-9);
    }
    expect(baseMarkings(bareBase({}))).toEqual([]);
    expect(baseMarkings(bareBase({zones: [{id: 't', role: 'tower', name: 'Watchtower 1', rect}]}))).toEqual([]);
  });
});

describe("Military Base dressing: GEN's real v3 districts", () => {
  for (const [host, seed] of REAL) {
    it(`${host} ${seed}: an outrigger on every perimeter chain panel leaning out; boards on outer faces, at every breach and the gate; the paint drawn`, () => {
      const L = v3(host, seed), S = L.surface!, B = S.base!, F = B.fence, plan = surfaceLookPlan(L)!;
      const dress = plan.base!;
      expect(dress).toEqual(planBaseDress(L, plan.seed)); // (pure: the plan's own seed)
      // --- outriggers: one per chain-link panel (GEN's perimeter rows are its only srChainFence), above the panel, the arm tip outside
      const chain = L.props.filter(p => p.kind === 'srChainFence');
      expect(chain.length).toBeGreaterThan(60);
      expect(dress.outriggers.length).toBe(chain.length);
      for (const o of dress.outriggers) {
        const p = chain.find(q => q.x === o.x && q.z === o.z)!;
        expect(p, `${o.x},${o.z}`).toBeDefined();
        expect(o.y).toBeCloseTo(p.y + D.panel.top, 9);
        const line = o.alongX ? (o.n > 0 ? F.z1 : F.z0) : (o.n > 0 ? F.x1 : F.x0);
        const at = o.alongX ? o.z : o.x, tip = at + o.n * D.outrigger.arm * Math.SQRT1_2;
        expect(Math.abs(at - line), 'the panel on its fence line').toBeLessThan(D.panel.line);
        expect((tip - line) * o.n, 'the arm leans OUT of the compound').toBeGreaterThan(0);
      }
      // --- boards: chain boards just outside their panel's mesh plane, never two overlapping on a line; texts from the fixed list
      const chainBoards = dress.boards.filter(b => b.on === 'chain'), gate = dress.boards.filter(b => b.on === 'hesco');
      expect(chainBoards.length).toBeGreaterThanOrEqual(B.runs.filter(r => r.kind === 'chain').length);
      for (const b of dress.boards) {
        expect(b.s1 - b.s0).toBeCloseTo(D.board.w, 9);
        expect(b.bands.map(q => q.kind)).toEqual(['header', 'body']);
        expect((BASE_BOARD_TEXT.header as readonly string[]).includes(b.bands[0].text)).toBe(true);
        expect((BASE_BOARD_TEXT.body as readonly string[]).includes(b.bands[1].text)).toBe(true);
        expect(b.bands[0].y0).toBeCloseTo(b.bands[1].y1, 9);
      }
      for (const b of chainBoards) {
        const mid = (b.s0 + b.s1) / 2;
        const p = chain.find(q => Math.abs((b.alongX ? q.x : q.z) - mid) < 1e-9 && Math.abs((b.alongX ? q.z : q.x) + b.n * D.board.off - b.plane) < 1e-9);
        expect(p, `board at ${mid}`).toBeDefined();
        const o = dress.outriggers.find(q => q.x === p!.x && q.z === p!.z)!;
        expect(o.n, 'the board on the outward face').toBe(b.n);
        expect(b.bands[1].y0).toBeCloseTo(p!.y + D.board.y0, 9);
        expect(b.bands[0].y1).toBeLessThan(p!.y + D.panel.top);
        for (const c of chainBoards) if (c !== b && c.alongX === b.alongX && Math.abs(c.plane - b.plane) < 1e-6) expect(c.s0 >= b.s1 || c.s1 <= b.s0).toBe(true);
      }
      // every breach is flanked: a board on its line within the breach reach on each side of the gap
      for (const br of B.breaches) {
        const {alongX, n} = SIDE_NORMAL[br.side];
        const here = chainBoards.filter(b => b.alongX === alongX && b.n === n);
        const along = alongX ? br.x : br.z;
        for (const dir of [-1, 1]) expect(here.some(b => ((b.s0 + b.s1) / 2 - along) * dir > 0 && Math.abs((b.s0 + b.s1) / 2 - along) < D.board.breach), `${br.side} breach ${dir}`).toBe(true);
      }
      // the gate: two HESCO boards, one either side of the opening, on the units' outer faces toward the access road
      const g = B.gate, gs = SIDE_NORMAL[g.side];
      expect(gate.length).toBe(2);
      const gAlong = gs.alongX ? g.x : g.z, gLine = gs.alongX ? g.z : g.x;
      expect(gate.map(b => Math.sign((b.s0 + b.s1) / 2 - gAlong)).sort()).toEqual([-1, 1]);
      for (const b of gate) {
        expect(b.alongX).toBe(gs.alongX);
        expect(b.n).toBe(gs.n);
        expect(Math.abs((b.s0 + b.s1) / 2 - gAlong)).toBeGreaterThan(g.width / 2); // (beside the opening, not across it)
        expect(Math.abs((b.s0 + b.s1) / 2 - gAlong)).toBeLessThan(g.width / 2 + 2.5);
        expect(Math.abs(b.plane - gLine), 'within a few cm of the fence line').toBeLessThan(0.1);
        const unit = L.props.find(p => p.kind === 'srHesco' && Math.abs((gs.alongX ? p.x : p.z) - (b.s0 + b.s1) / 2) < 1e-9 && Math.abs((gs.alongX ? p.z : p.x) - gLine) < 1.7)!;
        expect(unit, 'its HESCO unit').toBeDefined();
        const face = (gs.alongX ? unit.z : unit.x) + gs.n * (gs.alongX ? unit.hz : unit.hx);
        expect((b.plane - face) * gs.n, 'proud of the unit\'s outer face').toBeGreaterThan(0);
        expect((b.plane - face) * gs.n).toBeLessThan(0.08);
        expect(b.bands[1].y0).toBeGreaterThan(unit.y);
        expect(b.bands[0].y1).toBeLessThan(unit.y + unit.h);
      }
      expect(gate.map(b => b.bands[0].text)).toEqual(['RESTRICTED AREA', 'RESTRICTED AREA']);
      // --- the paint: every marking in the plan's decals, on the ground just above the decal height
      const marks = baseMarkings(B), floor = L.levels![0].grid;
      expect(marks.length).toBeGreaterThan(BASE_PAINT.ringSegs + 3 + 16 + 4);
      for (const m of marks) {
        const d = plan.decals.find(q => q.kind === m.kind && q.x0 === m.x0 && q.z0 === m.z0 && q.x1 === m.x1 && q.z1 === m.z1 && (q.rot ?? 0) === (m.rot ?? 0));
        expect(d, `${m.kind} ${m.x0},${m.z0}`).toBeDefined();
        expect(d!.y - floor.floorAt((m.x0 + m.x1) / 2, (m.z0 + m.z1) / 2)).toBeCloseTo(LOOK_TUNE.decalY + 0.0005, 9);
      }
      expect(plan.stats.baseOutriggers).toBe(dress.outriggers.length);
      expect(plan.stats.baseBoards).toBe(dress.boards.length);
    });
  }

  it('deterministic (the same record twice: the same dressing); its own stream (the plan without a base is the v2 plan: no dress)', () => {
    const a = surfaceLookPlan(v3('subway', 3))!, b = surfaceLookPlan(v3('subway', 3))!;
    expect(a.base).toEqual(b.base);
    const v2 = generateSurfaceDistrict('subway', {levelSeed: 3, surfaceVersion: 2});
    expect(v2.surface!.base).toBeUndefined();
    const p2 = surfaceLookPlan(v2)!;
    expect(p2.base).toBeNull();
    expect(planBaseDress(v2, 1)).toBeNull();
    expect(p2.stats.baseOutriggers ?? 0).toBe(0);
  });
});

// --- the built district: the dressing's meshes, and the culler over the compound ---------------------------------------------------------
const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, LOOK_SKY.far);
function pose(x: number, y: number, z: number, yaw: number, pitch: number): void {
  cam.position.set(x, y, z);
  cam.rotation.set(pitch, yaw, 0, 'YXZ');
  cam.updateMatrixWorld(true);
}
/** Yaw (three: 0 looks -z) from (x, z) towards (tx, tz). */
const yawTo = (x: number, z: number, tx: number, tz: number) => Math.atan2(-(tx - x), -(tz - z));
const culled = (m: THREE.Object3D) => !m.layers.isEnabled(0);

interface Built { L: StationLayout; w: BuiltWorld }
const worlds = new Map<string, Built>();
function built(host: SurfaceHost, seed: number): Built {
  const key = `${host}-${seed}`;
  let b = worlds.get(key);
  if (!b) {
    const L = v3(host, seed), w = buildWorld(L, new WorldMaterials(fakeEnvTextures(), 7, {w: 1.2, h: 0.19, d: 0.17}), {});
    w.culler.maxDistance = FAR;
    b = {L, w};
    worlds.set(key, b);
  }
  return b;
}

describe('Military Base dressing: the built district', () => {
  for (const [host, seed] of [['subway', 3], ['office', 2]] as [SurfaceHost, number][]) {
    it(`${host} ${seed}: the outriggers / boards / base doors drawn into the chunk meshes; the base sign atlas holds every board text`, () => {
      const {L, w} = built(host, seed), arch = w.surfaceArch!, plan = surfaceLookPlan(L)!;
      expect(arch).toBeDefined();
      expect(arch.stats.baseOutriggers).toBe(plan.base!.outriggers.length);
      expect(arch.stats.baseBoards).toBe(plan.base!.boards.length);
      expect(arch.stats.baseDoors).toBeGreaterThanOrEqual(2);
      const signs: THREE.Mesh[] = [];
      w.group.traverse(o => { if ((o as THREE.Mesh).isMesh && o.userData.surfaceArch === SURFACE_BASE_SIGN_KEY) signs.push(o as THREE.Mesh); });
      expect(signs.length).toBeGreaterThan(0);
      // every board band's quad samples its own atlas slot (never the whole-atlas fallback [0, 0, 1, 1])
      let quads = 0, whole = 0;
      for (const m of signs) {
        const uv = m.geometry.attributes.uv;
        for (let q = 0; q < uv.count / 4; q++) {
          const us = [0, 1, 2, 3].map(k => uv.getX(4 * q + k)), vs = [0, 1, 2, 3].map(k => uv.getY(4 * q + k));
          quads++;
          if (Math.max(...us) - Math.min(...us) > 0.99 && Math.max(...vs) - Math.min(...vs) > 0.99) whole++;
        }
      }
      expect(whole).toBe(0);
      const bands = plan.base!.boards.length * 2, plaques = plan.buildings.reduce((s, bl) => s + bl.signs.filter(q => q.stencil).length, 0);
      expect(quads).toBe(bands + plaques);
    }, 240_000);

    it(`${host} ${seed}: the culler hides nothing the oracle sees — the access road, the gate, inside the compound, the helipad, the city edge`, () => {
      const {L, w} = built(host, seed), S = L.surface!, B = S.base!, F = B.fence, c = w.culler, grid = L.levels![0].grid;
      const g = B.gate, {alongX, n} = SIDE_NORMAL[g.side];
      /** A point `d` m from the gate along the outward normal (negative: into the compound), `t` m along the fence line. */
      const fromGate = (d: number, t = 0): [number, number] => (alongX ? [g.x + t, g.z + n * d] : [g.x + n * d, g.z + t]);
      const mid: [number, number] = [(F.x0 + F.x1) / 2, (F.z0 + F.z1) / 2];
      const road = S.streets.find(s => B.road.includes(s.id))!;
      const far = Math.hypot(road.ax - g.x, road.az - g.z) > Math.hypot(road.bx - g.x, road.bz - g.z) ? [road.ax, road.az] : [road.bx, road.bz];
      const P = (x: number, z: number, tx: number, tz: number): [number, number, number] => [x, z, yawTo(x, z, tx, tz)];
      const poses: [number, number, number][] = [];
      for (const d of [8, 25, 50]) { const [x, z] = fromGate(d); poses.push(P(x, z, g.x, g.z), P(x, z, ...mid)); }
      { const [x, z] = fromGate(0); poses.push(P(x, z, ...mid), P(x, z, ...fromGate(-40, -40)), P(x, z, ...fromGate(-40, 40))); }
      for (const zr of B.zones.filter(z => z.role === 'parade' || z.role === 'helipad')) {
        const x = (zr.rect.x0 + zr.rect.x1) / 2, z = (zr.rect.z0 + zr.rect.z1) / 2;
        for (let k = 0; k < 4; k++) poses.push([x, z, (k * Math.PI) / 2 + 0.3]);
      }
      poses.push(P(far[0], far[1], ...mid), P(far[0], far[1], g.x, g.z));
      const bad: string[] = [];
      let seen = 0, dress = 0, culledN = 0;
      for (const [x, z, yaw] of poses) for (const pitch of [0, -0.12]) {
        pose(x, grid.floorAt(x, z) + 1.65, z, yaw, pitch);
        const vis = visibleMeshes(w.group, cam, 192, 108, {maxDist: FAR, minPx: 1});
        c.update(cam, true);
        seen += vis.size;
        for (const [m, px] of vis) {
          if (m.userData.surfaceArch === SURFACE_BASE_SIGN_KEY) dress++;
          if (culled(m)) bad.push(`${x.toFixed(1)},${z.toFixed(1)} yaw ${yaw.toFixed(2)}/${pitch}: ${m.name} ${px}px`);
        }
        w.group.traverse(o => { if ((o as THREE.Mesh).isMesh && culled(o)) culledN++; });
        c.reset();
      }
      expect(bad).toEqual([]);
      expect(seen).toBeGreaterThan(poses.length * 10);
      expect(dress, 'the base signs seen from the road / gate').toBeGreaterThan(0);
      expect(culledN, 'the culler still culls (legitimate culling works)').toBeGreaterThan(0);
      expect(c.maxDistance).toBe(FAR);
    }, 600_000);
  }
});
