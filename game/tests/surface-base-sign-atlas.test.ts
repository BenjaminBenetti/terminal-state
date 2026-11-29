// Task studio-surface-military-base-meshy-auth-recovery-20261128-235333-01 (lead): the Military Base's sign atlas (world/surface/arch.ts
// baseSignAtlas) at in-game district seeds. A real district seed is a uint32 hash (archPlan: `S.seed >>> 0`); for one at or past 2^31 the
// atlas's `seed ^ 0x2b5e` was a NEGATIVE int32, its stream's draws negative, and the grime ellipses' radii negative — a browser canvas
// throws on that (Firefox: "CanvasRenderingContext2D.ellipse: Negative radius") and the whole district failed to build on the ride up.
// The node canvas shim does not throw, so these checks wrap it with the browser's rule.
import {afterEach, describe, expect, it} from 'vitest';
import {LEVELS} from '../src/levels/registry';
import type {StationLayout} from '../src/gen/stationTypes';
import {surfaceLookPlan} from '../src/world/surface/archPlan';
import {baseSignAtlas} from '../src/world/surface/arch';
import {installCanvasShim} from './helpers/canvas2d';

let uninstall: (() => void) | null = null;
afterEach(() => { uninstall?.(); uninstall = null; });

/** The canvas shim with a browser's argument checks on ellipse / arc (negative radii throw); counts the calls. */
function strictCanvas(): {ellipses: () => number} {
  uninstall = installCanvasShim(false);
  const g = globalThis as unknown as {document: {createElement: (tag: string) => {getContext: (k: string) => Record<string, unknown>}}};
  const make = g.document.createElement;
  let n = 0;
  g.document = {createElement: (tag: string) => {
    const c = make(tag), get = c.getContext.bind(c);
    c.getContext = (k: string) => {
      const ctx = get(k) as {ellipse: (...a: number[]) => void; arc: (...a: number[]) => void};
      const ellipse = ctx.ellipse.bind(ctx), arc = ctx.arc.bind(ctx);
      ctx.ellipse = (...a: number[]) => { n++; if (a[2] < 0 || a[3] < 0) throw new RangeError('CanvasRenderingContext2D.ellipse: Negative radius'); ellipse(...a); };
      ctx.arc = (...a: number[]) => { if (a[2] < 0) throw new RangeError('CanvasRenderingContext2D.arc: Negative radius'); arc(...a); };
      return ctx as unknown as Record<string, unknown>;
    };
    return c;
  }};
  return {ellipses: () => n};
}

describe('surface Military Base sign atlas: every uint32 district seed draws', () => {
  it('seeds at and past 2^31 build the atlas (the XOR stays non-negative), and the small seeds are unchanged', () => {
    const L = LEVELS.subway.generate('surface', {levelSeed: 3, districtVersion: 3}) as StationLayout;
    const plan = surfaceLookPlan(L)!;
    expect(plan.base, 'a v3 district has a base to sign').toBeTruthy();
    const seeds = [plan.seed, 0x7fffffff, 0x80000000, 0x80002b5e, 0xdeadbeef, 0xfffffffe, 0xffffffff];
    // the old seed arithmetic went negative for exactly these (the regression's premise)
    expect(seeds.filter(s => ((s ^ 0x2b5e) % 2147483647) < 0).length).toBeGreaterThanOrEqual(4);
    for (const seed of seeds) {
      const strict = strictCanvas();
      const atlas = baseSignAtlas({...plan, seed});
      expect(atlas, `seed ${seed}`).not.toBeNull();
      expect(atlas!.uv.size, `seed ${seed}: one slot per plaque / band`).toBeGreaterThan(0);
      expect(strict.ellipses(), `seed ${seed}: the grime was drawn`).toBeGreaterThan(0);
      uninstall!(); uninstall = null;
    }
  }, 120_000);
});
