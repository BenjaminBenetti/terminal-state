// Task studio-surface-military-base-meshy-auth-recovery-20261128-235333-01 (lead): the outdoor replenisher on a district version 3. The
// Military Base's road corridor and compound lie beyond the v2 8 x 8 extent (they are `boundary.lobes`), and the generator lists the road
// and two compound lots as outdoor spawn zones (gen/surface/baseLayout.ts spawnZones). The replenisher's extent rule must accept the lobes,
// or those zones never spawn anything; a v2 district (no lobes) keeps the old single-rect rule exactly.
import {describe, expect, it} from 'vitest';
import {LEVELS} from '../src/levels/registry';
import type {StationLayout} from '../src/gen/stationTypes';
import type {SRect, SurfaceInfo} from '../src/gen/surface/surfaceTypes';
import {OutdoorReplenisher, outdoorFamilyPool, outdoorRulesOf, viewerOf, type ReplenishActor, type ReplenishHost} from '../src/world/surface/replenish';

const inR = (r: SRect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

/** A host that answers only what `check` asks before the extent / zone rules (the distance comes from the viewer). */
function checker(s: SurfaceInfo) {
  const h: ReplenishHost<ReplenishActor> = {
    spawn: () => ({brain: {x: 0, y: 0, z: 0, alive: true}}), remove: () => {}, viewer: () => viewerOf({x: 0, y: 1.6, z: 0}, 0, 0, 75, 16 / 9),
    lineOfSight: () => false, standable: () => null, truck: () => null, active: () => true,
  };
  return new OutdoorReplenisher<ReplenishActor>(h, outdoorRulesOf(s), {seed: s.seed, visit: 1, pool: outdoorFamilyPool(s.host), coatedChance: 0});
}

describe('surface replenisher: the base lobes of a district version 3', () => {
  for (const [host, seed] of [['subway', 3], ['office', 4], ['mall', 8]] as const) {
    it(`${host} ${seed}: the base's spawn zones beyond the extent pass the extent rule`, () => {
      const L = LEVELS[host].generate('surface', {levelSeed: seed, districtVersion: 3}) as StationLayout;
      const s = L.surface as SurfaceInfo;
      expect(s.v).toBe(3);
      const rules = outdoorRulesOf(s);
      expect(rules.lobes).toEqual(s.boundary!.lobes);
      const beyond = s.outdoor.spawnZones.filter(z => !inR(s.extent, (z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2));
      expect(beyond.length, 'the base lists spawn zones beyond the v2 extent').toBeGreaterThan(0);
      const rep = checker(s);
      for (const z of beyond) {
        const x = (z.x0 + z.x1) / 2, zz = (z.z0 + z.z1) / 2;
        // a viewer 50 m away (inside the spawn ring), so the distance rule passes and the next rule decides
        const r = rep.check(viewerOf({x: x + 50, y: 1.6, z: zz}, 0, 0, 75, 16 / 9), x, zz);
        expect(r.ok ? 'ok' : r.why, `${host} ${seed}: zone centre ${x.toFixed(1)}, ${zz.toFixed(1)}`).not.toBe('extent');
      }
      // still refused beyond every clear rect (well outside the walk union)
      const far = rep.check(viewerOf({x: s.boundary!.edge.x1 + 150, y: 1.6, z: s.boundary!.edge.z1 + 150}, 0, 0, 75, 16 / 9),
        s.boundary!.edge.x1 + 100, s.boundary!.edge.z1 + 100);
      expect(far.ok ? 'ok' : far.why).toBe('extent');
    }, 120_000);
  }

  it('a version-2 district keeps the single-rect extent (no lobes in its rules)', () => {
    const L = LEVELS.subway.generate('surface', {levelSeed: 3, districtVersion: 2}) as StationLayout;
    const s = L.surface as SurfaceInfo;
    expect(s.v).toBe(2);
    expect('lobes' in outdoorRulesOf(s)).toBe(false);
  }, 120_000);
});
