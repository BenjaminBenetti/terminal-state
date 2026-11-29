// Task studio-station-city-level-20261128-205735-01 (lane ARCH): the Grand Terminal's architecture (world/terminalArch.ts + canopy /
// exterior / skylight / atmosphere): it builds on several seeds with finite, non-degenerate geometry; the canopy follows the hall's vault
// with a readable truss rhythm; no ceiling under the canopy, the lantern or the open sky; the gables stand as a concrete base with the
// glazing above; every flat railing run is the arch's glass balustrade; a bounded material set; the culler's atrium / slab options;
// daylight through the glass and on the roofs; the skyline plan; the fog never green.
import {beforeAll, describe, expect, it} from 'vitest';
import * as THREE from 'three';
import {installCanvasShim} from './helpers/canvas2d';
import {fakeEnvTextures} from './helpers/openablesFixture';
import {WorldMaterials} from '../src/world/materials';
import {buildWorld, type BuiltWorld} from '../src/world/builder';
import {generateTerminalLevel} from '../src/gen/terminal/index';
import {BUNKER_SPAWN_PROFILE} from '../src/ai/spawnTables';
import {BASELINE_PROFILE} from '../src/items/lootTables';
import type {StationLayout} from '../src/gen/station';
import {CELL} from '../src/gen/grid';
import {CANOPY_DIM, GABLE, canopyGlazedMask, canopyPlan, facetSkinY, vaultY} from '../src/world/terminalCanopy';
import {TERMINAL_SKYLINE, TERMINAL_SKYLINE_KEYS, skylinePlan, terminalModelKeysFor} from '../src/world/terminalExterior';
import {TERMINAL_SKY} from '../src/world/terminalMaterials';
import {TERMINAL_DAYLIGHT, terminalSkyColumns, terminalSkyField} from '../src/world/terminalSkylight';
import {isGreenFog} from '../src/world/terminalAtmosphere';
import {skyBandsOf} from '../src/world/mallSkylight';
import {levelGeometries} from '../src/world/lightField';
import {stationLevels} from '../src/world/levelGeometry';
import {assetAllowedIn} from '../src/assets/levelAssets';
import {SURFACE_KIT} from '../src/world/reactor/surfaceKit';

installCanvasShim(false);

const gen = (seed: number): StationLayout => generateTerminalLevel({levelSeed: seed, startWeapon: 'rifle'} as never, {spawns: BUNKER_SPAWN_PROFILE, loot: BASELINE_PROFILE});
const mats = () => new WorldMaterials(fakeEnvTextures(), 7, {w: 1.2, h: 0.19, d: 0.17});

/** Every mesh under the group whose name matches. */
const meshes = (w: BuiltWorld, re: RegExp): THREE.Mesh[] => { const out: THREE.Mesh[] = []; w.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && re.test(m.name)) out.push(m); }); return out; };

/** Non-finite positions and zero-area triangles of a mesh. */
function badGeometry(m: THREE.Mesh): {nan: number; degenerate: number; tris: number} {
  const g = m.geometry, P = g.attributes.position as THREE.BufferAttribute, idx = g.index;
  let nan = 0, degenerate = 0;
  for (let i = 0; i < P.count; i++) if (!Number.isFinite(P.getX(i)) || !Number.isFinite(P.getY(i)) || !Number.isFinite(P.getZ(i))) nan++;
  const n = idx ? idx.count : P.count, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < n; t += 3) {
    const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
    a.fromBufferAttribute(P, i0); b.fromBufferAttribute(P, i1); c.fromBufferAttribute(P, i2);
    if (b.clone().sub(a).cross(c.clone().sub(a)).length() < 1e-7) degenerate++;
  }
  return {nan, degenerate, tris: n / 3};
}

