// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): a wheeled ammo crate brought home from an OFFICE tower's district
// through the walked connector tube with the crate grabbed, on the real Game in Node — into the host station and the parked car, save ->
// Continue. The steps: tests/helpers/ammoCrateJourney.ts. (Several minutes on one worker.)
import {afterAll, describe, it, vi} from 'vitest';
import {crateJourney} from './helpers/ammoCrateJourney';

afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('the ammo crate journey: Office (connector tube)', () => {
  it('district -> grabbed through the tube -> the host station -> into the car -> save / Continue: one unit, its uid and rounds', async () => {
    try { await crateJourney('office'); } finally { vi.restoreAllMocks(); }
  }, 900_000);
});
