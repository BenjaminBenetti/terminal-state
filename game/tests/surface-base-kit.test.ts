// Task studio-surface-military-base-20261128-204709-01 (auth-recovery continuation, lane KIT): the base's Meshy kit in REAL v3 districts
// (gen/surface/baseLayout.ts + rooms/base.ts with the measured boxes of gen/surface/kinds.ts). One `it` per district (each is ~55 MB of
// grids, never cached across tests):
//  - the crashed helicopter: exactly one, beside the helipad (inside the helipad lot, its box clear of the 20 m pad square: the pad stays
//    readable), never on a reserved lane;
//  - one or two wrecked utility trucks in the motor pool hardstand, clear of the loading point's box;
//  - the base-only guns and their ammo lie ON the weapon racks' measured shelves (y = rack + shelf top, inside the shelf's footprint);
//  - the model kinds' placements stand on their footprint cells (blocked), with the measured boxes.
// The positions are logged (the lane report). Lane GEN's district checks (truck / dolly routes, the fence, the walk union) are
// tests/surface-military-base.test.ts; the v1 / v2 pins tests/surface-district-version.test.ts.
import {describe, expect, it} from 'vitest';
import {CELL} from '../src/gen/grid';
import {PROP_DEFS, type PropPlacement} from '../src/gen/props';
import {generateSurfaceDistrict} from '../src/gen/surface/index';
import {SR_WEAPON_RACK} from '../src/gen/surface/kinds';
import {BASE_FIND_KEY} from '../src/gen/surface/rooms/base';
import type {SRect} from '../src/gen/surface/surfaceTypes';
import type {SurfaceHost} from '../src/gen/surface/surfaceRun';
import {installCanvasShim} from './helpers/canvas2d';

installCanvasShim(false);

const CASES: [SurfaceHost, number][] = [['subway', 3], ['office', 4], ['mall', 8]];
const boxOf = (p: PropPlacement): SRect => ({x0: p.x - p.hx, x1: p.x + p.hx, z0: p.z - p.hz, z1: p.z + p.hz});
const overlap = (a: SRect, b: SRect, pad = 0) => a.x0 < b.x1 + pad && b.x0 < a.x1 + pad && a.z0 < b.z1 + pad && b.z0 < a.z1 + pad;
const inside = (outer: SRect, r: SRect, pad = 0) => r.x0 >= outer.x0 - pad && r.x1 <= outer.x1 + pad && r.z0 >= outer.z0 - pad && r.z1 <= outer.z1 + pad;
const f1 = (v: number) => v.toFixed(1);

describe('the Military Base kit in real v3 districts (lane KIT)', () => {
  for (const [host, seed] of CASES) {
    it(`${host} seed ${seed}`, () => {
      const L = generateSurfaceDistrict(host, {levelSeed: seed, surfaceVersion: 2, districtVersion: 3});
      const base = L.surface!.base!, g = L.levels[0].grid, tag = `${host} ${seed} (${base.side})`;
      const zone = (id: string) => base.zones.find(z => z.id === id)!.rect;
      // the helicopter beside the pad
      const heli = L.props.filter(p => p.kind === 'srHeliWreck');
      expect(heli, tag).toHaveLength(1);
      const hp = base.helipad!, padSq: SRect = {x0: hp.x - hp.size / 2, x1: hp.x + hp.size / 2, z0: hp.z - hp.size / 2, z1: hp.z + hp.size / 2};
      const hb = boxOf(heli[0]);
      expect(overlap(hb, padSq), `${tag}: the helicopter off the pad`).toBe(false);
      expect(inside(zone('helipad'), hb, 1.0), `${tag}: the helicopter beside the pad, in the helipad lot`).toBe(true);
      expect(Math.max(hb.x1 - hb.x0, hb.z1 - hb.z0)).toBeCloseTo(PROP_DEFS.srHeliWreck.w, 6); // quarter-turn: its length along x or z
      // the utility trucks in the hardstand, off the loading point
      const trucks = L.props.filter(p => p.kind === 'srWreckHumvee');
      expect(trucks.length, tag).toBeGreaterThanOrEqual(1);
      expect(trucks.length, tag).toBeLessThanOrEqual(2);
      const lb: SRect = {x0: base.loading.x - 8, x1: base.loading.x + 8, z0: base.loading.z - 8, z1: base.loading.z + 8};
      for (const t of trucks) {
        expect(inside(zone('hardstand'), boxOf(t)), `${tag}: a utility truck in the hardstand`).toBe(true);
        expect(overlap(boxOf(t), lb), `${tag}: a utility truck clear of the loading point`).toBe(false);
      }
      // every placement of a model kind stands on its blocked footprint cells
      for (const p of [...heli, ...trucks]) {
        const [cx, cy] = [Math.floor(p.x / CELL), Math.floor(p.z / CELL)];
        expect(g.blocked[cy * g.w + cx], `${tag}: ${p.kind} blocks its cells`).toBe(1);
        expect(p.blocksSight, p.kind).toBe(true);
      }
      // the measured boxes still fit their slots: the four corner towers, the gate's post and booth, the windsock, the fence / racks / bunks
      const count = (k: string) => L.props.filter(p => p.kind === k).length;
      expect([count('srWatchtower'), count('srBoomGate'), count('srGuardBooth'), count('srWindsock')], tag).toEqual([4, 1, 1, 1]);
      for (const k of ['srHesco', 'srWeaponRack', 'srBunkBed']) expect(count(k), `${tag} ${k}`).toBeGreaterThan(0);
      // the finds lie on the racks' measured shelves
      const racks = L.props.filter(p => p.kind === 'srWeaponRack');
      expect(racks.length, `${tag}: armory racks`).toBeGreaterThan(0);
      let onShelf = 0;
      for (const i of base.finds) {
        const f = L.pickups[i];
        expect(f.reward).toBe(BASE_FIND_KEY);
        const hit = racks.find(r => (r.level ?? 0) === (f.level ?? 0) && SR_WEAPON_RACK.shelves.some(sh => {
          const dx = f.x - r.x, dz = f.z - r.z, lx = dx * Math.cos(r.rot) - dz * Math.sin(r.rot), lz = dx * Math.sin(r.rot) + dz * Math.cos(r.rot);
          return Math.abs(f.y - (r.y + sh.y)) < 0.002 && lx >= sh.x0 && lx <= sh.x1 && lz >= sh.z0 && lz <= sh.z1;
        }));
        if (hit) onShelf++;
      }
      expect(onShelf, `${tag}: finds on a rack shelf`).toBe(base.finds.length);
      console.log(`${tag}: heli ${f1(heli[0].x)},${f1(heli[0].z)} rot ${heli[0].rot.toFixed(2)} (pad ${f1(hp.x)},${f1(hp.z)}); ` +
        `trucks ${trucks.map(t => `${f1(t.x)},${f1(t.z)} rot ${t.rot.toFixed(2)}`).join(' / ')}; hesco ${count('srHesco')} bunks ${count('srBunkBed')} ` +
        `racks ${racks.length}, finds on shelves ${onShelf}/${base.finds.length} ` +
        `(y ${[...new Set(base.finds.map(i => (L.pickups[i].y - racks[0].y).toFixed(3)))].join(' / ')})`);
    }, 120_000);
  }
});
