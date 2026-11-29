// Task studio-surface-military-base-20261128-204709-01 (lane LOOK): how the Military Base's buildings LOOK — the two military facade
// styles (GEN's list and LOOK's agree), the base programmes' interior families (every older programme keeps its family), the motor pool's
// big roller doors, the stencilled building-number plaques (runtime text) and the armory's heavy door frame. Built on a real generated
// district whose ordinary donor shells are given the base's kind / programmes (GEN's v3 district is built in parallel; its own pins are
// GEN's), so every other building's plan is checked unchanged beside them.
import {describe, expect, it} from 'vitest';
import {LEVELS} from '../src/levels/registry';
import type {StationLayout} from '../src/gen/stationTypes';
import type {SurfaceBase, SurfaceBuilding} from '../src/gen/surface/surfaceTypes';
import {SURFACE_FACADES} from '../src/gen/surface/facades';
import {FACADE_STYLES, INTERIOR_LOOKS, interiorFamilyOf, surfaceStyleOf} from '../src/world/surface/archStyles';
import {BASE_DOORS, baseBuildingLabel, baseDoorDress, entranceFloor, surfaceLookPlan, type BuildingLook} from '../src/world/surface/archPlan';
import {interiorKeys} from '../src/world/surface/archMaterials';
import {generateSurfaceDistrict} from '../src/gen/surface/index';
import type {SurfaceHost} from '../src/gen/surface/surfaceRun';

const gen = (seed: number): StationLayout => LEVELS.subway.generate('surface', {levelSeed: seed});

/** A district with three donor shells made base buildings (the barracks, the armory, the motor pool) and a minimal base record. */
function militarised(seed: number): {layout: StationLayout; ids: {barracks: number; armory: number; pool: number}} {
  const layout = gen(seed), S = layout.surface!;
  // (ordinary closed shells: GEN's base buildings are enterable, their doors ROOMS'; the plaque then centres on the frontage)
  const donors = S.buildings.filter(b => !b.host && b.kind !== 'depot' && b.kind !== 'ruin' && !b.destination && b.storeys <= 3
    && (b.footprint.x1 - b.footprint.x0) > 14 && (b.footprint.z1 - b.footprint.z0) > 14);
  expect(donors.length).toBeGreaterThanOrEqual(3);
  const set = (b: SurfaceBuilding, facade: string, programme: string) => { b.kind = 'military'; b.facade = facade; b.programme = programme; };
  const [barracks, armory, pool] = donors;
  // (GEN may record its generic families — the barracks 'concrete-office', the armory 'industrial-shed' — or the military ids: both draw
  // the military styles)
  set(barracks, 'concrete-office', 'base-barracks');
  set(armory, 'industrial-shed', 'base-armory');
  set(pool, 'military-hangar', 'base-motor-pool');
  const zone = (b: SurfaceBuilding, role: 'barracks' | 'armory' | 'motor-pool', name: string) => ({id: `z${b.id}`, role, name, rect: {...b.footprint}, building: b.id});
  (S as {base?: SurfaceBase}).base = {name: 'Fort Test', side: 'E', fence: {x0: 0, z0: 0, x1: 1, z1: 1}, areas: [], runs: [], gate: {x: 0, z: 0, side: 'E', width: 6}, breaches: [], road: [],
    zones: [zone(barracks, 'barracks', 'Barracks A'), zone(armory, 'armory', 'Armory'), zone(pool, 'motor-pool', 'Motor Pool')],
    loading: {x: 0, z: 0, rot: 0} as never, finds: [], armored: [], crates: []};
  return {layout, ids: {barracks: barracks.id, armory: armory.id, pool: pool.id}};
}

