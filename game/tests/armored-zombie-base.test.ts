// Task studio-surface-military-base-20261128-204709-01 (lane ARMOR, after merging lane GEN's v3 generator): the armored soldiers on REAL
// version-3 districts. Seeds other than lane GEN's own surface-military-base.test.ts cases (one host each per `it`: a district is ~55 MB of
// grids, never cached across tests). Every spawn tagged `armored` is listed by SurfaceBase.armored, is an ordinary-family zombie the rule
// arms (isArmored), stands inside the fence and in the compound (a compound area or a base building's footprint), and there are 10-18 of
// them; the same seed's version-2 district has none; the base guns' armorPen is what the rule reads.
import {describe, expect, it} from 'vitest';
import {CELL} from '../src/gen/grid';
import {generateSurfaceDistrict} from '../src/gen/surface/index';
import {BASE_FENCE} from '../src/gen/surface/baseLayout';
import type {SRect} from '../src/gen/surface/surfaceTypes';
import type {SurfaceHost} from '../src/gen/surface/surfaceRun';
import {isArmored, armorPenOf, CALIBER_ARMOR_PEN} from '../src/ai/armoredZombie';
import {WEAPONS} from '../src/weapons/weapons';
import {BASE_WEAPON_IDS} from '../src/items/militaryBaseIds';
import {installCanvasShim} from './helpers/canvas2d';

installCanvasShim(false);

const CASES: [SurfaceHost, number][] = [['subway', 12], ['office', 13], ['mall', 14]];
const inR = (r: SRect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

describe('armored soldiers on real v3 districts: only inside the fence', () => {
  for (const [host, seed] of CASES) {
    it(`${host} seed ${seed}`, () => {
      const L = generateSurfaceDistrict(host, {levelSeed: seed, surfaceVersion: 2, districtVersion: 3});
      const S = L.surface!, base = S.base!, F = base.fence, tag = `${host} ${seed} (${base.side})`;
      const flagged = L.zombies.flatMap((z, i) => (z.armored ? [i] : []));
      expect([...base.armored].sort((a, b) => a - b), tag).toEqual(flagged);
      expect(flagged.length, tag).toBeGreaterThanOrEqual(BASE_FENCE.armored[0]);
      expect(flagged.length, tag).toBeLessThanOrEqual(BASE_FENCE.armored[1]);
      const areas = new Set(base.areas);
      const mil = S.buildings.filter(b => b.kind === 'military');
      for (const i of flagged) {
        const z = L.zombies[i], at = `${tag} armored #${i} at ${z.x.toFixed(1)},${z.z.toFixed(1)} L${z.level ?? 0}`;
        expect(isArmored(z), at).toBe(true); // an ordinary-family zombie: the rule arms it
        expect(inR(F, z.x, z.z), at).toBe(true);
        const g = L.levels[z.level ?? 0].grid;
        const cx = Math.floor(z.x / CELL), cz = Math.floor(z.z / CELL);
        const inCompound = areas.has(g.area[cz * g.w + cx]) || mil.some(b => inR(b.footprint, z.x, z.z));
        expect(inCompound, at).toBe(true);
      }
      // nothing outside the fence is armored
      for (const [i, z] of L.zombies.entries()) if (!inR(F, z.x, z.z)) expect(z.armored, `${tag} #${i} outside`).toBeUndefined();
      // the same seed's version-2 district: no base, no armored spawn
      const v2 = generateSurfaceDistrict(host, {levelSeed: seed, surfaceVersion: 2, districtVersion: 2});
      expect(v2.surface!.base, tag).toBeUndefined();
      expect(v2.zombies.some(z => z.armored), tag).toBe(false);
    }, 180_000);
  }
});

describe('the base guns: their own armorPen is what the rule reads', () => {
  it('Barrage 0.45, Breacher 0.2 a pellet, Magistrate 0.85; the older guns their caliber default', () => {
    expect(BASE_WEAPON_IDS.map(id => armorPenOf(WEAPONS[id]))).toEqual([0.45, 0.2, 0.85]);
    expect(armorPenOf(WEAPONS.pistol)).toBe(CALIBER_ARMOR_PEN['9x19mm']);
    expect(armorPenOf(WEAPONS.rifle)).toBe(CALIBER_ARMOR_PEN['556x45mm']);
    expect(armorPenOf(WEAPONS.shotgun)).toBe(CALIBER_ARMOR_PEN['12ga']);
    expect(WEAPONS.pistol.armorPen ?? WEAPONS.rifle.armorPen ?? WEAPONS.shotgun.armorPen).toBeUndefined();
  });
});
