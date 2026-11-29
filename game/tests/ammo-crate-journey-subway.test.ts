// Task studio-surface-military-base-20261128-204709-01 (lane CRATE): a wheeled ammo crate brought home from a SUBWAY station's district
// by the cargo lift, on the real Game in Node — seeded once, rounds taken through the store view, a refused crossing keeps it, the ride
// down with it grabbed, wheeled into the parked car, save -> Continue, up again (never re-seeded), Retry. The steps:
// tests/helpers/ammoCrateJourney.ts. (Several minutes on one worker.)
import {afterAll, describe, it, vi} from 'vitest';
import {crateJourney} from './helpers/ammoCrateJourney';

afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('the ammo crate journey: Subway (cargo lift)', () => {
  it('district -> grabbed down the lift -> into the car -> save / Continue -> up again -> Retry: one unit, its uid and rounds, never refilled', async () => {
    try { await crateJourney('subway'); } finally { vi.restoreAllMocks(); }
  }, 900_000);
});
