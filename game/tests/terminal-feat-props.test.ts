// Task studio-station-city-level-20261128-205735-01 (lane FEAT): the Grand Terminal's hero props drawn in the terminal's own finishes
// (world/terminal/terminalProps.ts, dispatched from world/skywaysDestinations.ts buildSkywaysDestProp).
import * as THREE from 'three';
import {beforeAll, describe, expect, it} from 'vitest';
import {generateTerminalLevel} from '../src/gen/terminal/index';
import {BUNKER_SPAWN_PROFILE} from '../src/ai/spawnTables';
import {BASELINE_PROFILE} from '../src/items/lootTables';
import {TERMINAL_KINDS, TERMINAL_KIND_SIZE, type TerminalKind} from '../src/gen/terminal/kinds';
import type {StationLayout} from '../src/gen/stationTypes';
import {WorldMaterials} from '../src/world/materials';
import {buildSkywaysDestProp} from '../src/world/skywaysDestinations';
import {buildTerminalProp, mergedParts, setWaterLevel, terminalKindMaterials, terminalPropHandles, WATER_CLOCK} from '../src/world/terminal/terminalProps';
import {setTerminalTexture, terminalSurface, TERMINAL_PROP_MATS, TERMINAL_PROP_SETS, terminalPropUrls} from '../src/world/terminal/terminalTextures';
import {TERMINAL_KIND_SPECS} from '../src/gen/terminal/kinds';
import {fakeEnvTextures} from './helpers/openablesFixture';
import {installCanvasShim} from './helpers/canvas2d';

let layout: StationLayout;
let wm: WorldMaterials;
beforeAll(() => {
  installCanvasShim(false);
  layout = generateTerminalLevel({levelSeed: 11} as never, {spawns: BUNKER_SPAWN_PROFILE, loot: BASELINE_PROFILE});
  wm = new WorldMaterials(fakeEnvTextures(), 7, {w: 1.2, h: 0.19, d: 0.17});
});

const drawKind = (kind: TerminalKind): THREE.Group => {
  const g = new THREE.Group(), list = layout.props.filter(p => p.kind === kind);
  buildSkywaysDestProp(g, kind, list, wm, () => 0, {}, layout);
  return g;
};
const meshes = (g: THREE.Object3D) => { const out: THREE.Mesh[] = []; g.traverse(o => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); }); return out; };

