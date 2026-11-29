// Task studio-surface-military-base-20261128-204709-01 (lane MAP): THE PLANNING MAP OF A DISTRICT VERSION 3 — its Military Base on the
// command tent's sheet and the truck's dash copy (world/surface/map{Model,Draw,Labels,Runtime}.ts). User: "...a meaningful route to one
// Military Base in each newly realized Surface district... Show it on the existing Surface map without undoing that map's readability."
// On GEN's REAL districts (LEVELS.<host>.generate('surface', {districtVersion: 3}): every base side N / S / E / W, one and two breaches):
//  - v1 / v2 unchanged: the six legibility districts' model, overlay SVG and table-top canvas calls are byte-identical to the sheet before
//    this lane (digests taken on the feature head a336ba3 with the legibility test's states); a v1 / v2 frame is its extent;
//  - the outline is the city's extent + the clear lobes (the road corridor, the compound + band), the frame its bounding box (+ the name's
//    room); the grid continues over it; the fog is shaded on the outline only; the exploration record covers the frame;
//  - every marker stands on its real place (the base's zones / compound through the new 'base' ref); the base's buildings, zones,
//    breaches, name and GEN's base notes are all marked; the access road is a named street;
//  - THE MAIN DISTRICT IS UNTOUCHED: every city label of a v3 sheet is placed exactly where the same sheet without its base places it
//    (the base's labels come after, and never inside a city label's room); no label overlaps another, a symbol or the base layer's
//    symbols; no forced overlap; the base's labels on the frame, the city's on the extent;
//  - the overlay draws the outline (neat line + margin paper beyond), the fence runs (HESCO / chain), the gate, the breaches, the towers,
//    the helipad and the legend rows; the table / dash canvas fits the frame and draws the base's name, its armory and its motor pool
//    (the small copy; the full sheet names every base building) without overlaps;
//  - the runtime explores the base like the city: the record over the frame, the armory entered and remembered.
import {createHash} from 'node:crypto';
import {describe, expect, it} from 'vitest';
import {LEVELS} from '../src/levels/registry';
import type {StationLayout} from '../src/gen/stationTypes';
import type {SRect, SurfaceInfo} from '../src/gen/surface/surfaceTypes';
import {surfaceKeyOf} from '../src/gen/surface/surfaceRun';
import {createRun} from '../src/run/runState';
import {EXPLORE, SURFACE_LIFE_LANE, exploreGridFor, isExplored, markDisc} from '../src/world/surface/mapExplore';
import {buildPlanningMap, gridLines, mapFrame, mapOutline, mapSignature, outlineShape, placeAt, refHolds, type MapState, type PlanningMap} from '../src/world/surface/mapModel';
import {MAP_WRAP, baseSymbols, drawPlanningCanvas, layoutPlanningLabels, renderPlanningSvg, sheetBox, type MapCtx} from '../src/world/surface/mapDraw';
import {LABEL_RINGS, LINE, crowds, overlaps, textWidth, wrapText, type LBox} from '../src/world/surface/mapLabels';
import {SurfaceMapRuntime} from '../src/world/surface/mapRuntime';

type Host = 'subway' | 'office' | 'mall';
const sha = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const centre = (r: SRect) => ({x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2});
const inR = (r: SRect, x: number, z: number, pad = 0) => x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;
const within = (outer: SRect | LBox, r: SRect | LBox, eps = 1e-6) => r.x0 >= outer.x0 - eps && r.z0 >= outer.z0 - eps && r.x1 <= outer.x1 + eps && r.z1 <= outer.z1 + eps;

const cache = new Map<string, {layout: StationLayout; s: SurfaceInfo}>();
function district(host: Host, seed: number, v: 2 | 3): SurfaceInfo { return layoutOf(host, seed, v).s; }
function layoutOf(host: Host, seed: number, v: 2 | 3): {layout: StationLayout; s: SurfaceInfo} {
  const key = `${host}:${seed}:${v}`;
  let d = cache.get(key);
  if (!d) {
    const layout = LEVELS[host].generate('surface', v === 3 ? {levelSeed: seed, surfaceVersion: 2, districtVersion: 3} : {levelSeed: seed, surfaceVersion: 2}) as StationLayout;
    const s = layout.surface as SurfaceInfo;
    s.portal.label ||= 'Back inside';
    // (only the record is kept: a district's grids are ~55 MB; the runtime case below regenerates its own)
    d = {layout: {...layout, levels: [], props: layout.props} as StationLayout, s};
    cache.set(key, d);
  }
  return d;
}

