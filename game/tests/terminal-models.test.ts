// Task studio-station-city-meshy-auth-recovery-20261128-235333-01: the Grand Terminal's hero props drawn by their Meshy models
// (assets/terminalProps.generated.ts, cooked by tools/asset-pipeline/props/build-terminal-props.mjs; world/terminal/terminalModels.ts).
// The models fit the kinds' collider boxes, every hand-made kind the level places is covered (the held brass clock and the rill keep
// their code parts, recorded), the level fetches exactly their files, and a loaded model draws the kind with the code's dynamic pieces on
// its measured anchors: the water clock's water / streams / hands, the bell frame's swinging bells and lever, the boards' LED / chalk
// faces, the pewter clock's stopped hands. The cooked files are read here into plain three meshes (their real geometry and node names).
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {NodeIO} from '@gltf-transform/core';
import {beforeAll, describe, expect, it} from 'vitest';
import {generateTerminalLevel} from '../src/gen/terminal/index';
import {BUNKER_SPAWN_PROFILE} from '../src/ai/spawnTables';
import {BASELINE_PROFILE} from '../src/items/lootTables';
import {TERMINAL_KINDS, TERMINAL_KIND_SIZE, isTerminalKind, type TerminalKind} from '../src/gen/terminal/kinds';
import type {StationLayout} from '../src/gen/stationTypes';
import type {PropPlacement} from '../src/gen/props';
import {WorldMaterials} from '../src/world/materials';
import {buildSkywaysDestProp} from '../src/world/skywaysDestinations';
import {buildTerminalProp, setWaterLevel, terminalMaterialOf, terminalPropHandles} from '../src/world/terminal/terminalProps';
import {TERMINAL_PROP_MODELS, type TerminalPropModel} from '../src/assets/terminalProps.generated';
import {TERMINAL_PROP_MODEL_FILES, modelWaterClockGeom, terminalAnchors, terminalModelOf, terminalModelOverlays, terminalPropModelKeysFor,
  type BellAnchors, type WaterClockAnchors} from '../src/world/terminal/terminalModels';
import {bellOf, propPoint} from '../src/world/terminal/terminalPlaces';
import {assetAllowedIn} from '../src/assets/levelAssets';
import {fakeEnvTextures} from './helpers/openablesFixture';
import {installCanvasShim} from './helpers/canvas2d';

const PUBLIC = path.resolve(import.meta.dirname, '../public');
const MODELS: readonly TerminalPropModel[] = Object.values(TERMINAL_PROP_MODELS);
/** The kinds / variants that keep their code parts, and why (the rest of the level's hand-made set is a model now). */
const CODE_KEPT = (kind: string, variant: number) => (kind === 'tmMeetingClock' && variant === 0) || kind === 'tmRillChannel';

/** A cooked GLB as plain three meshes (its node names, geometry and one material each; no textures in Node). */
async function gltfOf(url: string): Promise<GLTF> {
  const doc = await new NodeIO().read(path.join(PUBLIC, url));
  const scene = new THREE.Group();
  for (const node of doc.getRoot().listNodes()) {
    const prim = node.getMesh()?.listPrimitives()[0];
    if (!prim) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(prim.getAttribute('POSITION')!.getArray() as Float32Array, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(prim.getAttribute('NORMAL')!.getArray() as Float32Array, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(prim.getAttribute('TEXCOORD_0')!.getArray() as Float32Array, 2));
    g.setIndex(new THREE.BufferAttribute(prim.getIndices()!.getArray() as Uint16Array, 1));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({name: node.getName()}));
    m.name = node.getName();
    scene.add(m);
  }
  return {scene} as unknown as GLTF;
}

let layout: StationLayout;
let wm: WorldMaterials;
const lib: Record<string, GLTF> = {};
beforeAll(async () => {
  installCanvasShim(false);
  layout = generateTerminalLevel({levelSeed: 11} as never, {spawns: BUNKER_SPAWN_PROFILE, loot: BASELINE_PROFILE});
  wm = new WorldMaterials(fakeEnvTextures(), 7, {w: 1.2, h: 0.19, d: 0.17});
  for (const m of MODELS) lib[m.key] = await gltfOf(m.url);
});