describe('terminal arch (seed 1, built once)', () => {
  let L: StationLayout, w: BuiltWorld;
  beforeAll(() => { L = gen(1); w = buildWorld(L, mats(), {}); }, 120_000);

  it('builds the canopy, gables, balustrades, Sky Walk tube, lantern, shutters and exterior', () => {
    const T = w.terminalArch!;
    expect(T).toBeTruthy();
    const st = T.stats!;
    expect(st.canopy.rows).toBeGreaterThanOrEqual(10);
    // a readable rhythm: truss rows every 6-9 m along the hall
    const p = canopyPlan(L)!;
    for (let k = 1; k < p.rows.length; k++) { const d = p.rows[k] - p.rows[k - 1]; expect(d).toBeGreaterThanOrEqual(6); expect(d).toBeLessThanOrEqual(9); }
    expect(st.canopy.holes).toBeGreaterThanOrEqual(CANOPY_DIM.holes[0]);
    expect(st.canopy.glazedShare).toBeGreaterThan(0.3);
    expect(st.canopy.glazedShare).toBeLessThan(0.75);
    expect(st.gables.panes).toBeGreaterThan(20);
    expect(st.balustradeRuns).toBeGreaterThan(20);
    expect(st.tubeFrames).toBeGreaterThan(5);
    expect(st.lanternPanes).toBeGreaterThan(10);
    expect(st.exterior?.dome).toBe(1);
    // bounded: tens of meshes, not hundreds (merged per part / chunk)
    expect(st.meshes).toBeLessThan(120);
    expect(st.triangles).toBeLessThan(250_000);
    // the canopy skin stays under the hall band's vault ceiling (rays / light terminate inside the hall)
    for (const m of meshes(w, /^terminal-canopy-(glass|deck)@/)) {
      const P = m.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < P.count; i += 7) {
        const z = P.getZ(i), y = P.getY(i), v = vaultY(L.terminal!.hall, Math.min(L.terminal!.hall.z1 - 1e-3, Math.max(L.terminal!.hall.z0 + 1e-3, z)));
        expect(y).toBeLessThanOrEqual(v + 0.01);
      }
    }
  });

  it('has finite, non-degenerate terminal geometry', () => {
    const list = meshes(w, /^terminal-/);
    expect(list.length).toBeGreaterThan(20);
    for (const m of list) {
      if (m.name === 'terminal-sky') continue; // (three's SphereGeometry: its pole rows are zero-area by construction)
      const b = badGeometry(m);
      expect(b.nan, m.name).toBe(0);
      expect(b.degenerate, m.name).toBe(0);
      expect(b.tris, m.name).toBeGreaterThan(0);
    }
  });

  it('draws no ceiling under the canopy, over the court void or on the open sky; the gables stop at the concrete base', () => {
    const h = L.terminal!.hall, v = L.terminal!.places.court.void;
    let ceilUnderCanopy = 0, gableAbove = 0, gableBase = 0, skyCeil = 0;
    const n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const m of meshes(w, /^arch-/)) {
      const g = m.geometry, P = g.attributes.position as THREE.BufferAttribute, idx = g.index!;
      for (let t = 0; t < idx.count; t += 3) {
        a.fromBufferAttribute(P, idx.getX(t)); b.fromBufferAttribute(P, idx.getX(t + 1)); c.fromBufferAttribute(P, idx.getX(t + 2));
        n.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
        const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3, cz = (a.z + b.z + c.z) / 3;
        if (Math.abs(n.y) > 0.9 && cy >= 55) skyCeil++;
        if (n.y < -0.9 && cy >= h.springY - 0.6 && cx > h.x0 && cx < h.x1 && cz > h.z0 && cz < h.z1) ceilUnderCanopy++;
        if (n.y < -0.9 && cy >= h.springY - 0.5 && cx > v.x0 && cx < v.x1 && cz > v.z0 && cz < v.z1) ceilUnderCanopy++;
        const onGable = Math.abs(n.x) > 0.9 && cz > h.z0 && cz < h.z1 && (Math.abs(cx - h.gableW) < 0.02 || Math.abs(cx - h.gableE) < 0.02);
        if (onGable && Math.max(a.y, b.y, c.y) > GABLE.baseY + 0.01) gableAbove++;
        if (onGable) gableBase++;
      }
    }
    expect(ceilUnderCanopy).toBe(0);
    expect(skyCeil).toBe(0);
    expect(gableAbove).toBe(0);
    expect(gableBase).toBeGreaterThan(0);
    // no black bed-end void planes on this level; the ride gates' headwalls stop at the gable base
    let voids = 0;
    w.group.traverse(o => { if (o.userData.bedEndVoid) voids++; });
    expect(voids).toBe(0);
    for (const m of meshes(w, /^ride-gate-wall-/)) { m.geometry.computeBoundingBox(); expect(m.geometry.boundingBox!.max.y).toBeLessThanOrEqual(GABLE.baseY + 0.01); }
  });

  it('stands nothing through the canopy: no band wall over the skin inside the hall, the station columns end at its soffit', () => {
    const h = L.terminal!.hall, p = canopyPlan(L)!;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    let over = 0, walls = 0;
    for (const m of meshes(w, /^arch-/)) {
      const g = m.geometry, P = g.attributes.position as THREE.BufferAttribute, idx = g.index!;
      for (let t = 0; t < idx.count; t += 3) {
        a.fromBufferAttribute(P, idx.getX(t)); b.fromBufferAttribute(P, idx.getX(t + 1)); c.fromBufferAttribute(P, idx.getX(t + 2));
        n.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
        if (Math.abs(n.y) > 0.1) continue;
        const cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3;
        if (cx <= h.x0 + 0.01 || cx >= h.x1 - 0.01 || cz <= h.z0 + 0.01 || cz >= h.z1 - 0.01) continue;
        walls++;
        if (Math.min(a.y, b.y, c.y) > facetSkinY(p, cz) + 0.05) over++;
      }
    }
    expect(walls).toBeGreaterThan(100);
    expect(over).toBe(0);
    // nothing of the station's (columns, sign drop rods, walls) stands over the skin inside the hall
    const v3 = new THREE.Vector3(), m4 = new THREE.Matrix4(), im4 = new THREE.Matrix4();
    let cols = 0, poke = 0;
    w.group.updateMatrixWorld(true);
    w.group.traverse(o => {
      const me = o as THREE.Mesh;
      if (!me.isMesh || me.name.startsWith('terminal-')) return;
      const P = me.geometry.attributes.position as THREE.BufferAttribute, inst = (me as THREE.InstancedMesh).isInstancedMesh ? me as THREE.InstancedMesh : null;
      for (let k = 0; k < (inst ? inst.count : 1); k++) {
        if (inst) { inst.getMatrixAt(k, im4); m4.multiplyMatrices(me.matrixWorld, im4); } else m4.copy(me.matrixWorld);
        let inHall = false;
        for (let i = 0; i < P.count; i++) {
          v3.fromBufferAttribute(P, i).applyMatrix4(m4);
          if (v3.x <= h.x0 + 0.05 || v3.x >= h.x1 - 0.05 || v3.z <= h.z0 + 0.05 || v3.z >= h.z1 - 0.05) continue;
          inHall = true;
          if (v3.y > facetSkinY(p, v3.z) + 0.15) poke++;
        }
        if (inHall && me.name.startsWith('prop-column')) cols++;
      }
    });
    expect(poke).toBe(0);
    expect(cols).toBeGreaterThan(0);
    // the columns under a bridge / the plaza carry its deck: none stands through one
    const box = new THREE.Box3();
    let through = 0, under = 0;
    for (const im of meshes(w, /^prop-column/) as THREE.InstancedMesh[]) {
      im.geometry.computeBoundingBox();
      for (let k = 0; k < im.count; k++) {
        im.getMatrixAt(k, im4);
        box.copy(im.geometry.boundingBox!).applyMatrix4(m4.multiplyMatrices(im.matrixWorld, im4));
        const x = (box.min.x + box.max.x) / 2, z = (box.min.z + box.max.z) / 2;
        for (const b of L.terminal!.bridges) {
          if (x <= b.x0 || x >= b.x1 || z <= b.z0 || z >= b.z1 || box.min.y >= b.y) continue;
          under++;
          if (box.max.y > b.y + 0.01) through++;
        }
      }
    }
    expect(under).toBeGreaterThan(0);
    expect(through).toBe(0);
  });

  it('owns every flat railing run (gallery faces, bridges, the plaza well) and draws each as a glass balustrade', () => {
    const T = w.terminalArch!, info = L.terminal!;
    const flat = w.rails.filter(r => !(r as {hidden?: boolean}).hidden && r.kind !== 'parapet' && Math.abs(r.y1 - r.y0) < 0.05 && Math.hypot(r.x1 - r.x0, r.z1 - r.z0) > 0.05);
    expect(flat.length).toBeGreaterThan(20);
    for (const r of flat) expect(T.ownsRail(r)).toBe(true);
    // the bridges' edges and the plaza well's edges are railed and owned
    const mid = (r: (typeof flat)[number]) => ({x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2});
    for (const br of info.bridges) {
      const on = flat.filter(r => r.level === br.level && mid(r).x >= br.x0 - 0.3 && mid(r).x <= br.x1 + 0.3 && mid(r).z > br.z0 && mid(r).z < br.z1);
      expect(on.length, br.id).toBeGreaterThan(0);
    }
    const well = info.places.plazaWell;
    expect(flat.some(r => mid(r).x >= well.x0 - 0.3 && mid(r).x <= well.x1 + 0.3 && mid(r).z >= well.z0 - 0.3 && mid(r).z <= well.z1 + 0.3)).toBe(true);
    // every owned run lies inside a balustrade glass mesh of its storey (or the Sky Walk tube's glass)
    const boxes = meshes(w, /^terminal-(balustrade-glass|skywalk-glass)/).map(m => { m.geometry.computeBoundingBox(); return {level: m.userData.level as number, box: m.geometry.boundingBox!.clone().expandByScalar(0.05)}; });
    for (const r of flat) {
      const p = new THREE.Vector3(mid(r).x, (r.y0 + r.y1) / 2 + 0.6, mid(r).z);
      expect(boxes.some(b => b.level === r.level && b.box.containsPoint(p)), `rail L${r.level} ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBe(true);
    }
  });

  it('uses a bounded, shared material set and keeps glass at constant opacity', () => {
    const set = new Set<THREE.Material>();
    // (the architecture's own meshes: lane FEAT's prop overlays and mechanisms, also named terminal-*, have their own bound in
    // terminal-feat-props.test.ts; task studio-station-city-level-meshy-continuation-20261128-232504-01, lane integration)
    const FEAT = /^terminal-(feat|crestdoor|valve|log|tag|locker|bell|read|waterclock|tm[A-Z])/;
    for (const m of meshes(w, /^terminal-/)) if (!FEAT.test(m.name)) set.add(m.material as THREE.Material);
    expect(set.size).toBeLessThanOrEqual(14);
    for (const m of set) {
      if (!m.transparent) continue;
      expect((m as {opacityNode?: unknown}).opacityNode ?? null, m.name).toBeNull();
      expect(m.opacity).toBeGreaterThan(0);
      expect(m.opacity).toBeLessThan(1);
    }
    // a second build on the same WorldMaterials shares them (no per-build copies)
  });

  it("floors the places with lane ART's Codex sets (terrazzo, platform pavers + tactile line, roof gravel / decking, farm soil) and soffits the deck", () => {
    const T = w.terminalArch!, P = L.terminal!.places;
    const keyAt = (Lv: number, i: number) => T.floorKey(Lv, i);
    const count = new Map<string, number>();
    for (let Lv = 0; Lv < L.levels.length; Lv++) {
      const g = L.levels[Lv].grid;
      for (let i = 0; i < g.cells.length; i++) { const k = keyAt(Lv, i); if (k) count.set(k, (count.get(k) ?? 0) + 1); }
    }
    for (const k of ['terrazzo', 'paver', 'tactileLine', 'gravel', 'soil']) expect(count.get('terminal-' + k) ?? 0, k).toBeGreaterThan(20);
    // the tactile line is a thin strip beside the beds, not the whole platform
    expect(count.get('terminal-tactileLine')!).toBeLessThan(count.get('terminal-paver')!);
    // the farm is soil, the concourses terrazzo
    const cellOf = (Lv: number, area: number) => { const g = L.levels[Lv].grid; for (let i = 0; i < g.cells.length; i++) if (g.area[i] === area) return i; return -1; };
    const farmL = L.levels.findIndex(v => cellOf(L.levels.indexOf(v), P.roof.farm) >= 0);
    expect(keyAt(farmL, cellOf(farmL, P.roof.farm))).toBe('terminal-soil');
    expect(keyAt(0, cellOf(0, P.concourses.north))).toBe('terminal-terrazzo');
    // every key resolves to a world-mapped finish (stand-ins at the set's mean while the maps are not loaded), shared per name
    for (const k of count.keys()) {
      const m = T.material(k)!;
      expect(m, k).toBeTruthy();
      expect(m.name).toBe(k);
      expect(T.material(k)).toBe(m);
      expect(T.scale(k)).toEqual({u: 1, v: 1});
    }
    expect(T.material('tile')).toBeUndefined();
    // the floors are drawn with them, and the canopy deck with the deckSteel soffit
    const used = new Set<string>();
    w.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) used.add((m.material as THREE.Material).name); });
    for (const k of ['terrazzo', 'paver', 'tactileLine', 'gravel', 'soil']) expect(used.has('terminal-' + k), k).toBe(true);
    expect(meshes(w, /^terminal-canopy-deck@/).every(m => (m.material as THREE.Material).name === 'terminal-deckSteel')).toBe(true);
  });

  it('gives the level culler its atrium tiles and slab options', () => {
    const T = w.terminalArch!, o = T.cullerOptions(), Wd = L.grid.w, h = L.terminal!.hall, v = L.terminal!.places.court.void;
    expect(o.atrium.length).toBe(Wd * L.grid.h);
    const at = (x: number, z: number) => o.atrium[Math.floor(z / CELL) * Wd + Math.floor(x / CELL)];
    expect(at((h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2)).toBe(1);
    expect(at((v.x0 + v.x1) / 2, (v.z0 + v.z1) / 2)).toBe(1);
    expect(at(1, 1)).toBe(0);
    expect(o.slabs.see.length).toBeGreaterThan(0);
    expect(o.slabs.glass).toEqual([]);
    // the canopy / lantern / exterior are seen over the top: every storey, never occluded
    for (const m of meshes(w, /^terminal-(canopy|lantern|ground|shells|south-roof)|^terminal-sky$/)) {
      expect(m.userData.levels, m.name).toEqual(L.levels.map((_, i) => i));
      expect(m.userData.noOcclusion, m.name).toBe(true);
    }
  });

  it('bakes daylight through the canopy strips, the court lantern and on the open roofs', () => {
    const levels = stationLevels(L), geos = levelGeometries({grid: L.grid, lights: L.lights, trenchFloorY: L.trench.floorY, levels});
    const bands = skyBandsOf(geos as never, L.grid.w * L.grid.h);
    const sky = terminalSkyColumns(L, L.grid.w, L.grid.h, bands)!;
    expect(sky.glazedCols).toBeGreaterThan(1000);
    expect(sky.courtCols).toBeGreaterThan(100);
    expect(sky.outdoorCols).toBeGreaterThan(1000);
    // the glazed strips (a stripe pattern along the hall, not a full glass roof)
    const p = canopyPlan(L)!, m = canopyGlazedMask(p, L.grid.w, L.grid.h, CELL);
    const row = Math.floor(((p.z0 + p.z1) / 2) / CELL) * L.grid.w;
    let runs = 0;
    for (let x = 1; x < L.grid.w; x++) if (m[row + x] !== m[row + x - 1]) runs++;
    expect(runs).toBeGreaterThan(12);
    expect(typeof terminalSkyField(L).extraDirectSteps).toBe('function');
    expect(terminalSkyField({...L, terminal: undefined} as StationLayout)).toEqual({});
  });
});

describe('terminal arch (more seeds)', () => {
  for (const seed of [2, 3]) {
    it(`builds seed ${seed} with finite geometry and owned rails`, () => {
      const L = gen(seed), w = buildWorld(L, mats(), {});
      const T = w.terminalArch!;
      expect(T.stats!.canopy.rows).toBeGreaterThanOrEqual(10);
      for (const m of meshes(w, /^terminal-(canopy|balustrade|skywalk|lantern|bed)/)) { const b = badGeometry(m); expect(b.nan, m.name).toBe(0); expect(b.degenerate, m.name).toBe(0); }
      for (const r of w.rails) if (r.kind !== 'parapet' && Math.abs(r.y1 - r.y0) < 0.05 && Math.hypot(r.x1 - r.x0, r.z1 - r.z0) > 0.05 && !(r as {hidden?: boolean}).hidden) expect(T.ownsRail(r)).toBe(true);
    }, 120_000);
  }
});

describe('terminal exterior / atmosphere', () => {
  it('plans a deterministic skyline from the approved city models, outside the footprint, within its triangle budgets', () => {
    const L = {seed: 7, grid: {w: 220, h: 218}} as unknown as StationLayout;
    const a = skylinePlan(L), b = skylinePlan(L);
    expect(a).toEqual(b);
    expect(a.placements.length).toBeGreaterThan(10);
    const near = a.placements.filter(p => p.band === 'near'), far = a.placements.filter(p => p.band === 'far');
    expect(near.length).toBeGreaterThan(0);
    expect(far.length).toBeGreaterThan(0);
    const tris = (band: 'near' | 'far') => a.placements.filter(p => p.band === band).reduce((s, p) => s + SURFACE_KIT.find(e => e.id === p.entry)!.tris, 0);
    expect(tris('near')).toBeLessThanOrEqual(TERMINAL_SKYLINE.near.tris);
    expect(tris('far')).toBeLessThanOrEqual(TERMINAL_SKYLINE.far.tris);
    for (const p of a.placements) {
      const dx = Math.max(a.foot.x0 - p.x, 0, p.x - a.foot.x1), dz = Math.max(a.foot.z0 - p.z, 0, p.z - a.foot.z1);
      expect(Math.hypot(dx, dz)).toBeGreaterThanOrEqual(TERMINAL_SKYLINE[p.band].from - 1e-6);
    }
    // only reused, approved city models (no new art)
    expect(TERMINAL_SKYLINE_KEYS).toContain('office-ruined-tower');
    for (const k of TERMINAL_SKYLINE_KEYS) expect(/^(office-ruined-|reactor-city)/.test(k), k).toBe(true);
    expect(terminalModelKeysFor({terminal: {}})).toEqual(TERMINAL_SKYLINE_KEYS);
    expect(terminalModelKeysFor({})).toEqual([]);
    // a model that is not delivered drops out
    expect(skylinePlan(L, k => k !== 'office-ruined-tower').placements.some(p => p.key === 'office-ruined-tower')).toBe(false);
  });

  it('may load the reused city models on the terminal (the Reactor family keeps the rest)', () => {
    for (const e of SURFACE_KIT.filter(q => TERMINAL_SKYLINE_KEYS.includes(q.key))) expect(assetAllowedIn('terminal', e.url), e.url).toBe(true);
    expect(assetAllowedIn('terminal', 'assets/models/reactor-generator.glb')).toBe(false);
    expect(assetAllowedIn('bunker', 'assets/models/reactor-city-highrise-ruin.glb')).toBe(true);
    expect(assetAllowedIn('subway', 'assets/models/reactor-city-highrise-ruin.glb')).toBe(false);
  });

  it('keeps the fog and the daylight neutral: never green (no gas on this level)', () => {
    expect(isGreenFog(TERMINAL_SKY.fogColor)).toBe(false);
    expect(isGreenFog(0x3a503c)).toBe(true);
    const [r, g, b] = TERMINAL_DAYLIGHT.tint;
    expect(g).toBeLessThanOrEqual(Math.max(r, b));
    expect(TERMINAL_SKY.far).toBeGreaterThan(TERMINAL_SKY.dome + Math.hypot(110, 109) / 2);
  });
});