describe('terminal hero props: finished look', () => {
  it('every placed kind draws through the terminal drawer: prop-<kind> instanced meshes per storey, the level tag on each', () => {
    for (const kind of TERMINAL_KINDS) {
      const list = layout.props.filter(p => p.kind === kind);
      if (!list.length) continue;
      const g = drawKind(kind), ms = meshes(g);
      const inst = ms.filter(m => (m as THREE.InstancedMesh).isInstancedMesh && m.name.startsWith(`prop-${kind}-`));
      expect(inst.length, kind).toBeGreaterThan(0);
      for (const m of ms) expect(typeof m.userData.level === 'number' || typeof m.parent?.userData.level === 'number', `${kind} ${m.name}`).toBe(true);
      // every placement drawn once per material batch
      const perMat = new Map<string, number>();
      for (const m of inst) perMat.set(m.name, (perMat.get(m.name) ?? 0) + (m as THREE.InstancedMesh).count);
      const variants = new Set(list.map(p => p.variant ?? 0)).size;
      expect([...perMat.values()].reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(list.length * Math.min(variants, 1));
    }
  });

  it('the finishes map as briefed: granite stone, bamboo canes, brass / pewter trim, bronze bell, soil, decking, washi, water', () => {
    expect(terminalKindMaterials('tmStoneLantern')).toContain('tm:granite');
    expect(terminalKindMaterials('tmGardenRock')).toEqual(['tm:granite']);
    expect(terminalKindMaterials('tmTsukubai')).toEqual(expect.arrayContaining(['tm:granite', 'tm:bamboo', 'tm:water']));
    expect(terminalKindMaterials('tmBambooScreen')).toContain('tm:bamboo');
    expect(terminalKindMaterials('tmMeetingClock', 0)).toEqual(expect.arrayContaining(['tm:granite', 'tm:brass']));
    expect(terminalKindMaterials('tmMeetingClock', 1)).toEqual(expect.arrayContaining(['tm:granite', 'tm:pewter']));
    expect(terminalKindMaterials('tmMeetingClock', 1)).not.toContain('porcelain'); // (the dial is the dial art face)
    expect(terminalKindMaterials('tmRaisedBed')).toContain('tm:soil');
    expect(terminalKindMaterials('tmRoofShrine')).toEqual(expect.arrayContaining(['tm:decking', 'tm:granite']));
    expect(terminalKindMaterials('tmPaperLantern', 0)).toContain('tm:washi');
    expect(terminalKindMaterials('tmRillChannel')).toContain('tm:water');
    const bell = drawKind('tmBellFrame');
    const bronze = meshes(bell).filter(m => (m.material as THREE.Material).name === 'tm-bronze');
    expect(bronze.length).toBe(1);
    expect(bronze[0].name).toBe('terminal-bell-bell-bronze');
    // the red and the white lanterns: one washi material, vertex-coloured
    const lan = meshes(drawKind('tmPaperLantern')).filter(m => (m.material as THREE.Material).name === 'tm-washi');
    expect(lan.length).toBeGreaterThan(0);
    for (const m of lan) expect(m.geometry.getAttribute('color')).toBeTruthy();
  });

  it('the material set stays bounded (at most 11 new materials over every kind)', () => {
    const names = new Set<string>();
    for (const kind of TERMINAL_KINDS) {
      if (!layout.props.some(p => p.kind === kind)) continue;
      for (const m of meshes(drawKind(kind))) names.add((m.material as THREE.Material).name);
    }
    const ours = [...names].filter(n => n.startsWith('tm-'));
    expect(ours.length).toBeLessThanOrEqual(11);
    for (const n of ours) expect(TERMINAL_PROP_MATS as readonly string[]).toContain(n);
  });

  it('the parts keep each kind\'s collider box (the finish adds no reach: the kerb / ring stay inside it)', () => {
    for (const kind of TERMINAL_KINDS) {
      const s = TERMINAL_KIND_SIZE[kind];
      for (const v of [0, 1, 2, 3]) {
        const box = new THREE.Box3();
        for (const [, geo] of mergedParts(TERMINAL_KIND_SPECS[kind].parts!(v).map(q => ({m: q.m, s: q.s, p: q.p, rx: q.rx, ry: q.ry})))) { geo.computeBoundingBox(); box.union(geo.boundingBox!); }
        const fin = new THREE.Box3();
        const g = new THREE.Group();
        buildTerminalProp(g, kind, [{kind, x: 0, y: 0, z: 0, rot: 0, area: 0, hx: s.w / 2, hz: s.d / 2, h: s.h, blocksSight: false, variant: v} as never], wm);
        g.updateMatrixWorld(true);
        g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.computeBoundingBox(); fin.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld)); } });
        expect(fin.min.y, `${kind} v${v}`).toBeGreaterThanOrEqual(Math.min(0, box.min.y) - 0.001); // (rocks sit a little sunk, as drawn)
        expect(fin.max.y, `${kind} v${v}`).toBeLessThanOrEqual(Math.max(s.h, box.max.y) + 0.01);
        expect(fin.max.x - fin.min.x, `${kind} v${v}`).toBeLessThanOrEqual(Math.max(s.w, box.max.x - box.min.x) + 0.02);
        expect(fin.max.z - fin.min.z, `${kind} v${v}`).toBeLessThanOrEqual(Math.max(s.d, box.max.z - box.min.z) + 0.02);
      }
    }
  });

  it('the water clock: its water, hands and crest are driven pieces (dry and stopped at 5:47 as built)', () => {
    drawKind('tmWaterClock');
    const v = terminalPropHandles(layout).waterClock!;
    expect(v).toBeTruthy();
    expect(v.water.count).toBe(7);
    expect(v.water.name).toBe('terminal-waterclock-water');
    const m = new THREE.Matrix4(), sc = new THREE.Vector3();
    for (let i = 0; i < 7; i++) { v.water.getMatrixAt(i, m); sc.setFromMatrixScale(m); expect(sc.y * sc.x).toBeLessThan(1e-4); }
    setWaterLevel(v, 1, 0.5);
    v.water.getMatrixAt(1, m); sc.setFromMatrixScale(m);
    expect(sc.y).toBeCloseTo(WATER_CLOCK.inner.h * 0.5, 4);
    const pos = new THREE.Vector3().setFromMatrixPosition(m);
    expect(pos.y - sc.y / 2).toBeCloseTo(WATER_CLOCK.vessels[1][1] - WATER_CLOCK.inner.h / 2, 4); // (filled from the vessel's floor)
    expect(v.crest.visible).toBe(false);
    expect(v.hands.minute.rotation.z).toBeCloseTo(-47 * Math.PI / 30, 5);
  });

  it('textures: the sets the props draw are lane ART\'s files; a delivered set maps the finish (stand-in before)', () => {
    const urls = terminalPropUrls();
    expect(urls.length).toBe(TERMINAL_PROP_SETS.length * 3 + 4);
    for (const u of urls) expect(u.startsWith('assets/textures/terminal/terminal-')).toBe(true);
    const w2 = new WorldMaterials(fakeEnvTextures(), 7, {w: 1.2, h: 0.19, d: 0.17});
    const stand = terminalSurface(w2, 'granite');
    expect(stand.map).toBeNull();
    const t = new THREE.Texture();
    setTerminalTexture('granite', 'color', t);
    try {
      const real = terminalSurface(w2, 'granite');
      expect(real).not.toBe(stand);
      expect(real.map).toBe(t);
    } finally { setTerminalTexture('granite', 'color', null); }
  });
});
