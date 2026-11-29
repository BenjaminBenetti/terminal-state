# The Grand Terminal (`terminal`)

<!-- Task studio-station-city-level-20261128-205735-01. Lane REG wrote this overview (identity, registration, campaign weights,
compatibility, spawn contexts, loot). The level's architecture and mechanics sections belong to the generator's lane. -->

A vast glass-roofed rail terminal, a fictional "terminal city" of the invented **Sorakado** chain. No real station, operator or brand
is used. The player's train stops at a platform under the shed. Bridge plazas cross above the tracks, gate buildings rise beside
them, and the roof carries a garden and a farm. The chain's brand stands on the big signage (`gen/terminal/names.ts`
`TERMINAL_BRAND`). The station's own name is the campaign node's: `campaign/stationName.ts` `adoptStationName` replaces
`layout.name`, `layout.terminal.name` and every sign that carries the old name. Outside a campaign (QA / dev runs) the name is
`terminalNameOf(seed)`, which is "Sorakado Terminal".

- Generator: `game/src/gen/terminal/` (`index.ts` `generateTerminalLevel`). Contract: `gen/terminal/terminalTypes.ts`
  (`layout.terminal`). The first slice builds the platform storey; the spawn contexts below already cover the planned storeys 0-5.
- Layout version lane: `gen/terminal/layoutVersion.ts` (`TERMINAL_LAYOUT_LANE = 'terminal.layout'`, version 1).

## Registration

- `LevelId` `'terminal'` (`game/src/levels/types.ts`). `LEVEL_IDS` = `subway, office, mall, market, bunker, terminal, skyways,
  reactor`: after the Bunker, Skyways still second-to-last and the Reactor last. `SAVE_ARCHETYPES` (`game/src/save/validate.ts`)
  follows the same order.
- `LEVELS.terminal` (`game/src/levels/registry.ts`):
  - tier 2, name `TERMINAL_GENERIC_NAME` ("Grand Terminal");
  - one continuous section `'main'` (entry `'main'`; any other section throws);
  - `trackExtensions: 'none'` (no service annexes; `gen/trackExt/config.ts` `TRACK_EXT_TERMINAL` has `annex.max = 0`);
  - `generate` = `withGear(generateTerminalLevel(ctx), ctx, 'terminal')`, the level-wide gear roll like every level.
- Labels:
  - display name `terminalNameOf(seed)`;
  - section "Station and terminal", clear line "Terminal clear";
  - storey labels from `layout.terminal.storeys` (`terminalStoreyLabel`). The HUD shows them like the Office / Mall / Skyways /
    Bunker storeys.
- Arrival: no `layout.terminal.start`. A train arrival uses the parked train. Any other arrival (a return, a load) uses
  `layout.playerSpawn`, on the platform the train serves.
- Campaign label `archetypeLabel('terminal')` = "Grand terminal". Station names may take the suffixes Terminal / Central / Grand /
  Gate / Concourse (`campaign/network.ts` `SUFFIX.terminal`; 70 % of terminal nodes use one).
- Paper map: station kind `'terminal'`, its own glyph (an arched shed with a gable window and mullion) and a "Terminal" legend entry
  (`game/src/ui/paperMap.ts`). Main-menu default name: "Grand Terminal" (`ui/mainMenu.ts` `DEFAULT_LEVEL_NAMES`).
- Assets: models named `assets/models/terminal-*.glb` belong to the terminal (`assets/levelAssets.ts` `LEVEL_ONLY_RULES`). No other
  level may load them. Since task studio-station-city-meshy-auth-recovery-20261128-235333-01 they are its 14 hero-prop models:
  - Route: Codex initial conditioning image → Meshy T2.5. Meshy's own maps are kept, and `game/public/assets/CREDITS.md` has their
    section.
  - Registry, cook and runtime: `assets/terminalProps.generated.ts`, `tools/asset-pipeline/props/build-terminal-props.mjs` and
    `world/terminal/terminalModels.ts`.
  - The level fetches only the ones it placed (`terminalPropModelKeysFor` in `game.ts` `sectionModelKeys`).
  - Coverage, colliders and anchors are in `docs/prop-affordances.md` (Grand Terminal hero props).
