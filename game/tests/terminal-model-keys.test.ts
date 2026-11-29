// Task studio-station-city-level-meshy-continuation-20261128-232504-01: the Grand Terminal's lazy model working set. The first real
// browser load of the integrated level (Firefox 158 / WebGL2 fallback, terminalSeed=1) warned "Level terminal asked for another level's
// models (skipped)" for the mall café / bench / tote / carton pieces and four Skyways destination pieces its dresser places, so those
// placements drew no model. The level-only rules (assets/levelAssets.ts) now lend exactly those files to the terminal: every key a
// generated terminal layout asks for is fetched, and nothing else of another level's own art is.
import {describe, expect, it} from 'vitest';
import {LEVELS} from '../src/levels/registry';
import {selectLevelKeys, assetAllowedIn} from '../src/assets/levelAssets';
import {p7ModelKeysFor, P7_FILES} from '../src/gen/props07';
import {officeModelKeysFor} from '../src/gen/office/index';
import {enemyModelKeysFor, ENEMY_MODEL_FILES} from '../src/ai/enemyModels';
import {OFFICE_MODEL_FILES} from '../src/assets/officeAssets';
import {COMPANY_MODEL_FILES, COMPANY_PART_MODEL_FILES} from '../src/assets/companyAssets';
import {MALL_MODEL_FILES} from '../src/assets/mallAssets';
import {REACTOR_MODEL_FILES} from '../src/world/reactor/archAssets';
import {SKYWAYS_DEST_MODEL_FILES, skywaysDestModelKeysFor} from '../src/gen/skyways/destinations/skywaysDestModels';
import {skywaysGardenModelKeysFor} from '../src/world/skywaysGardens';
import {terminalModelKeysFor} from '../src/world/terminalExterior';
import {TERMINAL_PROP_MODEL_FILES, terminalPropModelKeysFor} from '../src/world/terminal/terminalModels'; // (task studio-station-city-meshy-auth-recovery-20261128-235333-01: the hero-prop models)
import type {StationLayout} from '../src/gen/stationTypes';

// the catalogue families a terminal layout can reach (a subset of game.ts's PropModelLibrary literal)
const CATALOGUE = {...P7_FILES, ...OFFICE_MODEL_FILES, ...COMPANY_MODEL_FILES, ...COMPANY_PART_MODEL_FILES, ...ENEMY_MODEL_FILES, ...MALL_MODEL_FILES,
  ...REACTOR_MODEL_FILES, ...SKYWAYS_DEST_MODEL_FILES, ...TERMINAL_PROP_MODEL_FILES} as Record<string, {url: string; bytes: number}>;

const keysOf = (L: StationLayout) => [...new Set([...p7ModelKeysFor(L), ...officeModelKeysFor(L as never), ...enemyModelKeysFor(L),
  ...skywaysDestModelKeysFor(L), ...skywaysGardenModelKeysFor(L), ...terminalModelKeysFor(L), ...terminalPropModelKeysFor(L)])];

describe('Grand Terminal lazy model keys', () => {
  it('a generated terminal asks for no model its level may not load (two seeds)', () => {
    for (const s of [1, 20261128]) {
      const L = LEVELS.terminal.generate(LEVELS.terminal.entry, {levelSeed: s, startWeapon: 'rifle'});
      const keys = keysOf(L);
      expect(keys.length, `seed ${s}`).toBeGreaterThan(5);
      const sel = selectLevelKeys('terminal', keys, CATALOGUE);
      expect(sel.foreign, `seed ${s}`).toEqual([]);
      // its own hero-prop models are among them (the pewter clock, the water clock, the bell frame at least)
      for (const k of ['terminal-clock-pewter', 'terminal-water-clock', 'terminal-bell-frame']) expect(keys, `seed ${s}`).toContain(k);
    }
  });

  it('lends the terminal exactly the borrowed pieces, not their families', () => {
    for (const f of ['mall-cafe-bistro-table', 'mall-cafe-chair', 'mall-mall-bench', 'mall-storage-tote', 'mall-cardboard-box-flaps',
      'skyways-d-gd-bench', 'skyways-d-gd-palm', 'skyways-d-gd-barrow', 'skyways-d-lm-tree', 'reactor-city-highrise-ruin']) {
      expect(assetAllowedIn('terminal', `assets/models/${f}.glb`), f).toBe(true);
    }
    for (const f of ['mall-food-court-table-set', 'mall-gun-wall-rack', 'skyways-d-lm-clock', 'skyways-prize-car', 'reactor-generator', 'market-human-cast']) {
      expect(assetAllowedIn('terminal', `assets/models/${f}.glb`), f).toBe(false);
    }
    // the levels that borrowed these before keep their allowance (the split café rule)
    expect(assetAllowedIn('market', 'assets/models/mall-food-court-table-set.glb')).toBe(true);
    expect(assetAllowedIn('skyways', 'assets/models/mall-cafe-chair.glb')).toBe(true);
    expect(assetAllowedIn('surface', 'assets/models/skyways-d-gd-palm.glb')).toBe(true);
  });
});
