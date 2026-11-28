// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL's wayfinding (after its own furnishing; plates only, no RNG):
//  - every run (escalator bank / stair) gets a hung plate a couple of metres beyond each mouth, read along the run — "UP · CLOCK PLAZA"
//    at the bottom, "DOWN · PLATFORMS" at the top — where a real ceiling is within a normal hanging height over the floor (the open
//    hall, the decks and the roof have none: their runs read by sight);
//  - the doors into the signature spaces carry the place's name on the approach side (the station dresser's signAtDoor: above the
//    opening under a soffit, else beside it on wall-backed wall): the Hill Court, the Food Alley, the Coin Lockers, the Lost & Found,
//    the Bell Court, the Restaurant Street, the Greenhouse, the bridge decks and the Clock Plaza.

import {Rng} from '../../core/rng';
import {areaBase, areaLevel, makePlaceCtx} from '../placeKit';
import {hungRoofed, signAtDoor} from '../stationDress';
import type {Area, SignPlacement, StationLayout} from '../stationTypes';
import type {TerminalCarve} from './carve';

/** Where each storey's runs lead (the plates' destination text). */
export const TERMINAL_STOREY_DEST: readonly string[] = ['PLATFORMS', 'GATE BRIDGE', 'CLOCK PLAZA', 'SKY WALK', 'ROOF GARDEN', 'ROOF FARM'];
/** Hung plates only under a ceiling at most this far over the floor (m): their rods stay short. */
const HANG_MAX = 7.0;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export interface TerminalSignStats { runPlates: number; placePlates: number }

export function terminalSigns(layout: StationLayout, tc: TerminalCarve): TerminalSignStats {
  const st: TerminalSignStats = {runPlates: 0, placePlates: 0};
  // --- run mouths ------------------------------------------------------------------------------------------------------------------
  for (const k of layout.levelLinks) {
    const dx = k.top.x - k.bottom.x, dz = k.top.z - k.bottom.z, len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len;
    const rot = Math.abs(ux) > Math.abs(uz) ? Math.PI / 2 : 0;
    for (const end of [{lv: k.lower, p: k.bottom, s: -1, text: `UP · ${TERMINAL_STOREY_DEST[k.upper]}`, arrow: 'up' as const},
      {lv: k.upper, p: k.top, s: 1, text: `DOWN · ${TERMINAL_STOREY_DEST[k.lower]}`, arrow: 'down' as const}]) {
      const g = layout.levels[end.lv]?.grid;
      if (!g) continue;
      const x = end.p.x + end.s * ux * 2.2, z = end.p.z + end.s * uz * 2.2, [cx, cy] = g.cellOf(x, z);
      if (!g.inBounds(cx, cy) || !g.walkable(cx, cy) || g.rampIdx[g.idx(cx, cy)] >= 0) continue;
      const a = layout.areas[g.area[g.idx(cx, cy)]];
      if (!a || areaLevel(a) !== end.lv) continue;
      const floor = g.floorOf(g.idx(cx, cy));
      if (a.ceil - floor > HANG_MAX || !hungRoofed(g, x, z, rot, 2.6, a.ceil)) continue;
      layout.signs.push({x: r3(x), y: r3(floor + Math.min(a.ceil - floor - 0.5, 3.1)), z: r3(z), rot, kind: 'info', text: end.text, arrow: end.arrow, area: a.id, hang: true, w: 2.6, ...(end.lv ? {level: end.lv} : {})});
      st.runPlates++;
    }
  }
  // --- the signature spaces' doors -------------------------------------------------------------------------------------------------
  const named: Area[] = [tc.court.floor, tc.alley.hall, tc.bridges.gate, tc.bridges.sky, ...tc.plaza.areas,
    ...[tc.lockers, tc.lostFound, tc.bellCourt, tc.restaurantStreet, tc.roof.greenhouse].filter((a): a is Area => !!a)];
  const ids = new Set(named.map(a => a.id));
  const ctxs = new Map<number, ReturnType<typeof makePlaceCtx>>();
  const done = new Set<string>();
  for (const d of layout.doors) {
    if (d.staff || d.fare) continue;
    for (const [inId, outId] of [[d.a, d.b], [d.b, d.a]] as const) {
      const target = layout.areas[inId], from = layout.areas[outId];
      // (from circulation only — never inside a shop or an eatery; from one named space into another by a different name)
      if (!ids.has(inId) || !from?.publicSpace || from.storefront !== undefined || from.type === 'eatery' || from.type === 'shop' || from.label === target.label) continue;
      const label = (target.label ?? '').replace(/ ·.*$/, '').toUpperCase();
      const key = `${label}|${outId}`;
      if (!label || done.has(key)) continue;
      const lv = areaLevel(from);
      let c = ctxs.get(lv);
      if (!c) ctxs.set(lv, (c = makePlaceCtx(layout, new Rng(1), lv)));
      const before = layout.signs.length;
      signAtDoor(c, d, from, {kind: 'info', text: label, w: Math.min(2.8, Math.max(1.6, label.length * 0.16))});
      for (let i = before; i < layout.signs.length; i++) {
        const s = layout.signs[i] as SignPlacement;
        if (lv) { s.y = r3(s.y + areaBase(layout, from)); s.level = lv; }
        st.placePlates++;
      }
      // no wall to carry it (a full-width opening such as the Food Alley's end into the Hill Court): a hung plate 1.6 m back from
      // the opening on the approach side, read toward it, under that area's own ceiling
      if (layout.signs.length === before) {
        const g = layout.levels[lv].grid, across = d.h === 1;
        const cx = (d.x + d.w / 2) * 0.5, cz = (d.y + d.h / 2) * 0.5;
        const fc = {x: (from.x + from.w / 2) * 0.5, z: (from.y + from.h / 2) * 0.5};
        const sx = across ? cx : cx + Math.sign(fc.x - cx) * 1.6, sz = across ? cz + Math.sign(fc.z - cz) * 1.6 : cz;
        const [qx, qy] = g.cellOf(sx, sz), rot = across ? 0 : Math.PI / 2, w = Math.min(2.4, ((across ? d.w : d.h) * 0.5) - 0.2);
        if (w >= 1.4 && g.inBounds(qx, qy) && g.area[g.idx(qx, qy)] === from.id) {
          const floor = g.floorOf(g.idx(qx, qy));
          if (from.ceil - floor <= HANG_MAX && hungRoofed(g, sx, sz, rot, w, from.ceil)) {
            layout.signs.push({x: r3(sx), y: r3(floor + Math.min(from.ceil - floor - 0.45, 3.1)), z: r3(sz), rot, kind: 'info', text: label, area: from.id, hang: true, w: r3(w), ...(lv ? {level: lv} : {})});
            st.placePlates++;
          }
        }
      }
      if (layout.signs.length > before) done.add(key);
    }
  }
  return st;
}