- Game: the seed literals (`terminal: freshSeed()`, the restore path), the version lane and its `sectionGenInputs` layout version
  (`game/src/game.ts`), the dev seed parameter `terminalSeed` and the win title "<name> clear" (`game/src/main.ts`).

## Campaign weights (user rule: exactly 10 percentage points from the Subway)

The terminal takes **10 %** of the ordinary stations, all of it from the Subway's share. Every other archetype keeps its weight.

| | subway | office | mall | skyways | market | bunker | terminal |
|---|---|---|---|---|---|---|---|
| `ORDINARY_WEIGHTS` (today) | 0.50 | 0.10 | 0.10 | 0.10 | 0.05 | 0.05 | 0.10 |
| `PRE_TERMINAL_WEIGHTS` (the Bunker's draw) | 0.60 | 0.10 | 0.10 | 0.10 | 0.05 | 0.05 | — |
| census of the 39 ordinary nodes, today | 19 | 4 | 4 | 4 | 2 | 2 | 4 |
| census before the terminal | 23 | 4 | 4 | 4 | 2 | 2 | — |

The census uses the largest remainder: 19.5 / 3.9 / 3.9 / 3.9 / 1.95 / 1.95 / 3.9. The floors are 19 / 3 / 3 / 3 / 1 / 1 / 3 = 33.
The six remaining seats go to the six 0.9 / 0.95 remainders, so the Subway's 0.5 gets none. The 40th node is the one Reactor. The start
is always a Subway node, and the Maintenance Route is still a relocated Subway terminus.

`terminal` is appended **last** in `ORDINARY_WEIGHTS`, so the earlier archetypes' placement draws are unchanged. When a seed's board
draws in the same number of attempts under both weight sets, the ids, the start, the Reactor and every Office / Mall / Skyways /
Market / Bunker node are where they were. Four Subway nodes became terminals. The one other change can be the Maintenance Route: a
terminal is no Route candidate, so if a terminus that held the Route becomes a terminal, the bypass relocates another Subway terminus.

Sweep, 300 + 300 network seeds, today's weights against `PRE_TERMINAL_WEIGHTS` (main's), measured with `generateNetworkInfo`:

| seed set | fallbacks new / old | attempts summed new / old | max attempt new / old | same attempt count | invalid / no Route |
|---|---|---|---|---|---|
| A: `(imul(i + 1, 2654435761) ^ 0x5bd1e995) >>> 0` | 0 / 0 | 197 / 176 | 5 / 5 | 289 of 300 | 0 / 0 |
| B: `imul(i + 7, 0x9e3779b1) >>> 0` | 0 / 0 | 218 / 183 | 8 / 6 | 283 of 300 | 0 / 0 |