const meshes = (g: THREE.Object3D) => { const out: THREE.Mesh[] = []; g.traverse(o => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); }); return out; };
const drawKind = (kind: TerminalKind, withLib = true): THREE.Group => {
  const g = new THREE.Group();
  buildSkywaysDestProp(g, kind, layout.props.filter(p => p.kind === kind), wm, () => 0, withLib ? lib : {}, layout);
  return g;
};
const at0 = (kind: TerminalKind, variant: number): PropPlacement => {
  const s = TERMINAL_KIND_SIZE[kind];
  return {kind, x: 0, y: 0, z: 0, rot: 0, area: 0, hx: s.w / 2, hz: s.d / 2, h: s.h, blocksSight: false, variant} as never;
};
/** World bounds of everything drawn under g (instances included). */
function drawnBounds(g: THREE.Object3D): THREE.Box3 {
  g.updateMatrixWorld(true);
  const box = new THREE.Box3(), m = new THREE.Matrix4();
  for (const mesh of meshes(g)) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const im = mesh as THREE.InstancedMesh;
    if (im.isInstancedMesh) for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(m.premultiply(mesh.matrixWorld))); }
    else box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld));
  }
  return box;
}

describe('terminal hero-prop models: the cooked set', () => {
  it('every model fits its kind\'s collider box, grounded and centred, its file the recorded one', async () => {
    for (const m of MODELS) {
      expect(isTerminalKind(m.kind), m.key).toBe(true);
      const s = TERMINAL_KIND_SIZE[m.kind as TerminalKind], file = path.join(PUBLIC, m.url);
      expect(fs.statSync(file).size, m.key).toBe(m.bytes);
      // (the turbine's rotor spans past its 1.0 m mast footprint over head height, as the code turbine's 1.7 m rotor)
      expect(m.w, m.key).toBeLessThanOrEqual((m.kind === 'tmWindTurbine' ? 1.7 : s.w) + 0.006);
      expect(m.h, m.key).toBeLessThanOrEqual(s.h + 0.006);
      expect(m.d, m.key).toBeLessThanOrEqual(s.d + 0.006);
      const box = new THREE.Box3();
      let tris = 0;
      for (const mesh of meshes(lib[m.key].scene)) { mesh.geometry.computeBoundingBox(); box.union(mesh.geometry.boundingBox!); tris += mesh.geometry.index!.count / 3; }
      expect(tris, m.key).toBe(m.tris);
      expect(Math.abs(box.min.y), `${m.key}: grounded`).toBeLessThan(1e-3);
      expect(Math.abs(box.min.x + box.max.x), `${m.key}: centred x`).toBeLessThan(4e-3);
      expect(Math.abs(box.min.z + box.max.z), `${m.key}: centred z`).toBeLessThan(4e-3);
      expect(box.max.y - box.min.y, m.key).toBeCloseTo(m.h, 2);
    }
  });

  it('every hand-made kind the terminal places is a model now, except the recorded two; the level fetches exactly those files', () => {
    for (const seed of [1, 11, 20261128]) {
      const L = generateTerminalLevel({levelSeed: seed} as never, {spawns: BUNKER_SPAWN_PROFILE, loot: BASELINE_PROFILE});
      const want = new Set<string>();
      for (const p of L.props) {
        if (!isTerminalKind(p.kind)) continue;
        const m = terminalModelOf(p.kind, p.variant ?? 0);
        if (CODE_KEPT(p.kind, p.variant ?? 0)) { expect(m, `${p.kind} v${p.variant}`).toBeNull(); continue; }
        expect(m, `seed ${seed}: ${p.kind} v${p.variant}`).not.toBeNull();
        want.add(m!.key);
      }
      const keys = terminalPropModelKeysFor(L);
      expect([...keys].sort(), `seed ${seed}`).toEqual([...want].sort());
      for (const k of keys) {
        expect(TERMINAL_PROP_MODEL_FILES[k]?.url, k).toBe(TERMINAL_PROP_MODELS[k as keyof typeof TERMINAL_PROP_MODELS].url);
        expect(assetAllowedIn('terminal', TERMINAL_PROP_MODEL_FILES[k].url), k).toBe(true);
        expect(assetAllowedIn('subway', TERMINAL_PROP_MODEL_FILES[k].url), k).toBe(false);
      }
    }
    // the kinds every terminal has: its clocks, gardens, farm, boards and lanterns
    const kinds = new Set(MODELS.map(m => m.kind));
    for (const k of TERMINAL_KINDS) expect(kinds.has(k) || k === 'tmRillChannel', k).toBe(true);
    expect(terminalPropModelKeysFor({props: layout.props})).toEqual([]); // (not a terminal layout)
  });
});