/** The legibility test's run state (tests/surface-map-legibility.test.ts state()): the tent's table, the truck parked, shops entered. */
function state(s: SurfaceInfo, explored: 'early' | 'partly', grid = exploreGridFor(mapFrame(s))): MapState {
  const g = grid, r = s.checkpoint.mapTable.read, cp = centre(s.checkpoint.rect);
  markDisc(g, s.portal.pose.x, s.portal.pose.z, EXPLORE.revealM);
  markDisc(g, r.x, r.z, EXPLORE.revealM);
  const shops = s.buildings.filter(b => b.destination && b.enterable && b.id !== s.depot.building && b.kind !== 'military')
    .sort((a, b) => Math.hypot(centre(a.footprint).x - cp.x, centre(a.footprint).z - cp.z) - Math.hypot(centre(b.footprint).x - cp.x, centre(b.footprint).z - cp.z));
  const entered = shops.slice(0, explored === 'early' ? 1 : 4);
  for (const b of entered) markDisc(g, centre(b.footprint).x, centre(b.footprint).z, EXPLORE.interiorRevealM);
  if (explored === 'partly') {
    const C = s.core;
    for (let t = 0; t <= 1; t += 0.04) markDisc(g, C.x0 + (C.x1 - C.x0) * t, (C.z0 + C.z1) / 2, EXPLORE.revealM);
    for (let t = 0; t <= 1; t += 0.04) markDisc(g, (C.x0 + C.x1) / 2, C.z0 + (C.z1 - C.z0) * t, EXPLORE.revealM);
  }
  const stats = new Map(entered.map((b, i) => [b.id, [{holders: 5, searched: 1, hostiles: 0, down: 0}, {holders: 7, searched: 7, hostiles: 3, down: 3}, {holders: 0, searched: 0, hostiles: 4, down: 1}, {holders: 3, searched: 2, hostiles: 2, down: 1}][i % 4]]));
  const depot = centre(s.buildings.find(b => b.id === s.depot.building)!.footprint);
  return {
    explore: g, entered: new Set(entered.map(b => b.id)), stats,
    reports: [{...depot, text: 'Depot: 1 of 1 train unit here (item scanner)', kind: 'supply', source: 'cargo', key: 'recoverables'}],
    player: {x: r.x, z: r.z, yaw: r.yaw}, truck: {x: s.truck.x, z: s.truck.z, yaw: s.truck.yaw},
  };
}

