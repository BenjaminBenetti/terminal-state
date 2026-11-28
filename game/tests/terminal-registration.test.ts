// Task studio-station-city-level-20261128-205735-01 (lane REG): THE GRAND TERMINAL's registration — LevelId 'terminal' everywhere a level
// is enumerated (registry order / tier / labels, the spawn profile with its platform / bridge / roof storey contexts, the loot / mask /
// pantry profiles, save archetypes, the campaign label, the paper map's station kind / glyph, the level-only asset rule, the 'none' track
// extensions, the Game's version lane / seed literals / HUD storey line). The generated-layout checks (the train docks on the
// layout's platform, a start arrival spawns inside it, labels from layout.terminal) are the last block — they read only the level
// contract (layout.platform / layout.terminal / playerSpawn), never the generator's current geometry.
import {describe, expect, it} from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {LEVELS, LEVEL_IDS, arrivalPose, clearLabel, isLevelId, levelDisplayName, levelTier, sectionLabel, storeyLabel, travelTargets} from '../src/levels/registry';
import {validateLevelRegistry} from '../src/levels/levelContract';
import {SAVE_ARCHETYPES} from '../src/save/validate';
import {MASK_LOOT, rollMaskLoot} from '../src/gen/maskLoot';
import {BASE_TABLES, PROFILES, TERMINAL_PROFILE, lootProfile, validateLootProfile} from '../src/items/lootTables';
import {LEVEL_PANTRY, levelPreloadPantryIds} from '../src/items/pantryVariety';
import {FIELD_RATION, ICED_TEA, PICKLES, PUDDING_CUPS, RATION_BRICK, RICE_CRACKERS} from '../src/items/pantryFood';
import {
  OPT_IN_FAMILIES, SPAWN_CONTEXT_IDS, SPAWN_PROFILES, SERVICE_CONTEXT, TERMINAL_SPAWN_PROFILE, spawnContextOf, spawnProfile, validateSpawnProfile,
} from '../src/ai/spawnTables';
import {archetypeLabel} from '../src/campaign/network';
import {adoptStationName} from '../src/campaign/stationName';
import {kindLabel, stationGlyph, type StationKind} from '../src/ui/paperMap';
import {slotSummary} from '../src/ui/mainMenu';
import {assetAllowedIn, levelOfAsset} from '../src/assets/levelAssets';
import {TRACK_EXT_TERMINAL, trackExtConfig} from '../src/gen/trackExt/config';
import {playerTrainPlacement, worldToTrain} from '../src/gen/playerTrain';
import {PLAYER_TRAIN_SPEC} from '../src/world/playerTrainSpec';
import {TERMINAL_GENERIC_NAME, generateTerminalLevel, terminalNameOf, terminalSpawnContext} from '../src/gen/terminal/index';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const share = (pool: readonly (readonly [string, number])[] | undefined, f: string) => pool?.find(([k]) => k === f)?.[1] ?? 0;
/** Real-world station / operator names the fictional Sorakado terminal must never print. */
const REAL = /shinjuku|shibuya|tokyo|kyoto|osaka|umeda|nagoya|hakata|sapporo|yokohama|ikebukuro|\bJR\b|shinkansen|keio|odakyu|hankyu|kintetsu/i;