There is no weight conflict. No seed fell back, and every network validated and placed its Route. The extra attempts are the strict
Route placement, which has four fewer Subway termini to choose from. `tests/terminal-campaign.test.ts` keeps a 300-seed guard on it
(no fallback, mean attempt < 1.5 and within 0.5 of the old weights' mean).

## Compatibility

- **Saved networks are never regenerated or retrofitted.** A save keeps its own network copy. `validateNetwork` accepts these
  censuses: today's, `PRE_TERMINAL_WEIGHTS` (23 / 4 / 4 / 4 / 2 / 2), `PRE_BUNKER_WEIGHTS`, `PRE_MARKET_WEIGHTS` and
  `PRE_SKYWAYS_WEIGHTS`. Every old campaign loads unchanged, and `upgradeCampaign` reports it as present without changing it.
- **Saves written before the terminal** have no `seeds.terminal`. The validator back-fills it from the Subway seed after the checksum
  check: `hashString('terminal-state:terminal-seed', seeds.subway >>> 0)`. The default is deterministic, a present seed is kept, and
  nothing else in the run changes.
- **Layout versions.** The first build of a terminal station records `{v}` in its section memory (lane `terminal.layout`). A memory
  entered without a record is version 1. A station never entered builds the current version (1). A later layout change must be a new
  version number gated behind `ctx.layoutVersion`.

## Enemies (`TERMINAL_SPAWN_PROFILE`, `game/src/ai/spawnTables.ts`)

There is no terminal-specific family. Each storey run is tagged with its context by `placeOfficeEnemies`, on its own fork
`terminal-enemies-<storey>`. `terminalSpawnContext(level)` maps the storeys:

| context | storeys | count per storey | notes |
|---|---|---|---|
| `station` | 0: platforms, concourses, food alley | U{4..6} | the train arrival keeps its keep-off; a Siren drawn here is ineligible and stays a zombie |
| `floor` | 1-3: bridge / retail storeys | U{6..8} | the Siren's only context |
| `roof` | 4-5: roof garden / farm, open sky | U{2..3} | |
| `service` | — | — | declared (`SERVICE_CONTEXT`), never run: `trackExtensions: 'none'` |

- Every storey reads the LEVEL pool `TERMINAL_ENEMY_POOL` = `familyPool({siren: TERMINAL_SIREN_WEIGHT})`. That is Blightbelly 0.05,
  rat/dog 0.05 and the Siren 0.16 (the Bunker's draw weight). Placement is `MALL_PLACEMENT`, and the counts are maxima
  (`accept {min: null, max: 'count'}`).
- **The Siren is opt-in** (`TERMINAL_SIREN_ELIGIBILITY`):
  - `floor` rooms only, never a washroom, stair core, office stair / lift or closet;
  - at least 8 cells on a side and 100 cells of area, 1 clear cell, doorways kept 3 m;
  - at most 3 per level, at least 24 m apart (`TERMINAL_SIREN_SPACING`);
  - an ineligible draw becomes a zombie.
- No horde pool. Ambient budget 6 + 3 × 8 + 2 × 3 = 36 per level, at most 8 per storey.
- The seeded roster (`ai/enemyRoster.ts`) applies with the default rates; the terminal is not zombie-free.
- Census: the first slice places only storey 0. Census the counts and the Siren draw weight when the upper storeys land.

## Loot

- `PROFILES.terminal` = `TERMINAL_PROFILE`: the shared `BASE_TABLES`, no overrides (like Skyways and the Bunker). There is no merchant
  stock and no currency loot. Holders stock by room purpose through the base tables, including the finite food / drink plan, the
  station fuel plan and the additive salvage lot.
- Loose floor program: the Mall's `placeMallSupplies` per storey (storey 0 `pit`, the rest `ring`). Weapon finds: the station rule
  (`placeWeaponFinds`). The loot reference's adapter is `LEVEL_ADAPTER.terminal` (floor `'mall'`, weapons `'station'`, no rewards).
- Gas masks / filters: the Subway's roll (`MASK_LOOT.levels.terminal`: 0-1 masks, 0-2 filters). The terminal has no gas of its own.
- Pantry (`items/pantryVariety.ts` `LEVEL_PANTRY.terminal`): travel and food-alley stock. That is rice crackers, pickles, pudding
  cups, fruit purée, butter cookies, jerky, trail mix, corned beef, sardines, smoked sausage, wax cheese, iced tea, iced coffee, ginger soda, juice
  boxes, UHT milk and sports drinks. Rice crackers are weighted ×1.8, as on Skyways and the Market.

## Tests

- `game/tests/terminal-registration.test.ts`: the registry order and labels, the spawn / loot / mask / pantry profiles, the glyph and
  legend, the asset rule, the Game's version lane and seed literals, and a generated layout (name, storey labels, the train placement
  and arrival poses, a rename through `adoptStationName`).
- `game/tests/terminal-campaign.test.ts`: the weights and census, new networks, the 300-seed Route sweep, the appended-last
  invariance, old censuses and saves, the `seeds.terminal` back-fill, the version lane, and a real `Game.generateSection` record.
- `game/tests/terminal-models.test.ts`: the hero-prop models. It covers:
  - each model inside its collider, with its recorded file;
  - which kinds and variants are covered, and the level fetching exactly those files;
  - the drawn models and their code overlays;
  - the water clock and bell frame on their measured anchors;
  - the code stand-in when a file is missing.