/** A recording 2D context: every call with its arguments (2 decimals) and the style state it drew with. */
function recorder(): {ctx: MapCtx; log: string[]} {
  const log: string[] = [];
  const st = {fillStyle: '' as unknown, strokeStyle: '' as unknown, lineWidth: 1, font: '', textAlign: 'left', globalAlpha: 1};
  const r = (v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
  const call = (k: string) => (...a: unknown[]) => { log.push(`${k}(${a.map(r).join(',')})|${String(st.fillStyle)}|${String(st.strokeStyle)}|${r(st.lineWidth)}|${st.font}|${st.textAlign}|${r(st.globalAlpha)}`); };
  const ctx = new Proxy(st as unknown as MapCtx, {
    get: (t, k) => (typeof k === 'string' && ['save', 'restore', 'setTransform', 'fillRect', 'strokeRect', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'fill', 'stroke', 'arc', 'fillText', 'clip', 'rect'].includes(k) ? call(k) : (t as unknown as Record<string, unknown>)[k as string]),
    set: (t, k, v) => { (t as unknown as Record<string, unknown>)[k as string] = v; return true; },
  });
  return {ctx, log};
}

/** The v2 sheets as they were before this lane (feature head a336ba3): model JSON, overlay SVG, table-top canvas calls. */
const V2_SHEETS: Record<string, {model: string; svg: string; canvas: string}> = {
  'office:61488949:early': {model: 'e8fef5feea075721', svg: 'fc153acb14b60a13', canvas: 'fc1f3ca149396f02'},
  'office:61488949:partly': {model: '26c40e2de9d9f2af', svg: '53fd3899f6dcb4d2', canvas: 'd119bb7ce3e6a21f'},
  'office:9:early': {model: '700be6dbd19dfaab', svg: '90f7275d286892e7', canvas: '75c821fcfa7b1ad8'},
  'office:9:partly': {model: 'f1037c72456b9dbd', svg: '0f686248140d713f', canvas: '3c7037873573869b'},
  'subway:7:early': {model: '10d1f52fc316d81a', svg: 'c4fddebc9e1127d5', canvas: '4eefbb53bafff18b'},
  'subway:7:partly': {model: 'f8471557628af27b', svg: '3ee83ae061ddd863', canvas: 'ba9b71f2f0c2f4ed'},
  'subway:21:early': {model: '8cc5268ecc6038a2', svg: 'b016b086a8ef7076', canvas: 'f0cbf8f0eed9b787'},
  'subway:21:partly': {model: '985fd090745237e8', svg: '6e54b53eaee72348', canvas: 'a624c7d9dde5059b'},
  'mall:13:early': {model: 'd20c92174d8ccf7e', svg: '11f0f148f4559a50', canvas: '66b1512004c49bfb'},
  'mall:13:partly': {model: 'ac267cc5a3fb6983', svg: '599fb1940aa04dd3', canvas: 'c2a675697d5497e5'},
  'mall:4:early': {model: '737a3750628edea3', svg: '6d275bfff1744714', canvas: 'e1cdb631c9b83161'},
  'mall:4:partly': {model: '135f507da99658b4', svg: '2db9b42e8d469804', canvas: '3d5e35e2162e82a4'},
};

/** v3 districts: every base side, one and two breaches. */
const V3: readonly [Host, number, string][] = [['subway', 3, 'E'], ['office', 4, 'W'], ['mall', 2, 'S'], ['office', 12, 'N'], ['subway', 7, 'N'], ['mall', 10, 'S']];

/** The same sheet without its base: the city's own markers and streets, the extent as the frame (the grid kept: the same references). */
function cityOnly(m: PlanningMap): PlanningMap {
  const road = new Set(m.base?.road ?? []);
  return {...m, markers: m.markers.filter(k => !k.base), streets: m.streets.map(q => (road.has(q.id) ? {...q, label: null} : q)), frame: undefined, outline: undefined, base: undefined};
}

describe('Surface Run planning map: version 1 / 2 sheets are unchanged', () => {
  it('the six legibility districts: model, overlay SVG and table-top canvas byte-identical to the sheet before the Military Base', () => {
    for (const [key, want] of Object.entries(V2_SHEETS)) {
      const [host, seed, tag] = key.split(':') as [Host, string, 'early' | 'partly'];
      const s = district(host, Number(seed), 2);
      expect(s.base, key).toBeUndefined();
      expect(mapFrame(s), key).toBe(s.extent);
      expect(mapOutline(s), key).toEqual([s.extent]);
      const m = buildPlanningMap(s, state(s, tag));
      expect(m.frame === undefined && m.outline === undefined && m.base === undefined, key).toBe(true);
      expect(m.markers.some(k => k.base || k.kind === 'base' || k.kind === 'zone' || k.kind === 'breach'), key).toBe(false);
      const {ctx, log} = recorder();
      drawPlanningCanvas(ctx, m, 1024);
      expect({model: sha(JSON.stringify(m)), svg: sha(renderPlanningSvg(m)), canvas: sha(log.join('\n'))}, key).toEqual(want);
    }
  }, 180_000);

  it('v1: the frame is the extent, the grid the city grid, no base markers', () => {
    let seed = 1;
    let s: SurfaceInfo | undefined;
    for (; seed < 40 && !s; seed++) s = LEVELS.subway.generate('surface', {levelSeed: seed, surfaceVersion: 1}).surface as SurfaceInfo | undefined;
    expect(s!.v).toBe(1);
    expect(mapFrame(s!)).toBe(s!.extent);
    const m = buildPlanningMap(s!, {explore: exploreGridFor(s!.extent), entered: new Set()});
    expect(m.frame).toBeUndefined();
    expect(m.grid.xs[0]).toBe(s!.extent.x0);
    expect(m.grid.xs.at(-1)).toBe(s!.extent.x1);
    expect(m.grid.cols.length).toBe(s!.cols);
    expect(m.markers.some(k => k.base)).toBe(false);
  }, 120_000);
});

describe('Surface Run planning map: the Military Base of a version 3 district', () => {
  it('the outline, the frame, the grid over it, the fog on the outline only; every marker on its real place', () => {
    for (const [host, seed, side] of V3) {
      const tag = `${host} ${seed}`, s = district(host, seed, 3), B = s.base!;
      expect(s.v, tag).toBe(3);
      expect(B.side, tag).toBe(side);
      const outline = mapOutline(s), F = mapFrame(s);
      expect(outline[0], tag).toBe(s.extent);
      expect(outline.slice(1), tag).toEqual(s.boundary!.lobes);
      for (const r of [...outline, B.fence]) expect(within(F, r), `${tag} frame holds ${JSON.stringify(r)}`).toBe(true);
      expect(within(s.boundary!.edge, F), `${tag}: the frame inside the walkable edge`).toBe(true);
      // the frame reaches past the city on the base side only
      const grow = {N: s.extent.z0 - F.z0, S: F.z1 - s.extent.z1, W: s.extent.x0 - F.x0, E: F.x1 - s.extent.x1};
      for (const k of ['N', 'S', 'E', 'W'] as const) expect(grow[k] > 100, `${tag} grows ${k}: ${grow[k]}`).toBe(k === side);
      // the grid: the city's block lines, continued over the frame at the city's pitch
      const G = gridLines(s), pitch = (s.extent.x1 - s.extent.x0) / s.cols;
      expect([G.xs[0], G.xs.at(-1), G.zs[0], G.zs.at(-1)], tag).toEqual([F.x0, F.x1, F.z0, F.z1]);
      for (const ls of [G.xs, G.zs]) for (let i = 1; i < ls.length; i++) {
        expect(ls[i] - ls[i - 1], `${tag} square`).toBeGreaterThan(pitch * 0.3);
        expect(ls[i] - ls[i - 1], `${tag} square`).toBeLessThan(pitch * 1.4);
      }
      expect(G.xs.length - 1 + G.zs.length - 1, tag).toBeGreaterThan(s.cols + s.rows); // (squares added on the base side)
      const m = buildPlanningMap(s, state(s, 'early'));
      expect(m.frame, tag).toEqual(F);
      expect(m.outline, tag).toEqual(outline);
      expect(m.grid.cols.length, tag).toBe(G.xs.length - 1);
      // the fog: only on cells overlapping the outline; the explored share over those cells
      const g = state(s, 'early').explore;
      let on = 0;
      for (let r = 0; r < g.h; r++) for (let c = 0; c < g.w; c++) {
        const x0 = g.x0 + c * g.cell, z0 = g.z0 + r * g.cell;
        if (outline.some(o => x0 < o.x1 && x0 + g.cell > o.x0 && z0 < o.z1 && z0 + g.cell > o.z0)) on++;
      }
      let fogCells = 0;
      for (const [r, c0, c1] of m.fog.runs) for (let c = c0; c <= c1; c++) {
        fogCells++;
        const x0 = m.fog.x0 + c * m.fog.cell, z0 = m.fog.z0 + r * m.fog.cell;
        expect(outline.some(o => x0 < o.x1 && x0 + m.fog.cell > o.x0 && z0 < o.z1 && z0 + m.fog.cell > o.z0), `${tag} fog cell ${c},${r} off the outline`).toBe(true);
      }
      expect(m.explored, tag).toBeCloseTo((on - fogCells) / on, 9);
      // the markers: every one on its real place; the base's all there
      for (const mk of m.markers) expect(refHolds(s, mk.ref, mk.x, mk.z), `${tag} ${mk.id} ${mk.kind} ${JSON.stringify(mk.ref)}`).toBe(true);
      const mil = s.buildings.filter(b => b.kind === 'military');
      expect(mil.length, tag).toBe(7);
      for (const b of mil) {
        const mk = m.markers.find(k => k.ref.type === 'building' && k.ref.id === b.id)!;
        expect(mk, `${tag} ${b.name}`).toMatchObject({kind: 'destination', label: b.name, symbol: 'military', base: true});
      }
      expect(m.markers.find(k => k.kind === 'base'), tag).toMatchObject({label: B.name, ref: {type: 'base'}, base: true});
      const zones = B.zones.filter(z => z.building === undefined && z.role !== 'tower');
      expect(zones.map(z => z.role).sort(), tag).toEqual(['fuel', 'helipad', 'motor-pool', 'motor-pool', 'parade']);
      for (const z of zones) expect(m.markers.find(k => k.id === `z-${z.id}`), `${tag} ${z.id}`).toMatchObject({kind: 'zone', label: z.name, ref: {type: 'base', zone: z.id}});
      expect(m.markers.filter(k => k.kind === 'breach').length, tag).toBe(B.breaches.length);
      // GEN's notes, the base's included, all stand on real places and are printed; the base's carry the flag
      expect(s.notes.every(n => placeAt(s, n.x, n.z)), tag).toBe(true);
      const notes = m.markers.filter(k => k.kind === 'note');
      expect(notes.map(k => k.label), tag).toEqual(s.notes.map(n => n.text));
      for (const text of [`${B.name}: military base, restricted`, 'Armory: weapons and ammunition', 'Motor pool: the truck can load here', 'Armored soldiers inside the fence']) {
        expect(notes.find(k => k.label === text), `${tag} ${text}`).toMatchObject({base: true});
      }
      expect(notes.filter(k => !k.base).every(k => inR(s.extent, k.x, k.z)), `${tag}: the city's notes in the city`).toBe(true);
      // the access road: a named avenue of the sheet, labelled
      const road = m.streets.find(q => q.id === B.road[0])!;
      expect(road, tag).toMatchObject({name: s.streets.find(q => q.id === B.road[0])!.name, rank: 'avenue'});
      expect(road.label, tag).not.toBeNull();
      expect(m.base, tag).toMatchObject({name: B.name, side: B.side, fence: B.fence, gate: B.gate, breaches: B.breaches, road: B.road});
      expect(m.base!.runs.map(r => r.kind).filter(k => k === 'hesco').length, tag).toBeGreaterThanOrEqual(2);
      expect(m.base!.towers.length, tag).toBe(4);
    }
  }, 240_000);

  it('the outline shape: the margin beyond it and its neat line exactly bound the union', () => {
    for (const [host, seed] of V3.slice(0, 3)) {
      const s = district(host, seed, 3), F = mapFrame(s), O = mapOutline(s), sh = outlineShape(F, O);
      const inU = (x: number, z: number) => O.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
      for (const r of sh.outside) {
        expect(within(F, r)).toBe(true);
        const c = centre(r);
        expect(inU(c.x, c.z), `${host} ${seed} outside rect in the union`).toBe(false);
        for (const o of O) expect(overlaps({x0: r.x0 + 1e-6, z0: r.z0 + 1e-6, x1: r.x1 - 1e-6, z1: r.z1 - 1e-6}, o)).toBe(false);
      }
      // the areas add up: frame = union + outside
      const area = (r: SRect) => (r.x1 - r.x0) * (r.z1 - r.z0);
      let union = 0;
      for (let z = F.z0 + 0.5; z < F.z1; z += 1) for (let x = F.x0 + 0.5; x < F.x1; x += 1) if (inU(x, z)) union++;
      expect(Math.abs(area(F) - sh.outside.reduce((n, r) => n + area(r), 0) - union) / area(F)).toBeLessThan(0.01);
      // each neat-line segment has the union on exactly one side
      for (const [x0, z0, x1, z1] of sh.edges) {
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, h = z0 === z1;
        const a = h ? inU(mx, mz - 0.25) : inU(mx - 0.25, mz), b = h ? inU(mx, mz + 0.25) : inU(mx + 0.25, mz);
        expect(a !== b, `${host} ${seed} edge ${x0},${z0}-${x1},${z1}`).toBe(true);
      }
      expect(sh.edges.length).toBeGreaterThanOrEqual(8); // (an irregular outline: more than a rect's four sides)
    }
    // one rect: the rect itself, no margin
    const r = {x0: 0, z0: 0, x1: 10, z1: 20};
    expect(outlineShape(r, [r])).toEqual({outside: [], edges: [[0, 0, 10, 0], [0, 20, 10, 20], [0, 0, 0, 20], [10, 0, 10, 20]]});
  }, 120_000);

  it('the main district is untouched: every city label exactly where the sheet without its base puts it; the base labels clear of all', () => {
    for (const [host, seed] of V3) for (const tag of ['early', 'partly'] as const) {
      const key = `${host} ${seed} ${tag}`, s = district(host, seed, 3), m = buildPlanningMap(s, state(s, tag));
      const L = layoutPlanningLabels(m), C = layoutPlanningLabels(cityOnly(m));
      const baseIds = new Set(m.markers.filter(k => k.base).map(k => k.id)), road = new Set(m.base!.road.map(id => `s${id}`));
      const isBase = (l: typeof L.labels[number]) => road.has(l.id) || l.markers.some(id => baseIds.has(id));
      const city = L.labels.filter(l => !isBase(l)), base = L.labels.filter(isBase);
      expect(city.map(l => [l.id, l.placed]), `${key}: the city's labels`).toEqual(C.labels.map(l => [l.id, l.placed]));
      expect(C.stats.overlap, key).toBe(0);
      // no overlap anywhere; no label over a symbol / the base's symbols / the fixed text; every label on the sheet's frame
      expect(L.stats.overlap, key).toBe(0);
      const F = m.frame!, E = m.extent, syms = baseSymbols(m.base!);
      for (let i = 0; i < L.labels.length; i++) {
        const a = L.labels[i].placed.box;
        expect(within(F, a), `${key} ${L.labels[i].id} on the frame`).toBe(true);
        for (let j = i + 1; j < L.labels.length; j++) {
          expect(overlaps(a, L.labels[j].placed.box), `${key} ${L.labels[i].id} x ${L.labels[j].id}`).toBe(false);
          // (level text — a zone's name too — keeps a word space and more from other level text: never read as one phrase)
          if (L.labels[i].kind !== 'street' && L.labels[j].kind !== 'street') expect(crowds(a, L.labels[j].placed.box, LABEL_RINGS.apartX, LABEL_RINGS.apartZ), `${key} ${L.labels[i].id} crowds ${L.labels[j].id}`).toBe(false);
        }
        for (const ic of L.icons) expect(overlaps(a, ic.box), `${key} ${L.labels[i].id} over ${ic.id}`).toBe(false);
        for (const sb of syms) expect(overlaps(a, sb.box), `${key} ${L.labels[i].id} over ${sb.id}`).toBe(false);
        for (const f of L.fixed) expect(overlaps(a, f), `${key} ${L.labels[i].id} over fixed text`).toBe(false);
      }
      for (const l of city) if (l.kind !== 'player' && l.kind !== 'truck') expect(within(E, l.placed.box), `${key} ${l.id} in the city`).toBe(true);
      // the base: its name, every building's name, its zones, its breaches and GEN's base notes are printed
      const text = (l: typeof L.labels[number]) => l.lines.map(q => q.text).join(' ');
      expect(base.find(l => l.kind === 'base')?.lines[0].text, key).toBe(s.base!.name.toUpperCase());
      for (const b of s.buildings.filter(q => q.kind === 'military')) expect(base.some(l => l.kind === 'dest' && text(l).includes(wrapText(b.name, MAP_WRAP.name)[0])), `${key} ${b.name}`).toBe(true);
      for (const z of m.markers.filter(k => k.kind === 'zone')) expect(base.some(l => l.kind === 'zone' && l.lines[0].text === z.label), `${key} ${z.label}`).toBe(true);
      expect(base.filter(l => l.kind === 'breach').length, key).toBe(s.base!.breaches.length);
      for (const mk of m.markers.filter(k => k.kind === 'note' && k.base)) expect(base.some(l => l.kind === 'note' && l.markers.includes(mk.id)), `${key} ${mk.label}`).toBe(true);
      expect(base.some(l => l.kind === 'street' && road.has(l.id)), `${key}: the access road's name`).toBe(true);
      // readable: few fallbacks, rarer crossed leaders
      expect(base.filter(l => l.placed.fallback).length, `${key}: base fallbacks`).toBeLessThanOrEqual(4);
      expect(base.filter(l => l.placed.crossed).length, `${key}: base crossed`).toBeLessThanOrEqual(1);
    }
  }, 240_000);

  it('the overlay draws the outline, the fence runs, the gate, the breaches, the towers, the helipad and the legend rows', () => {
    for (const [host, seed] of V3.slice(0, 4)) {
      const key = `${host} ${seed}`, s = district(host, seed, 3), m = buildPlanningMap(s, state(s, 'early')), svg = renderPlanningSvg(m), B = sheetBox(m), F = m.frame!;
      expect(svg, key).toContain(`viewBox="${[B.x, B.y, B.w, B.h].map(v => (Math.round(v * 10) / 10).toString()).join(' ')}"`);
      expect(B.x, key).toBeLessThan(F.x0);
      expect(B.y + B.h, key).toBeGreaterThan(F.z1);
      expect(svg).toContain('class="spm-outline"');
      expect(svg).toContain('class="spm-outside"');
      expect(svg).toContain('class="spm-fence-hesco"');
      expect(svg).toContain('class="spm-fence-chain"');
      expect(svg).toContain(`class="spm-gate" data-at="${(Math.round(s.base!.gate.x * 10) / 10)},${(Math.round(s.base!.gate.z * 10) / 10)}"`);
      expect((svg.match(/class="spm-tower"/g) ?? []).length).toBe(4);
      expect(svg).toContain('class="spm-helipad"');
      expect((svg.match(/class="spm-breach"/g) ?? []).length).toBe(s.base!.breaches.length);
      expect((svg.match(/data-zone="/g) ?? []).length).toBe(m.base!.zones.length);
      for (const t of ['Military base building', 'HESCO wall', 'Chain-link fence', 'Vehicle gate', 'Fence breach (on foot)', 'Watchtower', 'District edge (fog beyond)']) expect(svg, t).toContain(`>${t}</text>`);
      expect(svg).toContain(s.base!.name.toUpperCase());
    }
  }, 120_000);

  it('the table-top / dash canvas: the frame fitted, the base name and building names drawn, no text overlapping', () => {
    for (const [host, seed] of V3.slice(0, 4)) {
      const key = `${host} ${seed}`, s = district(host, seed, 3), m = buildPlanningMap(s, state(s, 'early'));
      const texts: {t: string; x: number; y: number; size: number; align: string; w: number | undefined}[] = [];
      const ctx = {fillStyle: '' as unknown, strokeStyle: '' as unknown, lineWidth: 1, font: '', textAlign: 'left', globalAlpha: 1,
        save() {}, restore() {}, setTransform() {}, fillRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {}, arc() {},
        fillText(t: string, x: number, y: number, w?: number) { texts.push({t, x, y, size: Number(/(\d+)px/.exec(this.font)![1]), align: this.textAlign, w}); },
      };
      const out = drawPlanningCanvas(ctx as MapCtx, m, 1024), F = m.frame!;
      expect(out.scale * Math.max(F.x1 - F.x0, F.z1 - F.z0), key).toBeCloseTo(1024 * 0.9, 6);
      const labels = texts.filter(t => t.w !== undefined);
      const box = (t: typeof texts[number]): LBox => {
        const x0 = t.align === 'left' ? t.x : t.align === 'right' ? t.x - t.w! : t.x - t.w! / 2;
        return {x0, z0: t.y - t.size * LINE.ascent, x1: x0 + t.w!, z1: t.y + t.size * LINE.descent};
      };
      // the names inside the centred frame; the grid references (drawn without a width) in the margin round it, clear of every name
      const fw = (F.x1 - F.x0) * out.scale, fh = (F.z1 - F.z0) * out.scale, pad = 1024 * 0.05;
      const frame = {x0: pad + (1024 - pad * 2 - fw) / 2, z0: pad + (1024 - pad * 2 - fh) / 2, x1: pad + (1024 - pad * 2 + fw) / 2, z1: pad + (1024 - pad * 2 + fh) / 2};
      const refs = texts.filter(t => t.w === undefined).map(t => { const w = textWidth(t.t, {size: t.size, bold: true}); return {x0: t.x - w / 2, z0: t.y - t.size * LINE.ascent, x1: t.x + w / 2, z1: t.y + t.size * LINE.descent}; });
      expect(refs.length, key).toBe(m.grid.cols.length + m.grid.rows.length);
      for (let i = 0; i < labels.length; i++) {
        expect(within(frame, box(labels[i]), 1e-6), `${key} ${labels[i].t} in the frame`).toBe(true);
        for (let j = i + 1; j < labels.length; j++) expect(overlaps(box(labels[i]), box(labels[j])), `${key} ${labels[i].t} x ${labels[j].t}`).toBe(false);
        for (const r of refs) expect(overlaps(box(labels[i]), r), `${key} ${labels[i].t} over a grid reference`).toBe(false);
      }
      const shown = labels.map(t => t.t);
      expect(shown, key).toContain(s.base!.name.toUpperCase());
      expect(labels.find(t => t.t === s.base!.name.toUpperCase())!.size, key).toBeGreaterThan(labels.find(t => t.t === 'YOU')!.size);
      // (the small copy names the armory and the motor pool; the full sheet every base building)
      const named = s.buildings.filter(q => q.kind === 'military' && (q.programme === 'base-armory' || q.programme === 'base-motor-pool'));
      expect(named.length, key).toBe(2);
      for (const b of named) expect(shown.join(' '), `${key} ${b.name}`).toContain(wrapText(b.name, MAP_WRAP.name)[0]);
      for (const b of s.buildings.filter(q => q.kind === 'military' && !named.includes(q))) expect(shown, `${key} ${b.name}`).not.toContain(wrapText(b.name, MAP_WRAP.name)[0]);
      for (const mk of m.markers.filter(k => (k.kind === 'destination' || k.kind === 'depot') && !k.base)) expect(shown.join(' '), mk.label).toContain(wrapText(mk.label, MAP_WRAP.name)[0]);
      expect(out.labels.overlap, key).toBe(0);
    }
  }, 120_000);

  it('live markers: the truck at the loading point stands at its pose; beside the base, outside the outline, it is pinned "(in the fog)"', () => {
    const s = district('mall', 2, 3), B = s.base!, g = exploreGridFor(mapFrame(s));
    const at = (p: {x: number; z: number}) => buildPlanningMap(s, {explore: g, entered: new Set(), truck: {...p, yaw: 0}}).markers.find(k => k.kind === 'truck');
    expect(at(B.loading)).toMatchObject({x: B.loading.x, z: B.loading.z, label: 'Truck'});
    // in the blank corner beside the compound (inside the walkable edge, outside every outline rect)
    const F = mapFrame(s), O = mapOutline(s);
    const corner = {x: F.x0 + 6, z: F.z1 - 6};
    expect(O.some(r => inR(r, corner.x, corner.z)), 'the corner is off the outline').toBe(false);
    const t = at(corner)!;
    expect(t.label).toBe('Truck (in the fog)');
    expect(O.some(r => inR(r, t.x, t.z, 1e-9)), 'pinned onto the outline').toBe(true);
  }, 120_000);
});

describe('Surface Run planning map: the runtime explores the base like the city', () => {
  it('the record covers the frame; walking into the armory explores and enters it, remembered on re-entry; the sheet shows it', () => {
    const layout = LEVELS.subway.generate('surface', {levelSeed: 2, surfaceVersion: 2, districtVersion: 3}) as StationLayout;
    const s = layout.surface as SurfaceInfo;
    const key = surfaceKeyOf({level: 'subway', section: 'main', station: 'st-1'});
    const run = createRun({seeds: {subway: 1, office: 2, mall: 3, market: 4, bunker: 5, terminal: 8, skyways: 6, reactor: 7}, start: key, levels: LEVELS});
    run.current = key;
    const player = {x: s.portal.pose.x, z: s.portal.pose.z, y: s.portal.pose.y, eye: s.portal.pose.y + 1.6, yaw: 0, pitch: 0, alive: true};
    let area = -1;
    const game = {
      run, layout, player, state: 'playing', zombies: [], containers: null, skywaysCar: null,
      levels: {areaAt: () => area}, scene: {add() {}},
      sectionHooks: [] as {build?(l: StationLayout): void; teardown?(): void}[], frameHooks: [] as ((dt: number) => void)[], interactHandlers: [] as (() => boolean)[],
      promptProviders: [] as (() => string | null)[], stateListeners: [] as ((s: string) => void)[],
      layoutIndexOf: () => undefined, input: {down: () => false, suppressUntilRelease() {}},
      setState(st: string) { this.state = st; for (const f of this.stateListeners) f(st); },
      enterPlay() { this.setState('playing'); return Promise.resolve(); },
    };
    const rt = new SurfaceMapRuntime(game as never).install();
    for (const h of game.sectionHooks) h.build?.(layout);
    const F = mapFrame(s), G = exploreGridFor(F);
    expect([rt.grid!.x0, rt.grid!.z0, rt.grid!.w, rt.grid!.h]).toEqual([G.x0, G.z0, G.w, G.h]);
    expect(G.w * G.h).toBeGreaterThan(exploreGridFor(s.extent).w * exploreGridFor(s.extent).h);
    const armory = s.buildings.find(b => b.programme === 'base-armory')!, c = centre(armory.footprint);
    expect(rt.model()!.buildings.find(b => b.id === armory.id)!.explored).toBe(false);
    Object.assign(player, c); area = armory.areas[0];
    for (const f of game.frameHooks) f(0.5);
    expect(isExplored(rt.grid!, c.x, c.z)).toBe(true);
    expect(rt.entered.has(armory.id)).toBe(true);
    expect(run.laneStore<{e: number[]; w: number; h: number}>(SURFACE_LIFE_LANE, key)).toMatchObject({w: G.w, h: G.h});
    expect(run.laneStore<{e: number[]}>(SURFACE_LIFE_LANE, key)!.e).toContain(armory.id);
    const m = rt.model()!;
    expect(m.buildings.find(b => b.id === armory.id)).toMatchObject({explored: true, entered: true});
    expect(m.markers.find(k => k.ref.type === 'building' && k.ref.id === armory.id && k.kind === 'destination')!.entered).toBe(true);
    // its life report ('Entered' / its hostiles down / searched: the fixture has no live enemies or holders) on the base, printed with its name
    const rep = m.markers.find(k => k.kind === 'report' && k.ref.type === 'building' && k.ref.id === armory.id && !k.label.startsWith('Broken'))!;
    expect(rep).toMatchObject({base: true});
    expect(rep.label).toMatch(/^(Entered|Cleared|\d+ hostiles? down)/);
    const L = layoutPlanningLabels(m);
    expect(L.labels.find(l => l.kind === 'dest' && l.markers.includes(rep.id))!.lines.map(l => l.text)).toContain(rep.label);
    expect(mapSignature(m)).not.toBe(mapSignature(buildPlanningMap(s, {explore: exploreGridFor(F), entered: new Set()})));
    // leave and come back: restored from the district's memory
    for (const h of game.sectionHooks) h.teardown?.();
    area = -1;
    Object.assign(player, {x: s.portal.pose.x, z: s.portal.pose.z});
    for (const h of game.sectionHooks) h.build?.(layout);
    expect(rt.counts.restored).toBe(1);
    expect(rt.entered.has(armory.id)).toBe(true);
    expect(isExplored(rt.grid!, c.x, c.z)).toBe(true);
    expect(rt.model()!.buildings.find(b => b.id === armory.id)).toMatchObject({explored: true, entered: true});
  }, 120_000);
});