describe('Military Base look: styles and interior families', () => {
  it('both military facades are GEN-listed for the military kind only, drawn in existing sets (concrete / rusted metal), the kind\'s fallback', () => {
    for (const id of ['military-block', 'military-hangar'] as const) {
      const f = SURFACE_FACADES.find(q => q.id === id)!;
      expect(f.kinds).toEqual(['military']);
      expect(FACADE_STYLES[id].id).toBe(id);
    }
    expect(FACADE_STYLES['military-block'].wall).toBe('concrete');
    expect(FACADE_STYLES['military-block'].ground).toBe('none');
    expect(FACADE_STYLES['military-block'].parapet).toBeGreaterThan(0.5); // flat roof behind a parapet
    expect(FACADE_STYLES['military-block'].win.w).toBeLessThan(1.2); // small punched windows, set high
    expect(FACADE_STYLES['military-hangar'].wall).toBe('metal');
    expect(FACADE_STYLES['military-hangar'].ground).toBe('dock');
    // whatever facade family GEN records for a base building, it is drawn in the military styles (the motor pool the hangar); every
    // other kind keeps its own facade's style
    expect(surfaceStyleOf({facade: 'unknown', kind: 'military'}).id).toBe('military-block');
    expect(surfaceStyleOf({facade: 'concrete-office', kind: 'military', programme: 'base-barracks'}).id).toBe('military-block');
    expect(surfaceStyleOf({facade: 'industrial-shed', kind: 'military', programme: 'base-armory'}).id).toBe('military-block');
    expect(surfaceStyleOf({facade: 'industrial-shed', kind: 'military', programme: 'base-motor-pool'}).id).toBe('military-hangar');
    expect(surfaceStyleOf({facade: 'military-hangar', kind: 'military', programme: 'base-gatehouse'}).id).toBe('military-hangar');
    for (const f of SURFACE_FACADES) if (!f.id.startsWith('military-') && (FACADE_STYLES as Record<string, unknown>)[f.id]) {
      for (const k of f.kinds) if (k !== 'military') expect(surfaceStyleOf({facade: f.id, kind: k}).id).toBe(f.id);
    }
  });

  it('base programmes: barracks / command / gatehouse painted block, the motor pool a garage, the armory bare service concrete', () => {
    const fam = (programme: string) => interiorFamilyOf({programme, kind: 'military'});
    expect(fam('base-barracks')).toBe('military');
    expect(fam('base-command')).toBe('military');
    expect(fam('base-gatehouse')).toBe('military');
    expect(fam('base-motor-pool')).toBe('depot');
    expect(fam('base-armory')).toBe('service');
    expect(INTERIOR_LOOKS.military.floor.kind).toBe('vinyl');
    expect(interiorKeys('military')).toEqual({wall: 'surface-in-wall-military', floor: 'surface-in-floor-military-vinyl', ceil: 'surface-in-ceil-plain'});
  });

  it('every programme of real generated districts keeps the family it had (the base words reach no older programme)', () => {
    const LEGACY: readonly [RegExp, string][] = [
      [/depot|rail|repair|yard|garage|workshop|transit/, 'depot'], [/warehouse|factory|plant|industrial|storage|loading/, 'industrial'],
      [/grocer|market|supermarket|deli|butcher|bakery|food|cafe|diner|restaurant|bar\b|liquor/, 'grocery'], [/pharma|clinic|medical|dental|vet|hospital|lab/, 'clinic'],
      [/office|bank|insurance|agency|tower|law|realty|call/, 'office'], [/centre|center|mall|arcade|plaza|gallery|strip/, 'centre'],
      [/library|hall|police|fire|post|civic|court|school|church|museum|military|command|tent/, 'civic'], [/apartment|flat|residen|hotel|motel|hostel|house|walk-?up/, 'residential'],
      [/utility|service|electric|pump|boiler|substation|parking/, 'service'],
    ];
    const KIND: Record<string, string> = {store: 'shop', centre: 'centre', office: 'office', depot: 'depot', civic: 'civic', residential: 'residential', industrial: 'industrial', parking: 'service', ruin: 'service'};
    const legacy = (b: SurfaceBuilding) => { const p = (b.programme ?? '').toLowerCase(); for (const [re, f] of LEGACY) if (re.test(p)) return f; return KIND[b.kind] ?? 'shop'; };
    let n = 0;
    for (const seed of [93, 11]) for (const b of gen(seed).surface!.buildings) { expect(interiorFamilyOf(b), `${b.programme}`).toBe(legacy(b)); n++; }
    expect(n).toBeGreaterThan(40);
  });
});