describe('terminal hero-prop models: drawn', () => {
  it('a loaded model draws the kind (prop-<kind>-v<variant>-model per storey, its library geometry), inside the collider', () => {
    for (const kind of TERMINAL_KINDS) {
      const list = layout.props.filter(p => p.kind === kind);
      if (!list.length) continue;
      const ms = meshes(drawKind(kind));
      for (const v of new Set(list.map(p => p.variant ?? 0))) {
        const m = terminalModelOf(kind, v), n = list.filter(p => (p.variant ?? 0) === v).length;
        const model = ms.filter(x => x.name.startsWith(`prop-${kind}-v${v}-model`)) as THREE.InstancedMesh[];
        if (!m) { expect(model.length, `${kind} v${v}`).toBe(0); continue; }
        expect(model.length, `${kind} v${v}`).toBeGreaterThan(0);
        expect(model.reduce((c, x) => c + x.count, 0), `${kind} v${v}: one instance per placement`).toBe(n * (kind === 'tmBellFrame' ? 1 : meshes(lib[m.key].scene).length));
        for (const x of model) {
          expect(x.isInstancedMesh && Number.isInteger(x.userData.level), x.name).toBe(true);
          expect(meshes(lib[m.key].scene).some(src => src.geometry === x.geometry), `${x.name}: the library's geometry`).toBe(true);
        }
        // no code stand-in part of a model variant (only its overlays: hands, vessels, faces)
        for (const x of ms.filter(q => q.name.startsWith(`prop-${kind}-v${v}-`) && !q.name.includes('-model'))) expect(['black', 'glass', 'steelBright'].some(t => x.name.endsWith(t)), x.name).toBe(true);
      }
      // one placement at the origin: everything drawn (model, overlays, driven pieces) inside the box
      for (const v of new Set(list.map(p => p.variant ?? 0))) {
        if (!terminalModelOf(kind, v)) continue;
        const g = new THREE.Group();
        buildTerminalProp(g, kind, [at0(kind, v)], wm, layout, lib);
        const b = drawnBounds(g), s = TERMINAL_KIND_SIZE[kind];
        expect(b.min.y, `${kind} v${v}`).toBeGreaterThan(-0.01);
        expect(b.max.y, `${kind} v${v}`).toBeLessThanOrEqual(s.h + 0.01);
        expect(Math.max(-b.min.x, b.max.x), `${kind} v${v}`).toBeLessThanOrEqual((kind === 'tmWindTurbine' ? 1.7 : s.w) / 2 + 0.01);
        expect(Math.max(-b.min.z, b.max.z), `${kind} v${v}`).toBeLessThanOrEqual(s.d / 2 + 0.01);
      }
    }
  });

  it('the overlays: the pewter clock\'s stopped hands on its four dials, LED rows on both screens, the chalk notes on the board', () => {
    const pewter = terminalModelOf('tmMeetingClock', 1)!, stop = {hour: 1, minute: 2};
    const o = terminalModelOverlays('tmMeetingClock', pewter, stop);
    expect(o.parts.length).toBe(4 * 3);
    expect(o.parts.every(q => q.m === 'black')).toBe(true);
    for (const d of terminalAnchors<{dials: {psi: number; y: number; off: number; size: number}[]}>(pewter).dials) {
      expect(d.y).toBeGreaterThan(3.9); // (over a crowd's heads)
      expect(d.size).toBeGreaterThan(0.5);
      const hub = o.parts.find(q => Math.abs(Math.hypot(q.p[0], q.p[2]) - (d.off + 0.016)) < 0.02 && Math.abs(Math.atan2(Math.sin(Math.atan2(q.p[0], q.p[2]) - d.psi), Math.cos(Math.atan2(q.p[0], q.p[2]) - d.psi))) < 0.05 && q.s[0] === 0.05);
      expect(hub, `hub at psi ${d.psi}`).toBeTruthy();
    }
    const board = terminalModelOf('tmDepartureBoard', 0)!, led = terminalModelOverlays('tmDepartureBoard', board, stop).faces;
    expect(led.map(f => [f.atlas, f.ry])).toEqual([['led', 0], ['led', Math.PI]]);
    expect(led[0].p[2]).toBeGreaterThan(0);
    expect(led[1].p[2]).toBeLessThan(led[0].p[2]);
    expect(led[0].w).toBeGreaterThan(2); // (the long screen of the cabinet)
    const msg = terminalModelOf('tmMessageBoard', 0)!, chalk = terminalModelOverlays('tmMessageBoard', msg, stop).faces;
    expect(chalk).toHaveLength(1);
    expect(chalk[0].atlas).toBe('decal');
    expect(chalk[0].p[1]).toBeGreaterThan(0.8);
    expect(chalk[0].p[1]).toBeLessThan(1.4); // (about eye height)
    // drawn: the departure boards' LED mesh and the message board's decal mesh
    expect(meshes(drawKind('tmDepartureBoard')).some(m => m.name === 'terminal-tmDepartureBoard-led')).toBe(true);
    expect(meshes(drawKind('tmMessageBoard')).some(m => m.name === 'terminal-tmMessageBoard-faces')).toBe(true);
  });

  it('the water clock: vessels in front of the model\'s niches, streams from its spouts to the basin water line, hands on its dial', () => {
    drawKind('tmWaterClock');
    const v = terminalPropHandles(layout).waterClock!, m = terminalModelOf('tmWaterClock', 0)!, a = terminalAnchors<WaterClockAnchors>(m);
    expect(v.geom).toEqual(modelWaterClockGeom(a));
    const G = v.geom, top = G.basin.y + G.basin.h;
    expect(G.vessels).toHaveLength(3);
    G.vessels.forEach(([x, y, z], i) => {
      expect(x).toBeCloseTo(a.panels[i].x, 3);
      expect(y).toBeCloseTo(a.panels[i].y, 3);
      expect(z).toBeGreaterThan(a.wallZ); // (in front of the wall)
      expect(z).toBeLessThan(a.spouts[i].z); // (behind the spout tip under it)
      expect(y - G.inner.h / 2).toBeGreaterThan(a.spouts[i].yTop - 0.05); // (each vessel over its own spout)
    });
    // the fill order is top, middle, low
    expect(G.vessels[0][1]).toBeGreaterThan(G.vessels[1][1]);
    expect(G.vessels[1][1]).toBeGreaterThan(G.vessels[2][1]);
    G.streams.forEach(([x, t, b, z], i) => {
      expect(x).toBeCloseTo(a.spouts[i].x, 3);
      expect(t).toBeLessThan(a.spouts[i].yTop);
      expect(b).toBeCloseTo(top, 5);
      expect(z).toBeGreaterThan(G.basin.z - G.basin.d / 2); // (the stream lands in the basin's water)
      expect(Math.abs(x - (G.basin.x ?? 0))).toBeLessThan(G.basin.w / 2);
    });
    // the basin's water stands in the model's hollow, under its rim
    expect(top).toBeLessThan(a.basin.rim);
    expect(G.basin.y).toBeGreaterThan(0.05);
    // full: the water boxes where the geometry says; the hands' pivot on the dial's centre, in front of it
    for (let i = 0; i < 7; i++) setWaterLevel(v, i, 1);
    const mm = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    v.water.getMatrixAt(3, mm); mm.decompose(p, q, sc);
    expect(p.y + sc.y / 2).toBeCloseTo(top, 3);
    expect(sc.x).toBeCloseTo(G.basin.w, 3);
    v.water.getMatrixAt(4, mm); mm.decompose(p, q, sc);
    expect(p.x).toBeCloseTo(a.spouts[0].x, 3);
    expect(v.hands.pivot.position.x).toBeCloseTo(a.dial.x, 3);
    expect(v.hands.pivot.position.y).toBeCloseTo(a.dial.y, 3);
    expect(v.hands.pivot.position.z).toBeGreaterThan(a.dial.z);
    // light hands on the dark bronze disc (the browser check: black hands vanished on it)
    expect(((v.hands.hour as THREE.Mesh).material as THREE.Material)).toBe(terminalMaterialOf(wm, 'steelBright'));
    expect(((v.hands.minute as THREE.Mesh).material as THREE.Material)).toBe(terminalMaterialOf(wm, 'steelBright'));
    // the vessels' glass and rims are drawn over the model
    const ms = meshes(drawKind('tmWaterClock'));
    expect(ms.some(x => x.name === 'prop-tmWaterClock-v0-glass')).toBe(true);
    expect(ms.some(x => x.name === 'prop-tmWaterClock-v0-steelBright')).toBe(true);
  });

  it('the bell frame: the model\'s own bells swing about its beam, its lever turns at its hub; the lure aims at the lever grip', () => {
    drawKind('tmBellFrame');
    const v = terminalPropHandles(layout).bell!, m = terminalModelOf('tmBellFrame', 0)!, a = terminalAnchors<BellAnchors>(m);
    expect(v.swing).toBe('x');
    expect(v.pull).toBeGreaterThan(0); // (towards the puller in front)
    expect(v.bell.position.toArray()).toEqual([...a.bellPivot]);
    expect(v.handle.position.toArray()).toEqual([...a.leverPivot]);
    const bellMesh = meshes(v.bell)[0], leverMesh = meshes(v.handle)[0];
    expect(bellMesh.geometry).toBe((lib[m.key].scene.getObjectByName(`${m.key}-bells`) as THREE.Mesh).geometry);
    expect(leverMesh.geometry).toBe((lib[m.key].scene.getObjectByName(`${m.key}-lever`) as THREE.Mesh).geometry);
    expect(meshes(v.striker)).toHaveLength(0);
    // the static frame mesh is the frame only (the bells / lever are drawn once, by the view)
    const frame = meshes(drawKind('tmBellFrame')).filter(x => x.name.startsWith('prop-tmBellFrame-v0-model'));
    expect(frame).toHaveLength(1);
    expect(frame[0].geometry).toBe((lib[m.key].scene.getObjectByName(`${m.key}-frame`) as THREE.Mesh).geometry);
    // the bells hang under the beam, above head height; the lever's grip at a standing reach in front of the frame
    expect(a.bellLip).toBeGreaterThan(2.1);
    expect(a.bellPivot[1]).toBeGreaterThan(a.bell[1]);
    expect(a.lever[1]).toBeGreaterThan(1.4);
    expect(a.lever[1]).toBeLessThan(2.3);
    expect(a.lever[2]).toBeGreaterThan(0.1);
    const b = bellOf(layout, v.anchors)!, p = b.prop;
    expect(b.lever).toEqual(propPoint(p, a.lever[0], a.lever[1], a.lever[2]));
    expect(b.bell).toEqual(propPoint(p, a.bell[0], a.bell[1], a.bell[2]));
    // without the model the code frame's own points stay
    expect(bellOf(layout)!.lever).toEqual(propPoint(p, 0.7, 1.08, 0.48));
  });

  it('without the files every kind still draws its code parts (no model mesh)', () => {
    for (const kind of TERMINAL_KINDS) {
      if (!layout.props.some(p => p.kind === kind)) continue;
      const ms = meshes(drawKind(kind, false));
      expect(ms.some(x => x.name.includes('-model')), kind).toBe(false);
      expect(ms.some(x => x.name.startsWith(`prop-${kind}-`)), kind).toBe(true);
    }
    const h = terminalPropHandles(layout);
    drawKind('tmBellFrame', false);
    expect(h.bell!.swing).toBe('z');
  });
});