describe('the Grand Terminal registration', () => {
  it('is a registered LevelId after the Bunker (Skyways second-to-last, the Reactor last), tier 2, one continuous section, no track extensions', () => {
    expect(isLevelId('terminal')).toBe(true);
    expect(LEVEL_IDS).toEqual(['subway', 'office', 'mall', 'market', 'bunker', 'terminal', 'skyways', 'reactor']);
    expect(LEVEL_IDS.indexOf('terminal')).toBe(LEVEL_IDS.indexOf('bunker') + 1);
    expect(LEVEL_IDS.indexOf('skyways')).toBe(LEVEL_IDS.length - 2);
    expect(LEVEL_IDS[LEVEL_IDS.length - 1]).toBe('reactor');
    expect(LEVELS.terminal).toMatchObject({id: 'terminal', name: TERMINAL_GENERIC_NAME, entry: 'main', trackExtensions: 'none'});
    expect(TERMINAL_GENERIC_NAME).toBe('Grand Terminal');
    expect(LEVELS.terminal.sections(1)).toEqual(['main']);
    expect(levelTier('terminal')).toBe(2);
    expect(validateLevelRegistry()).toEqual([]);
    expect(travelTargets('subway')).toContain('terminal');
    expect(travelTargets('terminal')).not.toContain('terminal');
    expect(SAVE_ARCHETYPES).toContain('terminal');
    expect([...SAVE_ARCHETYPES]).toEqual([...LEVEL_IDS]);
    expect(() => LEVELS.terminal.generate('upstairs', {levelSeed: 1})).toThrow(/no section/);
    // the zero-annex record answering the per-level questions (the registry itself declares 'none')
    expect(trackExtConfig('terminal')).toBe(TRACK_EXT_TERMINAL);
    expect(TRACK_EXT_TERMINAL.annex.max).toBe(0);
    // an original, fictional terminal: no real station / operator names in its player-facing text
    expect(LEVELS.terminal.blurb).toMatch(/terminal/i);
    for (const t of [LEVELS.terminal.name, LEVELS.terminal.blurb, terminalNameOf(1), archetypeLabel('terminal'), kindLabel('terminal')]) expect(t).not.toMatch(REAL);
  });

  it('spawn profile: platform / bridge / roof storey contexts on the level pool, the Siren opt-in on the bridge storeys only, never a Strainer', () => {
    const p = spawnProfile('terminal');
    expect(p).toBe(TERMINAL_SPAWN_PROFILE);
    expect(SPAWN_PROFILES.terminal.id).toBe('terminal');
    expect(validateSpawnProfile(p)).toEqual([]);
    expect(Object.keys(p.contexts).sort()).toEqual(['floor', 'roof', 'service', 'station']);
    for (const c of Object.keys(p.contexts)) expect(SPAWN_CONTEXT_IDS).toContain(c);
    expect(p.contexts.service).toBe(SERVICE_CONTEXT); // (the shared annex contract; 'none' track extensions: it never runs)
    expect(p.contexts.station!.count).toEqual([4, 6]);
    expect(p.contexts.floor!.count).toEqual([6, 8]);
    expect(p.contexts.roof!.count).toEqual([2, 3]);
    // the generator's storey -> context rule only names declared contexts (platform storey, bridge storeys 1-3, roofs 4-5)
    expect([0, 1, 2, 3, 4, 5].map(terminalSpawnContext)).toEqual(['station', 'floor', 'floor', 'floor', 'roof', 'roof']);
    for (let L = 0; L < 6; L++) expect(p.contexts[terminalSpawnContext(L)], `level ${L}`).toBeDefined();
    // every storey run reads the LEVEL pool (ai/familySpacing.ts re-derives families from it, so the Siren's spacing / cap see her)
    for (const c of ['station', 'floor', 'roof'] as const) expect(p.contexts[c]!.families, c).toBeUndefined();
    expect(share(p.families, 'strainer')).toBe(0);
    expect(OPT_IN_FAMILIES).toContain('siren');
    expect(share(p.families, 'siren')).toBeGreaterThan(0);
    expect(p.eligibility?.siren?.contexts).toEqual(['floor']);
    expect(p.eligibility?.siren?.kinds).toEqual(['room']);
    expect(p.eligibility?.siren?.excludeRooms).toEqual(expect.arrayContaining(['washroom', 'stair-core']));
    expect(p.eligibility?.siren?.maxPerLevel).toBe(3);
    expect(p.spacing?.siren?.spacingM).toBe(24);
    expect(p.horde).toBeUndefined();
    // the ambient budget holds every storey run's maximum (1 platform + 3 bridge + 2 roof storeys)
    expect(p.budgets!.ambient.total).toBe(6 + 3 * 8 + 2 * 3);
    expect(p.budgets!.ambient.perStorey).toBeGreaterThanOrEqual(Math.max(6, 8, 3));
  });

  it('loot: the shared base tables, no overrides; the clean-air mask roll (the Subway\'s); a rail-terminal food-hall pantry', () => {
    expect(PROFILES.terminal).toBe(TERMINAL_PROFILE);
    expect(lootProfile('terminal')).toBe(TERMINAL_PROFILE);
    expect(TERMINAL_PROFILE).toMatchObject({id: 'terminal', label: 'Grand Terminal'});
    expect(TERMINAL_PROFILE.tables).toBe(BASE_TABLES);
    expect(TERMINAL_PROFILE.overrides).toEqual({});
    expect(validateLootProfile(TERMINAL_PROFILE)).toEqual([]);
    expect(MASK_LOOT.levels.terminal).toEqual({masks: [0, 1], filters: [0, 2]});
    expect(MASK_LOOT.levels.terminal).toEqual(MASK_LOOT.levels.subway);
    let withMask = 0;
    for (let s = 0; s < 200; s++) {
      const r = rollMaskLoot(s * 7919, 'terminal', ['main']).main;
      expect(rollMaskLoot(s * 7919, 'terminal', ['main']).main).toEqual(r);
      const masks = r.filter(x => x.itemId === 'gas_mask').length, filters = r.filter(x => x.itemId === 'gas_filter').length;
      expect(masks).toBeLessThanOrEqual(1);
      expect(filters).toBeLessThanOrEqual(2);
      if (masks) withMask++;
    }
    expect(withMask).toBeGreaterThan(60); // about half the terminals hold a mask
    expect(withMask).toBeLessThan(140);
    expect(LEVEL_PANTRY.terminal).toEqual(expect.arrayContaining([RICE_CRACKERS, ICED_TEA, PICKLES, PUDDING_CUPS]));
    expect(LEVEL_PANTRY.terminal).not.toContain(FIELD_RATION);
    expect(LEVEL_PANTRY.terminal).not.toContain(RATION_BRICK);
    expect(levelPreloadPantryIds('terminal')).toEqual(LEVEL_PANTRY.terminal);
  });

  it('labels: generic / seeded names, section / clear labels, the map / HUD / menu wording, its own map glyph', () => {
    expect(levelDisplayName('terminal')).toBe(TERMINAL_GENERIC_NAME);
    expect(levelDisplayName('terminal', 31337)).toBe(terminalNameOf(31337));
    expect(sectionLabel({level: 'terminal', section: 'main'})).toBe('Station and terminal');
    expect(clearLabel({level: 'terminal', section: 'main'})).toBe('Terminal clear');
    expect(archetypeLabel('terminal')).toBe('Grand terminal');
    expect(kindLabel('terminal')).toBe('Grand terminal');
    const g = stationGlyph('terminal', {x: 10, y: 10}, 5, false);
    expect(g).toMatch(/<path/);
    expect(stationGlyph('terminal', {x: 10, y: 10}, 5, true)).not.toBe(g); // visited / not yet differ
    const others: StationKind[] = ['subway', 'office', 'mall', 'skyways', 'market', 'bunker', 'reactor', 'maintenance'];
    for (const k of others) expect(g, k).not.toBe(stationGlyph(k, {x: 10, y: 10}, 5, false));
    const slot = slotSummary({slot: 0, empty: false, valid: true, meta: {archetype: 'terminal', station: 'Calder Central', playtime: 60, savedAt: '2026-11-28T00:00:00Z', networkSeed: 1, stationsVisited: 3, won: false} as never});
    expect(slot.lines[0]).toBe('Calder Central (Grand Terminal)'); // ui/mainMenu.ts DEFAULT_LEVEL_NAMES
  });

  it('assets: the terminal\'s own future terminal-*.glb models belong to it alone', () => {
    const own = 'assets/models/terminal-clock-face.glb';
    expect(levelOfAsset(own)).toBe('terminal');
    expect(assetAllowedIn('terminal', own)).toBe(true);
    for (const l of LEVEL_IDS.filter(l => l !== 'terminal')) expect(assetAllowedIn(l, own), l).toBe(false);
    expect(levelOfAsset('assets/models/terminalia.glb')).toBeNull(); // (the rule needs the 'terminal-' family prefix)
    expect(assetAllowedIn('terminal', 'assets/models/market-human-cast.glb')).toBe(false); // nothing of another level's own
    expect(assetAllowedIn('terminal', 'assets/models/bunker-tape-cabinet.glb')).toBe(false);
  });

  it('the Game: its layout version lane (terminal.layout), the seed literals, the HUD storey line, the dev seed parameter, the win title', () => {
    const src = fs.readFileSync(path.join(ROOT, 'game/src/game.ts'), 'utf8');
    expect(src).toMatch(/key\.level === 'terminal' \? TERMINAL_LAYOUT_LANE/);
    expect(src).toMatch(/key\.level === 'terminal' \? terminalLayoutVersionFor\(run\.peekMemory\(key\)\)/);
    expect(src).toMatch(/terminal: freshSeed\(\)/);
    expect(src).toMatch(/terminal: o\.seeds\?\.terminal \?\? freshSeed\(\)/);
    expect(src).toMatch(/this\.layout\.terminal \|\| this\.layout\.skyways \|\| this\.layout\.bunker\) && area >= 0 \? storeyLabel/);
    expect(src).toMatch(/this\.layout\.skyways \|\| this\.layout\.bunker \|\| this\.layout\.terminal \? storey/);
    const main = fs.readFileSync(path.join(ROOT, 'game/src/main.ts'), 'utf8');
    expect(main).toMatch(/\['terminal', 'terminalSeed'\]/);
    expect(main).toMatch(/cur\.level === 'terminal' \? `\$\{nameOf\('terminal'\)\} clear`/);
  });
});