describe('Military Base look: the buildings drawn', () => {
  const seed = 93;
  const {layout, ids} = militarised(seed);
  const plan = surfaceLookPlan(layout)!;
  const look = (id: number): BuildingLook => plan.buildings.find(b => b.id === id)!;

  it('each base building has its style, its family and a stencilled number plaque over its main door on the frontage', () => {
    for (const [id, style, family, zoneName] of [[ids.barracks, 'military-block', 'military', 'BARRACKS A'], [ids.armory, 'military-block', 'service', 'ARMORY'], [ids.pool, 'military-hangar', 'depot', 'MOTOR POOL']] as const) {
      const bl = look(id);
      expect(bl.style.id).toBe(style);
      expect(bl.family).toBe(family);
      expect(bl.key.startsWith(`surface-facade-${FACADE_STYLES[style].wall}-`)).toBe(true);
      const plaques = bl.signs.filter(s => s.stencil);
      expect(plaques.length, `building ${id}`).toBe(1);
      const p = plaques[0], front = bl.sides.find(s => s.frontage)!;
      expect(p.side).toBe(front.side);
      expect(p.text).toBe(`BLDG ${1100 + id}  ${zoneName}`);
      expect(p.text).toBe(baseBuildingLabel(layout, bl.b));
      expect(p.y1 - p.y0).toBeCloseTo(0.45, 6);
      const e = bl.b.entrances.find(q => q.side === p.side);
      if (e) { const c = front.alongX ? e.x : e.z; expect(c).toBeGreaterThan(p.s0); expect(c).toBeLessThan(p.s1); expect(p.y0).toBeGreaterThan(e.height); }
      expect(bl.signs.filter(s => !s.stencil)).toEqual([]); // no shop / name sign besides it
    }
  });

  it('the motor pool\'s frontage has the big roller doors (5.2 m wide, ~5 m tall); the block\'s windows are small punched ones', () => {
    const pool = look(ids.pool), front = pool.sides.find(s => s.frontage)!;
    const doors = pool.holes.filter(h => h.side === front.side && h.kind === 'shutter');
    if (front.s1 - front.s0 > 9) expect(doors.length).toBeGreaterThan(0);
    // (as tall as the ground storey allows: 5 m in GEN's tall motor-pool storey, less in a donor shell)
    for (const d of doors) { expect(d.s1 - d.s0).toBeCloseTo(5.2, 6); expect(d.y1 - d.y0).toBeCloseTo(Math.min(5.0, pool.storeyHs[0] - 1.2), 6); }
    const block = look(ids.barracks);
    const wins = block.holes.filter(h => h.kind !== 'shutter' && h.kind !== 'air' && h.kind !== 'door-boarded');
    for (const w of wins) expect(w.s1 - w.s0).toBeLessThanOrEqual(FACADE_STYLES['military-block'].win.w + 1e-6);
  });

  it('every other building plans exactly as in the unchanged district (looks per building are independent)', () => {
    const ref = surfaceLookPlan(gen(seed))!;
    const changed = new Set([ids.barracks, ids.armory, ids.pool]);
    for (const bl of plan.buildings) {
      if (changed.has(bl.id)) continue;
      const r = ref.buildings.find(q => q.id === bl.id)!;
      expect({style: bl.style.id, key: bl.key, holes: bl.holes, signs: bl.signs, escapes: bl.escapes}, `building ${bl.id}`)
        .toEqual({style: r.style.id, key: r.key, holes: r.holes, signs: r.signs, escapes: r.escapes});
    }
  });
});

describe('Military Base look: GEN\'s real v3 districts', () => {
  const CASES: [SurfaceHost, number][] = [['subway', 3], ['office', 2], ['mall', 8]];
  for (const [host, seed] of CASES) {
    it(`${host} ${seed}: every base building in the military styles, its family, one stencil plaque naming its zone`, () => {
      const L = generateSurfaceDistrict(host, {levelSeed: seed, surfaceVersion: 2, districtVersion: 3});
      const S = L.surface!, base = S.base!, plan = surfaceLookPlan(L)!;
      const mil = plan.buildings.filter(bl => bl.b.kind === 'military');
      expect(mil.length).toBe(base.zones.filter(z => z.building !== undefined).length);
      for (const bl of mil) {
        const pool = /motor-?pool/.test(bl.b.programme ?? '');
        expect(bl.style.id, `${bl.b.name}`).toBe(pool ? 'military-hangar' : 'military-block');
        expect(bl.family).toBe(interiorFamilyOf(bl.b));
        const plaques = bl.signs.filter(q => q.stencil);
        expect(plaques.length, `${bl.b.name}`).toBe(1);
        const zone = base.zones.find(z => z.building === bl.id)!;
        expect(plaques[0].text).toBe(`BLDG ${1100 + bl.id}  ${zone.name.toUpperCase()}`);
        expect(bl.signs.filter(q => !q.stencil)).toEqual([]);
        // GEN's real motor pool glazes its frontage with live clerestory spans (no decorative roller door fits): its wide vehicle
        // doorway carries the roller-door dressing; the armory's doors the blast frame; the plaque clears the dressing over its door
        if (pool) expect(bl.b.entrances.filter(e => baseDoorDress(bl.b, e) === 'roller').length, 'the motor pool\'s vehicle doorway').toBeGreaterThan(0);
        if (/armou?ry/.test(bl.b.programme ?? '')) expect(bl.b.entrances.every(e => e.door === 'boarded' || baseDoorDress(bl.b, e) === 'blast')).toBe(true);
        const e = bl.b.entrances.find(q => q.side === plaques[0].side), d = e ? baseDoorDress(bl.b, e) : null;
        if (e) expect(plaques[0].y0, `${bl.b.name}: plaque over the door's dressing`).toBeGreaterThanOrEqual(entranceFloor(L, e) + e.height + (d ? BASE_DOORS[d].top : 0.14) + 0.1 - 1e-9);
      }
      // no ordinary city building is drawn in a military style
      for (const bl of plan.buildings) if (bl.b.kind !== 'military') expect(bl.style.id.startsWith('military-'), `${bl.b.name}`).toBe(false);
    });
  }
});
