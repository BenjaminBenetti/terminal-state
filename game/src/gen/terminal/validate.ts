// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL's validation (generation retry guard + tests). Pure.

import {Levels} from '../levels';
import {levelDistance} from '../levelGen';
import {playerTrainPlacement} from '../playerTrain';
import type {StationLayout} from '../stationTypes';

/** Validation issues of a terminal layout (empty = valid). */
export function terminalIssues(layout: StationLayout): string[] {
  const out: string[] = [];
  const T = layout.terminal;
  if (!T) return ['terminal: no layout.terminal record'];
  // the player's train docks at platform 1
  const train = playerTrainPlacement(layout);
  if (!train) out.push('train: the player train does not fit the platform');
  else if (train.platformArea !== layout.platform) out.push(`train: docks at area ${train.platformArea}, not platform 1 (${layout.platform})`);
  // every public area reachable from the start
  const g = layout.grid, [sx, sy] = g.cellOf(layout.playerSpawn.x, layout.playerSpawn.z);
  const dist = levelDistance(layout.levels, sx, sy, 0, layout.levelLinks);
  const seen = new Set<number>();
  for (const L of layout.levels) {
    const d = dist[L.id], lg = L.grid;
    for (let i = 0; i < d.length; i++) if (d[i] >= 0 && lg.area[i] >= 0) seen.add(lg.area[i]);
  }
  for (const a of layout.areas) {
    if (!a.publicSpace || a.ext) continue;
    if (!seen.has(a.id)) out.push(`reach: public area ${a.id} '${a.label}' (level ${a.level ?? 0}) unreachable from the start`);
  }
  // every drop railed
  const unrailed = new Levels(layout.levels, layout.levelLinks, layout.rails).unrailedDrops();
  if (unrailed.length) out.push(`rails: ${unrailed.length} unrailed drop edge(s)`);
  return out;
}