describe('the Grand Terminal registration on a generated layout', () => {
  const seed = 4242;
  const L = LEVELS.terminal.generate('main', {levelSeed: seed});

  it('the registry\'s generate is the generator (no gear: identical); the record, the display name, the storey labels', () => {
    expect(L.terminal).toBeTruthy();
    expect(JSON.stringify(generateTerminalLevel({levelSeed: seed}).areas)).toBe(JSON.stringify(L.areas));
    expect(L.name).toBe(terminalNameOf(seed));
    expect(L.terminal!.name).toBe(L.name);
    expect(levelDisplayName('terminal', seed)).toBe(L.name);
    expect(L.terminal!.storeys.length).toBe(L.levels.length);
    for (const s of L.terminal!.storeys) expect(storeyLabel(L, s.level)).toBe(s.label);
    expect(storeyLabel(L, 0)).not.toBe('');
  });

  it('the player train docks on layout.platform; a start arrival spawns inside the car; any other arrival uses playerSpawn', () => {
    const train = playerTrainPlacement(L);
    expect(train).not.toBeNull();
    expect(train!.platformArea).toBe(L.platform);
    expect(L.terminal!.platform).toBe(L.platform);
    const pose = arrivalPose(L, {kind: 'start'}, train);
    expect(pose.source).toBe('train');
    const local = worldToTrain(train!, pose.x, pose.y!, pose.z);
    const spec = PLAYER_TRAIN_SPEC;
    expect(local.x).toBeGreaterThan(spec.interior.x0);
    expect(local.x).toBeLessThan(Math.min(spec.interior.x1, spec.cab.x0));
    expect(Math.abs(local.z)).toBeLessThan(spec.interior.halfWidth);
    expect(pose.y).toBeCloseTo(train!.floorY, 6);
    // no layout.terminal.start: a non-train arrival is the generator's playerSpawn (on the platform the car docks at)
    const back = arrivalPose(L, {kind: 'return'});
    expect(back.source).toBe('playerSpawn');
    expect([back.x, back.z, back.yaw]).toEqual([L.playerSpawn.x, L.playerSpawn.z, L.playerSpawn.yaw]);
    expect(L.grid.areaAt(back.x, back.z)).toBe(L.platform);
  });

  it('every placed enemy carries a context its profile declares; a campaign name renames the layout and its record', () => {
    const p = spawnProfile('terminal');
    for (let i = 0; i < L.zombies.length; i++) {
      const c = spawnContextOf(L, p, i);
      expect(c, `spawn ${i}`).toBeDefined();
      expect(p.contexts[c!], `spawn ${i}: ${c}`).toBeDefined();
    }
    const R = generateTerminalLevel({levelSeed: seed});
    const old = R.name;
    const signs = R.signs.filter(s => s.text === old).length;
    expect(adoptStationName(R, 'Calder Central')).toBe(signs);
    expect([R.name, R.terminal!.name]).toEqual(['Calder Central', 'Calder Central']);
    expect(R.signs.some(s => s.text === old)).toBe(false);
  });
});
