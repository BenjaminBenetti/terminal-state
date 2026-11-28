// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL's names. The level is a fictional "terminal city" of the
// SORAKADO chain (an invented name: no real station, operator or brand) — the brand stands on the big signage; the station's own name
// is the campaign node's (campaign/stationName.ts adoptStationName replaces `layout.name` and every sign that carries it).

/** The static label of the level for menus without a seed (levels/registry.ts LEVELS.terminal.name). */
export const TERMINAL_GENERIC_NAME = 'Grand Terminal';
/** The terminal chain's brand (canopy banners, wayfinding headers, the Clock Plaza). */
export const TERMINAL_BRAND = 'Sorakado';

/** Seeded display name of a terminal outside a campaign (QA / dev runs): the chain's flagship name. */
export function terminalNameOf(levelSeed: number): string {
  void levelSeed;
  return `${TERMINAL_BRAND} Terminal`;
}
