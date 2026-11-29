// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL's LAYOUT VERSION policy (save compatibility). Pure. The
// Market / Skyways rule:
//  - version 1 = the first Grand Terminal (gen/terminal/*);
//  - a station's section memory records the version it was first built with (lane `terminal.layout` = {v}); a memory with visits but
//    no record was entered under version 1 -> version 1, forever (its geometry, area ids and loot never reroll);
//  - a station never entered (or a new campaign) -> the current version, recorded when it is first built.
// A later layout change is a NEW version number gated behind ctx.layoutVersion; a recorded version regenerates byte for byte.

export const TERMINAL_LAYOUT_LANE = 'terminal.layout';
/** 1 = the first Grand Terminal (task studio-station-city-level-20261128-205735-01). */
export const TERMINAL_LAYOUT_VERSION = 1;

/** The layout version a terminal station regenerates with, from its section memory (undefined = never touched). */
export function terminalLayoutVersionFor(mem: {visits: number; lanes: Record<string, unknown>} | undefined): number {
  const rec = mem?.lanes[TERMINAL_LAYOUT_LANE] as {v?: unknown} | undefined;
  if (rec && typeof rec.v === 'number' && Number.isInteger(rec.v) && rec.v >= 1 && rec.v <= TERMINAL_LAYOUT_VERSION) return rec.v;
  return mem && mem.visits > 0 ? 1 : TERMINAL_LAYOUT_VERSION;
}
