// Task studio-surface-run-opus-rebuild-20261116-020827-01 (lane LIFE): THE PLANNING MAP'S DRAWING — pure (strings / a minimal 2D-context
// interface; no DOM, no three.js). DYNAMIC content drawn in code (the map is per-run state: allowed by the texture rule); the sheet under
// it in the overlay is the existing approved paper texture (ui/paperMap.ts DEFAULT_PAPER_TEXTURE), never a new one.
//  - renderPlanningSvg(model): the full-screen overlay's sheet — military planning style: a lettered / numbered grid of squares (one block
//    with half its streets each) with its references in the margin, the area-of-operations core outline, block outlines, building
//    footprints by condition, the carriageways with their printed names, blocked spans (red cross-hatch), destinations framed with their
//    type symbol and real name, the checkpoint (friendly frame) and the way back, the local notes in grease pencil, derived reports in
//    graphite, unexplored ground hatched over, the live truck and "YOU" with their headings, a legend, scale bar and north arrow.
//  - drawPlanningCanvas(ctx, model, px): the same sheet, simplified, on the map table's top (a runtime canvas texture).
// World frame: x -> right, z -> down (north = -z, the top of the sheet).
//
// Task studio-surface-map-tent-cab-20261119-025201-01 (lane MAP): LEGIBILITY. User: "the diagonal lines and overlapping text make it hard
// to read" — "I like the vibe! a lot!" (their sheet: an Office host early in a run, nearly all of it unexplored). Same paper, ink, grease
// pencil, grid, frames and legend; what changed:
//  - unexplored ground (MAP_FOG) is a quiet wash with a sparse fine hatch (was a dark 45-degree line every 6 m over a grey tint) and a
//    light dashed pencil edge where it meets explored ground (fogEdges); buildings under it are filled lighter than explored ones. The
//    table-top canvas draws the same wash, hatch and edge; the legend swatch is the same pattern and edge;
//  - every symbol stays at its real place (the model is untouched); every TEXT is placed by the pure label placer (mapLabels.ts) in
//    priority order — YOU, TRUCK, the checkpoint callout, the way back, destinations (name, grid square and their building's reports),
//    notes, other reports, street names — clear of each other, of every symbol, the AO CORE tag and the title, inside the sheet, with a
//    thin leader when it stands off its symbol; long notes and names wrap to two lines; street names slide along their street;
//  - the checkpoint is its compound outline and tent at the real place plus a compact CALLOUT beside it (the friendly frame, CHECKPOINT
//    and the checkpoint's own notes) with a leader — the YOU / TRUCK arrows and the way back keep their real poses inside it;
//  - co-located note glyphs (two notes at the depot door, a blocked-street note on its blocked span) sit side by side at the spot;
//  - the notes of one place (the same building, or glyphs within MAP_NOTE_GROUP of each other: "Rail yard: truck can reach the loading
//    door", "Movement inside 6th Rail Depot", "6th Rail Depot: train parts inside") print as ONE stacked grease-pencil block, each note
//    led by its own tone glyph, beside their glyphs — instead of three blocks jostling round one depot; text keeps a word-space-plus
//    clear of other text side by side (two labels on one baseline would read as one sentence);
//  - the label statistics ride on the <svg> as data-label-* attributes (QA: displaced / leaders / fallback / crossed / overlap /
//    street-skipped).
//
// Task studio-surface-military-base-20261128-204709-01 (lane MAP): A DISTRICT VERSION 3's MILITARY BASE, drawn in the same ink, pencil,
// grid, frames, fog and legend (a v1 / v2 sheet is byte-identical: tests/surface-map-military-base.test.ts pins it). User: "Show it on
// the existing Surface map without undoing that map's readability."
//  - the sheet covers the model's FRAME; the district's OUTLINE (the city's extent + the access road's corridor + the compound and its
//    walking band) is its neat line, and the sheet beyond it is plain margin paper (no grid, no fog: not the district's ground);
//  - the access road is a carriageway like every street, with its printed name; the compound: its zones as dashed pencil plots, the
//    fence runs (a heavy double line = the HESCO front, a light line with ticks = chain-link), the vehicle gate (posts and a dashed boom),
//    the on-foot breaches (blue chevrons through the fence), the corner towers, the helipad's H; its buildings are destination frames
//    with the military star; the base's NAME is a district-level label beside the compound (red: hostile ground), its open zones are
//    named in place (pencil, like the street names), its notes are GEN's;
//  - LABEL PRIORITY: every label of the city is placed first, in exactly the v2 order and inside the city's extent (LabelReq.bounds), so
//    the base can never displace one; the base's labels follow (name, road, buildings, notes, reports, zones, breaches) over the whole
//    frame. The live YOU / TRUCK labels keep the top priority over the whole frame;
//  - the table-top / dash copy: the frame fitted and centred; the outline, the fence runs and the breach marks; the base's name and
//    building names after the city's names.

import {outlineShape, type MapBase, type MapMarker, type PlanningMap} from './mapModel';
import type {SRect} from '../../gen/surface/surfaceTypes';
import {LINE, boxAt, overlaps, placeLabels, textWidth, wrapText, type FontSpec, type LBox, type LabelDir, type LabelReq, type LabelStats, type Obstacle, type PlacedLabel, type StreetRun} from './mapLabels';

const INK = '#2a2620', PENCIL = '#4a4740', RED = '#a8231c', BLUE = '#1f4e8c', GREEN = '#2f6b2f', PAPER = '#e8dfc6';
export const MAP_TONE_COLOUR: Readonly<Record<string, string>> = {hazard: RED, enemy: RED, supply: GREEN, route: BLUE, info: INK};

/**
 * Unexplored ground (task studio-surface-map-tent-cab-20261119-025201-01, lane MAP): a light wash, a sparse fine 45-degree hatch (spacing m,
 * line width m) and a dashed pencil edge against explored ground. (Before: a 6 m hatch of 1.1 m lines at 0.45 over a 0.26 grey tint —
 * the dominant texture of an early-run sheet.) `building` = the fill opacity of a building on unexplored ground (explored: 0.6).
 */
export const MAP_FOG = {
  wash: '#5b584d', washOpacity: 0.12,
  hatch: '#3f3d36', spacing: 16, line: 0.4, lineOpacity: 0.3,
  edge: '#4a4740', edgeWidth: 0.5, edgeOpacity: 0.6, edgeDash: '3 2',
  building: 0.3,
} as const;

/** The text styles of the sheet (sizes in metres of the sheet). */
export const MAP_FONT = {
  name: {size: 7, bold: true}, grid: {size: 5.2}, report: {size: 5.4}, note: {size: 6.6, cursive: true}, street: {size: 6, track: 0.4},
  you: {size: 6.6, bold: true}, truck: {size: 6.2, bold: true}, cp: {size: 6.8, bold: true}, portal: {size: 5.6}, core: {size: 7, bold: true},
  title: {size: 15, bold: true, track: 1.5}, sub: {size: 8},
  // (v3, lane MAP) the Military Base's name (district-level) and its open zones' names (in place, like the street names)
  base: {size: 10, bold: true, track: 1.2}, zone: {size: 5.4, track: 0.3},
} as const satisfies Record<string, FontSpec>;

/** (v3, lane MAP) The base layer's ink (the base name in red: hostile ground; the zones in pencil); `tableRoles`: the base buildings the
 * table-top / dash copy names (the full sheet names every one). */
export const MAP_BASE_STYLE = {
  name: RED, zone: '#5f5745', plot: '#6d6450', plotDash: '3 2',
  hesco: 2.2, hescoCore: 0.8, chain: 0.7, tick: 9, outline: BLUE, outlineWidth: 0.9, outlineOpacity: 0.85, tableRoles: ['armory', 'motor-pool'] as readonly string[],
} as const;

/** Wrap limits (characters): a note / a destination name longer than this takes two lines. */
export const MAP_WRAP = {note: 26, name: 20} as const;
/** Notes whose glyphs stand within this many metres of each other (or on one building) print as one stacked block. */
export const MAP_NOTE_GROUP = 18;

const CURSIVE_FAMILY = `'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive`;

/** The sheet's frame around the district (m): margin left / top / bottom, the legend column on the right. */
export const SHEET = {margin: 30, title: 34, legend: 170} as const;

export function sheetBox(m: PlanningMap): {x: number; y: number; w: number; h: number} {
  const E = m.frame ?? m.extent; // (v3, lane MAP: the frame — the city and its Military Base)
  return {x: E.x0 - SHEET.margin, y: E.z0 - SHEET.margin - SHEET.title, w: E.x1 - E.x0 + SHEET.margin * 2 + SHEET.legend, h: E.z1 - E.z0 + SHEET.margin * 2 + SHEET.title};
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => (Math.round(v * 10) / 10).toString();
// (' />', not '/>': a template piece that starts with '/' reads as a root-absolute URL to the release packager)
const rect = (r: SRect, attrs: string) => `<rect x="${n(r.x0)}" y="${n(r.z0)}" width="${n(r.x1 - r.x0)}" height="${n(r.z1 - r.z0)}" ${attrs} />`;

/** A destination's type glyph (inside its frame, centred on 0,0, about 10 m across). */
function glyph(kind: string): string {
  switch (kind) {
    case 'store': return `<path d="M-3.5 -1.5 h7 l-1 4 h-5 z M-2 -1.5 v-1.5 a2 2 0 0 1 4 0 v1.5" fill="none" stroke="${INK}" stroke-width="0.8"/>`;
    case 'centre': return `<path d="M-4 3 v-4 l2 -2 l2 2 l2 -2 l2 2 v4 z" fill="none" stroke="${INK}" stroke-width="0.8"/>`;
    case 'office': return `<path d="M-2 3.5 v-7 h4 v7 M-1 -2 h2 M-1 0 h2 M-1 2 h2" fill="none" stroke="${INK}" stroke-width="0.8"/>`;
    case 'depot': return `<path d="M-4.5 -1.5 h9 M-4.5 1.5 h9 M-3 -2.5 v5 M0 -2.5 v5 M3 -2.5 v5" fill="none" stroke="${INK}" stroke-width="0.8"/>`;
    case 'civic': return `<path d="M-4 3 h8 M-3 3 v-4 M0 3 v-4 M3 3 v-4 M-4.5 -1 l4.5 -3 l4.5 3 z" fill="none" stroke="${INK}" stroke-width="0.8"/>`;
    case 'industrial': return `<path d="M-4 3 v-3 l3 -2 v2 l3 -2 v2 l2 -1 v-2 h1 v6 z" fill="none" stroke="${INK}" stroke-width="0.8"/>`;
    case 'residential': return `<path d="M-3.5 3 v-3.5 l3.5 -3 l3.5 3 v3.5 z" fill="none" stroke="${INK}" stroke-width="0.8"/>`;
    case 'parking': return `<text x="0" y="2.6" font-size="7" text-anchor="middle" font-weight="700" fill="${INK}">P</text>`;
    // (v3, lane MAP) a Military Base building: the five-point star
    case 'military': return `<path d="M0 -3.6 L1.06 -1.11 L3.42 -1.11 L1.52 0.55 L2.12 3.0 L0 1.6 L-2.12 3.0 L-1.52 0.55 L-3.42 -1.11 L-1.06 -1.11 Z" fill="none" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round"/>`;
    default: return `<circle r="2.2" fill="none" stroke="${INK}" stroke-width="0.8"/>`;
  }
}

/** A note / report tone symbol (about 6 m), centred on 0,0. */
function toneGlyph(tone: string, c: string): string {
  switch (tone) {
    case 'hazard': return `<path d="M0 -3.4 L3.2 2.4 H-3.2 Z" fill="none" stroke="${c}" stroke-width="0.9"/><path d="M0 -1.2 v2" stroke="${c}" stroke-width="0.8"/>`;
    case 'enemy': return `<path d="M0 -3.4 L3.4 0 L0 3.4 L-3.4 0 Z" fill="none" stroke="${c}" stroke-width="0.9"/>`;
    case 'supply': return `<rect x="-2.8" y="-2.4" width="5.6" height="4.8" fill="none" stroke="${c}" stroke-width="0.9"/><path d="M-2.8 -0.6 h5.6" stroke="${c}" stroke-width="0.7"/>`;
    case 'route': return `<path d="M-3 1.6 L0 -2.6 L3 1.6" fill="none" stroke="${c}" stroke-width="0.9"/>`;
    default: return `<circle r="2.6" fill="none" stroke="${c}" stroke-width="0.9"/><circle r="0.6" fill="${c}"/>`;
  }
}

/** Heading of a marker in SVG degrees (0 = up / north = -z, clockwise). Camera yaw: forward = (-sin yaw, -cos yaw). */
export function headingDeg(yaw: number): number {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  return Math.atan2(fx, -fz) * 180 / Math.PI;
}

// --- the label layout (pure: the tests read it) --------------------------------------------------------------------------------

/** A line of label text as drawn: its text, style, colour and width (the placer's estimate; the SVG pins it with textLength). */
export interface MapTextLine { text: string; font: FontSpec; fill: string; w: number; prefix?: 'cp' | string }

export type MapLabelKind = 'player' | 'truck' | 'callout' | 'portal' | 'dest' | 'note' | 'report' | 'street'
  // (v3, lane MAP) the Military Base's name, its open zones (named in place, like a street), its breaches
  | 'base' | 'zone' | 'breach';

export interface MapLabel {
  id: string;
  kind: MapLabelKind;
  /** The model markers whose text this label prints (a street name: none). */
  markers: string[];
  lines: MapTextLine[];
  align: 'start' | 'middle' | 'end';
  vertical: boolean;
  colour: string;
  placed: PlacedLabel;
}

/** A symbol drawn at its real place (its box is what no text may cover). `x, z` = where it is drawn; the marker's point is `at`. */
export interface MapIcon { id: string; kind: string; x: number; z: number; at: {x: number; z: number}; box: LBox }

export interface MapLabelLayout {
  icons: MapIcon[];
  /** The fixed text boxes the labels keep clear of (AO CORE, the title). */
  fixed: LBox[];
  labels: MapLabel[];
  /** Street labels skipped because the same name is printed nearby (never anything else). */
  skipped: string[];
  stats: LabelStats;
  /** Where each note's glyph is drawn (its point, or beside a symbol already standing there); callout notes have none. */
  glyphs: Map<string, {x: number; z: number}>;
  /** The checkpoint callout's member markers (CHECKPOINT and the notes / reports on the checkpoint). */
  callout: string[];
  /** (v3, lane MAP) The base layer's symbols no text covers (the vehicle gate, the watchtowers, the helipad's H); none on a v1 / v2 sheet. */
  symbols: {id: string; box: LBox}[];
}

const LINE_H = (f: FontSpec) => f.size * LINE.lead;
const lineOf = (text: string, font: FontSpec, fill: string, prefix?: string): MapTextLine => ({text, font, fill, w: textWidth(text, font) + (prefix ? PREFIX_W[prefix === 'cp' ? 'cp' : 'tone'] : 0), prefix});
const PREFIX_W = {cp: 15.5, tone: 7.5} as const;
const blockSize = (lines: readonly MapTextLine[]) => ({w: Math.max(...lines.map(l => l.w)), h: lines.reduce((s, l) => s + LINE_H(l.font), 0)});

/** The drawn box of a rotated arrow marker (truck / player) at (x, z): its outline points rotated by the heading, padded. */
function arrowBox(kind: 'truck' | 'player', x: number, z: number, yaw: number): LBox {
  const a = headingDeg(yaw) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const pts: [number, number][] = kind === 'truck' ? [[-2.6, -4.4], [2.6, -4.4], [2.6, 4.4], [-2.6, 4.4], [0, -9], [2.4, -5.4], [-2.4, -5.4]] : [[0, -9], [3, -2], [-3, -2]];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [px, pz] of pts) { const rx = px * c - pz * s, rz = px * s + pz * c; x0 = Math.min(x0, rx); x1 = Math.max(x1, rx); z0 = Math.min(z0, rz); z1 = Math.max(z1, rz); }
  if (kind === 'player') { x0 = Math.min(x0, -4.8); x1 = Math.max(x1, 4.8); z0 = Math.min(z0, -4.8); z1 = Math.max(z1, 4.8); }
  return {x0: x + x0 - 0.6, z0: z + z0 - 0.6, x1: x + x1 + 0.6, z1: z + z1 + 0.6};
}

/** The box of a text drawn at (x, baseline y) with an anchor (the AO CORE tag / the title). */
function textBox(text: string, f: FontSpec, x: number, y: number, anchor: 'start' | 'end'): LBox {
  const w = textWidth(text, f);
  return {x0: anchor === 'start' ? x : x - w, z0: y - f.size * LINE.ascent, x1: anchor === 'start' ? x + w : x, z1: y + f.size * LINE.descent};
}

const TITLE = (m: PlanningMap) => `PLANNING MAP — ${m.name.toUpperCase()}`;

/**
 * The sheet's symbols and every label's place (the placer over the model; pure, deterministic). Labels: YOU, TRUCK, the checkpoint
 * callout, the way back, destinations (+ their building's reports), notes, the other reports (one block per point), street names.
 */
export function layoutPlanningLabels(m: PlanningMap): MapLabelLayout {
  const E = m.extent, F = m.frame ?? E, bounds: LBox = {x0: F.x0 + 1, z0: F.z0 + 1, x1: F.x1 - 1, z1: F.z1 - 1};
  // (v3, lane MAP) a city label keeps to the city's extent exactly as on a v2 sheet (the frame there IS the extent: no override)
  const cityB: Pick<LabelReq, 'bounds'> = m.frame ? {bounds: {x0: E.x0 + 1, z0: E.z0 + 1, x1: E.x1 - 1, z1: E.z1 - 1}} : {};
  const cityBox = cityB.bounds ?? bounds;
  const icons: MapIcon[] = [];
  const icon = (mk: MapMarker, box: LBox, x = mk.x, z = mk.z) => { const ic = {id: mk.id, kind: mk.kind, x, z, at: {x: mk.x, z: mk.z}, box}; icons.push(ic); return ic; };
  const byId = new Map(m.markers.map(k => [k.id, k]));
  // fixed symbols at their real places
  for (const mk of m.markers) {
    if (mk.kind === 'destination' || mk.kind === 'depot') icon(mk, {x0: mk.x - 6.5, z0: mk.z - (mk.entered ? 8.9 : 5), x1: mk.x + (mk.entered ? 10.6 : 6.5), z1: mk.z + 5});
    else if (mk.kind === 'portal') icon(mk, boxAt(mk.x, mk.z, 9.4, 9.4));
    else if (mk.kind === 'blocked') icon(mk, boxAt(mk.x, mk.z, 11.2, 11.2));
    else if (mk.kind === 'truck' || mk.kind === 'player') icon(mk, arrowBox(mk.kind, mk.x, mk.z, mk.yaw ?? 0));
    else if (mk.kind === 'breach') icon(mk, boxAt(mk.x, mk.z, 7.6, 7.6)); // (v3)
  }
  // (v3) the base layer's own symbols (the gate, the towers, the helipad's H): no text covers them either
  const symbols = m.base ? baseSymbols(m.base) : [];
  // the checkpoint callout's members: CHECKPOINT and the notes / reports standing on the checkpoint
  const C = m.checkpoint.rect, onCp = (mk: MapMarker) => (mk.kind === 'note' || mk.kind === 'report') && (mk.ref.type === 'checkpoint' || (mk.x >= C.x0 && mk.x <= C.x1 && mk.z >= C.z0 && mk.z <= C.z1));
  const cp = m.markers.find(k => k.kind === 'checkpoint');
  const callout = cp ? [cp.id, ...m.markers.filter(onCp).map(k => k.id)] : [];
  // note glyphs: at their point; one that would sit on a symbol already there (a blocked span's own note, two notes at one door) goes
  // beside it — the nearest free place in 4.5 m steps
  const glyphs = new Map<string, {x: number; z: number}>();
  const steps: [number, number][] = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 1], [-1, -1], [-1, 1]];
  const fixedIcons = icons.filter(ic => ic.kind !== 'truck' && ic.kind !== 'player'); // (the live arrows move: notes do not dodge them)
  for (const mk of m.markers) {
    if (mk.kind !== 'note' || (cp && onCp(mk))) continue;
    let at = {x: mk.x, z: mk.z};
    const nb = mk.base ? bounds : cityBox; // (v3: a base note's glyph may stand anywhere on the frame, clear of the base's symbols too)
    const clear = (x: number, z: number) => { const b = boxAt(x, z, 7.6, 7.6); return b.x0 >= nb.x0 && b.x1 <= nb.x1 && b.z0 >= nb.z0 && b.z1 <= nb.z1 && !fixedIcons.some(ic => overlaps(b, ic.box, 0.3)) && !(mk.base && symbols.some(sb => overlaps(b, sb.box, 0.3))); };
    if (!clear(at.x, at.z)) {
      search: for (let k = 1; k <= 8; k++) for (const [dx, dz] of steps) if (clear(mk.x + dx * 4.5 * k, mk.z + dz * 4.5 * k)) { at = {x: mk.x + dx * 4.5 * k, z: mk.z + dz * 4.5 * k}; break search; }
    }
    glyphs.set(mk.id, at);
    fixedIcons.push(icon(mk, boxAt(at.x, at.z, 7.6, 7.6), at.x, at.z));
  }
  // fixed text + the checkpoint compound (only YOU / TRUCK / the way back may print over it)
  // (AO CORE keeps a word space clear on its right: a street name butted against it would read as one phrase)
  const ao = textBox('AO CORE', MAP_FONT.core, m.core.x0 + 3, m.core.z0 - 3, 'start');
  const fixed = [{...ao, x1: ao.x1 + 4}, textBox(TITLE(m), MAP_FONT.title, F.x0, F.z0 - SHEET.margin - 10, 'start')];
  const obstacles: Obstacle[] = [...icons.map(ic => ({box: ic.box, tag: 'icon'})), ...fixed.map(box => ({box, tag: 'text'})), {box: m.checkpoint.rect, tag: 'checkpoint'}, ...symbols.map(sb => ({box: sb.box, tag: 'symbol'}))];

  const reqs: {req: LabelReq; label: Omit<MapLabel, 'placed'>}[] = [];
  const iconOf = (id: string) => icons.find(ic => ic.id === id);
  const add = (id: string, kind: MapLabelKind, markers: string[], lines: MapTextLine[], anchor: LBox, ax: number, az: number, dirs: readonly LabelDir[], colour: string, extra: Partial<LabelReq> = {}) => {
    const {w, h} = blockSize(lines);
    reqs.push({req: {id, ax, az, anchor, w, h, dirs, ...extra}, label: {id, kind, markers, lines, align: 'middle', vertical: false, colour}});
  };
  const AROUND_E: LabelDir[] = ['E', 'W', 'NE', 'SE', 'NW', 'SW', 'N', 'S'], AROUND_S: LabelDir[] = ['S', 'N', 'E', 'W', 'SE', 'SW', 'NE', 'NW'];
  const inCp = ['checkpoint'];
  // YOU, TRUCK
  for (const kind of ['player', 'truck'] as const) {
    const mk = m.markers.find(k => k.kind === kind), ic = mk && iconOf(mk.id);
    if (mk && ic) add(mk.id, kind, [mk.id], [lineOf(mk.label.toUpperCase(), kind === 'player' ? MAP_FONT.you : MAP_FONT.truck, kind === 'player' ? RED : BLUE)], ic.box, mk.x, mk.z, AROUND_E, kind === 'player' ? RED : BLUE, {ignore: inCp});
  }
  // the checkpoint callout: the friendly frame + CHECKPOINT, then its notes (tone glyph + grease pencil) and reports
  if (cp) {
    const lines = [lineOf('CHECKPOINT', MAP_FONT.cp, BLUE, 'cp')];
    for (const id of callout.slice(1)) {
      const mk = byId.get(id)!, c = MAP_TONE_COLOUR[mk.tone ?? 'info'] ?? RED;
      if (mk.kind === 'note') wrapText(mk.label, MAP_WRAP.note).forEach((t, i) => lines.push(lineOf(t, MAP_FONT.note, c, i === 0 ? mk.symbol : undefined)));
      else lines.push(lineOf(mk.label, MAP_FONT.report, c === INK ? PENCIL : c));
    }
    add(cp.id, 'callout', callout, lines, C, (C.x0 + C.x1) / 2, (C.z0 + C.z1) / 2, ['S', 'W', 'N', 'E', 'SW', 'NW', 'SE', 'NE'], BLUE, {...cityB});
  }
  // the way back
  const portal = m.markers.find(k => k.kind === 'portal'), pic = portal && iconOf(portal.id);
  if (portal && pic && portal.label) add(portal.id, 'portal', [portal.id], [lineOf(portal.label, MAP_FONT.portal, BLUE)], pic.box, portal.x, portal.z, ['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW'], BLUE, {ignore: inCp, ...cityB});
  // destinations: name (two lines when long), grid square, then the reports on that building
  const destOf = new Map<number, MapMarker>();
  for (const mk of m.markers) if ((mk.kind === 'destination' || mk.kind === 'depot') && mk.ref.type === 'building') destOf.set(mk.ref.id, mk);
  const joined = new Map<string, MapMarker[]>();
  for (const mk of m.markers) {
    if (mk.kind !== 'report' || callout.includes(mk.id) || mk.ref.type !== 'building' || !destOf.has(mk.ref.id)) continue;
    const d = destOf.get(mk.ref.id)!;
    joined.set(d.id, [...(joined.get(d.id) ?? []), mk]);
  }
  const dest = (mk: MapMarker, extra: Partial<LabelReq>) => {
    const ic = iconOf(mk.id)!, reps = joined.get(mk.id) ?? [];
    const lines = [...wrapText(mk.label, MAP_WRAP.name).map(t => lineOf(t, MAP_FONT.name, INK)), lineOf(mk.grid, MAP_FONT.grid, PENCIL)];
    for (const r of reps) { const c = MAP_TONE_COLOUR[r.tone ?? 'info'] ?? PENCIL; lines.push(lineOf(r.label, MAP_FONT.report, c === INK ? PENCIL : c)); }
    add(mk.id, 'dest', [mk.id, ...reps.map(r => r.id)], lines, ic.box, mk.x, mk.z, AROUND_S, INK, extra);
  };
  for (const mk of m.markers) if ((mk.kind === 'destination' || mk.kind === 'depot') && !mk.base) dest(mk, cityB);
  // notes (beside their glyph); the notes of one place print as one block, each led by its tone glyph
  // (v3: the city's and the base's notes group apart — the base's print after every city label)
  const notes = m.markers.filter(mk => mk.kind === 'note' && glyphs.has(mk.id));
  const group = notes.map((_, i) => i), root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
  for (let i = 0; i < notes.length; i++) for (let j = i + 1; j < notes.length; j++) {
    const a = notes[i], b = notes[j], ga = glyphs.get(a.id)!, gb = glyphs.get(b.id)!;
    if (!a.base !== !b.base) continue;
    const sameBuilding = a.ref.type === 'building' && b.ref.type === 'building' && a.ref.id === b.ref.id;
    if (sameBuilding || (!a.base && Math.hypot(ga.x - gb.x, ga.z - gb.z) <= MAP_NOTE_GROUP)) group[root(j)] = root(i);
  }
  const NOTE_DIRS: LabelDir[] = ['E', 'W', 'SE', 'NE', 'S', 'N', 'SW', 'NW'];
  const noteGroups = (base: boolean, extra: Partial<LabelReq>) => {
    for (let i = 0; i < notes.length; i++) {
      if (root(i) !== i || !notes[i].base !== !base) continue;
      const members = notes.filter((_, j) => root(j) === i);
      const boxes = members.map(mk => { const g = glyphs.get(mk.id)!; return boxAt(g.x, g.z, 7.6, 7.6); });
      const A: LBox = {x0: Math.min(...boxes.map(b => b.x0)), z0: Math.min(...boxes.map(b => b.z0)), x1: Math.max(...boxes.map(b => b.x1)), z1: Math.max(...boxes.map(b => b.z1))};
      const tone = (mk: MapMarker) => MAP_TONE_COLOUR[mk.tone ?? 'info'] ?? RED;
      const lines = members.length === 1 ? wrapText(members[0].label, MAP_WRAP.note).map(t => lineOf(t, MAP_FONT.note, tone(members[0])))
        : members.flatMap(mk => wrapText(mk.label, MAP_WRAP.note).map((t, k) => lineOf(t, MAP_FONT.note, tone(mk), k === 0 ? mk.symbol : undefined)));
      add(members[0].id, 'note', members.map(mk => mk.id), lines, A, (A.x0 + A.x1) / 2, (A.z0 + A.z1) / 2, NOTE_DIRS, tone(members[0]), extra);
    }
  };
  noteGroups(false, cityB);
  // the other reports: one block per point
  const repAt = new Map<string, MapMarker[]>();
  for (const mk of m.markers) {
    if (mk.kind !== 'report' || callout.includes(mk.id) || [...joined.values()].some(l => l.includes(mk))) continue;
    const key = `${mk.base ? 'b:' : ''}${Math.round(mk.x)},${Math.round(mk.z)}`;
    repAt.set(key, [...(repAt.get(key) ?? []), mk]);
  }
  const reportBlocks = (base: boolean, extra: Partial<LabelReq>) => {
    for (const list of repAt.values()) {
      const p = list[0];
      if (!p.base !== !base) continue;
      const c = (r: MapMarker) => { const t = MAP_TONE_COLOUR[r.tone ?? 'info'] ?? PENCIL; return t === INK ? PENCIL : t; };
      const pt = boxAt(p.x, p.z, 1.6, 1.6);
      obstacles.push({box: pt, tag: 'point'}); // (no other text covers the point a report's leader would end on)
      add(p.id, 'report', list.map(r => r.id), list.map(r => lineOf(r.label, MAP_FONT.report, c(r))), pt, p.x, p.z, AROUND_S, PENCIL, extra);
    }
  };
  reportBlocks(false, cityB);
  // street names: along their own carriageway, then the same street's other segments nearby
  const soft: LBox[] = [];
  const runOf = (s: PlanningMap['streets'][number], w: number): StreetRun => {
    const vertical = Math.abs(s.bz - s.az) > Math.abs(s.bx - s.ax), a = vertical ? Math.min(s.az, s.bz) : Math.min(s.ax, s.bx), b = vertical ? Math.max(s.az, s.bz) : Math.max(s.ax, s.bx);
    // a name that fits stays clear of the cross streets at the segment's ends; a longer one keeps most of itself on the segment
    const keep = w + 14 <= b - a ? w / 2 + 7 : 2 - w / 4, mid = (a + b) / 2;
    return {x: vertical ? (s.ax + s.bx) / 2 : mid, z: vertical ? mid : (s.az + s.bz) / 2, vertical, lo: a + keep, hi: b - keep};
  };
  const baseRoad = new Set(m.base?.road ?? []);
  const streetName = (s: PlanningMap['streets'][number], extra: Partial<LabelReq>) => {
    const text = s.name.toUpperCase(), f = MAP_FONT.street, w = textWidth(text, f), h = f.size * (LINE.ascent + LINE.descent);
    const run = runOf(s, w), own: StreetRun = run.vertical ? {...run, z: s.label!.z} : {...run, x: s.label!.x}; // (slides from the model's point)
    const others = m.streets.filter(q => q !== s && q.name === s.name && Math.abs(q.bz - q.az) > Math.abs(q.bx - q.ax) === own.vertical)
      .map(q => runOf(q, w)).filter(r => r.hi >= r.lo && Math.hypot(r.x - own.x, r.z - own.z) < 160)
      .sort((a, b) => Math.hypot(a.x - own.x, a.z - own.z) - Math.hypot(b.x - own.x, b.z - own.z));
    if (!baseRoad.has(s.id)) soft.push(own.vertical ? boxAt(own.x, own.z, h, w) : boxAt(own.x, own.z, w, h)); // (v3: the base's road wants no city label's room)
    const id = `s${s.id}`;
    reqs.push({req: {id, ax: own.x, az: own.z, anchor: boxAt(own.x, own.z, 0.5, 0.5), w, h, dirs: [], street: {name: s.name, runs: [own, ...others]}, ...extra},
      label: {id, kind: 'street', markers: [], lines: [{text, font: f, fill: '#4f4838', w}], align: 'middle', vertical: own.vertical, colour: '#776d58'}});
  };
  for (const s of m.streets) if (s.label && s.name && !baseRoad.has(s.id)) streetName(s, cityB);
  // (v3, lane MAP) THE MILITARY BASE — after every city label, over the whole frame: its name beside the compound, its access road's
  // name, its buildings (the armory first), its notes and reports, its open zones named in place, its breaches
  if (m.base) {
    const Bs = m.base, bm = m.markers.find(k => k.kind === 'base');
    if (bm) {
      const back: LabelDir = Bs.side, ns = Bs.side === 'N' || Bs.side === 'S';
      const dirs: LabelDir[] = ns ? [back, 'W', 'E', `${back}W` as LabelDir, `${back}E` as LabelDir] : ['N', 'S', back, `N${back}` as LabelDir, `S${back}` as LabelDir];
      for (const d of ['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW'] as const) if (!dirs.includes(d)) dirs.push(d);
      add(bm.id, 'base', [bm.id], [lineOf(bm.label.toUpperCase(), MAP_FONT.base, MAP_BASE_STYLE.name)], Bs.fence, bm.x, bm.z, dirs, MAP_BASE_STYLE.name);
    }
    for (const s of m.streets) if (s.label && s.name && baseRoad.has(s.id)) streetName(s, {});
    const ROLE_ORDER = ['armory', 'command', 'motor-pool', 'barracks', 'gate'];
    const roleOf = new Map(Bs.buildings.map(q => [q.id, q.role]));
    const rank = (mk: MapMarker) => { const k = ROLE_ORDER.indexOf(mk.ref.type === 'building' ? roleOf.get(mk.ref.id) ?? '' : ''); return k < 0 ? ROLE_ORDER.length : k; };
    const bdest = m.markers.filter(mk => (mk.kind === 'destination' || mk.kind === 'depot') && mk.base);
    for (const mk of bdest.map((mk, i) => ({mk, i})).sort((a, b) => rank(a.mk) - rank(b.mk) || a.i - b.i).map(q => q.mk)) dest(mk, {});
    noteGroups(true, {});
    reportBlocks(true, {});
    for (const mk of m.markers) {
      if (mk.kind !== 'zone' || !mk.label) continue;
      const zr = Bs.zones.find(q => `z-${q.id}` === mk.id)?.rect;
      const f = MAP_FONT.zone, w = textWidth(mk.label, f), h = f.size * (LINE.ascent + LINE.descent);
      // (the name slides along rows across its own plot: the centre row first, then out towards its edges, nearest first)
      const row = (z: number): StreetRun => ({x: mk.x, z, vertical: false, lo: zr ? zr.x0 + w / 2 + 1 : mk.x, hi: zr ? zr.x1 - w / 2 - 1 : mk.x});
      const runs = [row(mk.z)], dz = h * 1.8;
      for (let k = 1; zr && mk.z - k * dz >= zr.z0 + h / 2; k++) runs.push(row(mk.z - k * dz), row(mk.z + k * dz));
      // (no room across it: beside the plot, as any label)
      reqs.push({req: {id: mk.id, ax: mk.x, az: mk.z, anchor: zr ? {...zr} : boxAt(mk.x, mk.z, 0.5, 0.5), w, h, dirs: AROUND_S, street: {name: `zone:${mk.id}`, runs, spaced: true}},
        label: {id: mk.id, kind: 'zone', markers: [mk.id], lines: [{text: mk.label, font: f, fill: MAP_BASE_STYLE.zone, w}], align: 'middle', vertical: false, colour: MAP_BASE_STYLE.zone}});
    }
    for (const mk of m.markers) {
      if (mk.kind !== 'breach') continue;
      const ic = iconOf(mk.id)!;
      add(mk.id, 'breach', [mk.id], [lineOf(mk.label, MAP_FONT.report, BLUE)], ic.box, mk.x, mk.z, AROUND_E, BLUE);
    }
  }
  const res = placeLabels(reqs.map(r => r.req), obstacles, bounds, soft);
  const placedById = new Map(res.placed.map(p => [p.id, p]));
  const labels: MapLabel[] = [];
  for (const {label} of reqs) {
    const p = placedById.get(label.id);
    if (!p) continue;
    const dir = p.dir;
    const align = label.kind === 'callout' || label.lines.some(l => l.prefix) ? 'start' : dir === 'E' || dir === 'NE' || dir === 'SE' ? 'start' : dir === 'W' || dir === 'NW' || dir === 'SW' ? 'end' : 'middle';
    labels.push({...label, align: label.kind === 'street' || label.kind === 'zone' ? 'middle' : align, placed: p});
  }
  return {icons, fixed, labels, skipped: res.skipped, stats: res.stats, glyphs, callout, symbols};
}

// --- the SVG sheet -------------------------------------------------------------------------------------------------------------

/** The fog grid's edges between unexplored and explored cells (merged segments x0, z0, x1, z1; none along the grid's own border). */
export function fogEdges(F: PlanningMap['fog']): [number, number, number, number][] {
  const fog = new Uint8Array(F.w * F.h);
  for (const [r, c0, c1] of F.runs) fog.fill(1, r * F.w + c0, r * F.w + c1 + 1);
  const out: [number, number, number, number][] = [];
  for (let r = 1; r < F.h; r++) { // horizontal edges (between rows r-1 and r)
    let c0 = -1;
    for (let c = 0; c <= F.w; c++) {
      const e = c < F.w && fog[(r - 1) * F.w + c] !== fog[r * F.w + c];
      if (e && c0 < 0) c0 = c;
      if (!e && c0 >= 0) { out.push([F.x0 + c0 * F.cell, F.z0 + r * F.cell, F.x0 + c * F.cell, F.z0 + r * F.cell]); c0 = -1; }
    }
  }
  for (let c = 1; c < F.w; c++) { // vertical edges (between columns c-1 and c)
    let r0 = -1;
    for (let r = 0; r <= F.h; r++) {
      const e = r < F.h && fog[r * F.w + c - 1] !== fog[r * F.w + c];
      if (e && r0 < 0) r0 = r;
      if (!e && r0 >= 0) { out.push([F.x0 + c * F.cell, F.z0 + r0 * F.cell, F.x0 + c * F.cell, F.z0 + r * F.cell]); r0 = -1; }
    }
  }
  return out;
}

/** The fog pattern (the sheet's and the legend's). */
function fogPattern(): string {
  const S = MAP_FOG.spacing;
  return `<pattern id="spm-fog" width="${S}" height="${S}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${S}" height="${S}" fill="${MAP_FOG.wash}" fill-opacity="${MAP_FOG.washOpacity}"/>`
    + `<path d="M${S / 2} 0 V${S}" stroke="${MAP_FOG.hatch}" stroke-width="${MAP_FOG.line}" stroke-opacity="${MAP_FOG.lineOpacity}"/></pattern>`;
}

/** The paper-white halo under placed text (knocks the hatch, grid and block lines out from behind the letters; ~invisible in multiply). */
const HALO = `stroke="#fbf8ef" stroke-width="1" stroke-opacity="0.9" stroke-linejoin="round" paint-order="stroke"`;

/** One label's text (a <g> of <text> lines; prefixes and leaders are drawn by the caller). */
function labelSvg(L: MapLabel): string {
  const b = L.placed.box, out: string[] = [];
  const font = (f: FontSpec) => `font-size="${f.size}"${f.bold ? ' font-weight="700"' : ''}${f.cursive ? ` font-style="italic" font-family="${CURSIVE_FAMILY}"` : ''}${f.track ? ` letter-spacing="${f.track}"` : ''}`;
  out.push(`<g class="spm-label spm-label-${L.kind}" data-label="${esc(L.id)}" data-markers="${esc(L.markers.join(' '))}">`);
  if (L.kind === 'street' || L.kind === 'zone') {
    const l = L.lines[0], cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, y = cz + l.font.size * (LINE.ascent - LINE.descent) / 2;
    out.push(`<text x="${n(cx)}" y="${n(y)}" text-anchor="middle" ${font(l.font)} fill="${l.fill}" textLength="${n(l.w)}" lengthAdjust="spacingAndGlyphs"${L.vertical ? ` transform="rotate(-90 ${n(cx)} ${n(cz)})"` : ''}>${esc(l.text)}</text>`);
  } else {
    let top = b.z0;
    for (const l of L.lines) {
      const pre = l.prefix ? PREFIX_W[l.prefix === 'cp' ? 'cp' : 'tone'] : 0, tw = l.w - pre, y = top + l.font.size * LINE.ascent;
      const [x, anchor] = L.align === 'start' ? [b.x0 + pre, 'start'] : L.align === 'end' ? [b.x1, 'end'] : [(b.x0 + b.x1) / 2 + pre / 2, 'middle'];
      out.push(`<text x="${n(x)}" y="${n(y)}" text-anchor="${anchor}" ${font(l.font)} fill="${l.fill}" textLength="${n(tw)}" lengthAdjust="spacingAndGlyphs">${esc(l.text)}</text>`);
      top += LINE_H(l.font);
    }
  }
  out.push('</g>');
  return out.join('');
}

/** A callout line's prefix symbol (the friendly frame / a note's tone glyph), left of its text. */
function prefixSvg(L: MapLabel): string {
  const out: string[] = [];
  let top = L.placed.box.z0;
  for (const l of L.lines) {
    const cz = top + LINE_H(l.font) / 2 - l.font.size * 0.08, x0 = L.placed.box.x0;
    if (l.prefix === 'cp') out.push(`<g transform="translate(${n(x0 + 6.5)} ${n(cz)})"><rect x="-6.5" y="-4" width="13" height="8" fill="${PAPER}" fill-opacity="0.85" stroke="${BLUE}" stroke-width="1.1"/><path d="M-6.5 -4 L6.5 4 M6.5 -4 L-6.5 4" stroke="${BLUE}" stroke-width="0.7"/></g>`);
    else if (l.prefix) out.push(`<g transform="translate(${n(x0 + 3.2)} ${n(cz)})">${toneGlyph(l.prefix, l.fill)}</g>`);
    top += LINE_H(l.font);
  }
  return out.join('');
}

/** The full overlay sheet (an <svg> string; its viewBox is the sheet box in world metres). */
export function renderPlanningSvg(m: PlanningMap): string {
  const B = sheetBox(m), E = m.frame ?? m.extent, out: string[] = []; // (v3, lane MAP: the frame; v1 / v2: the extent)
  const Lay = layoutPlanningLabels(m), S = Lay.stats;
  // (no xmlns: the sheet is parsed as inline HTML, where <svg> is in the SVG namespace already — and the release packager rejects URL
  // literals in the bundle)
  out.push(`<svg class="spm-svg" viewBox="${n(B.x)} ${n(B.y)} ${n(B.w)} ${n(B.h)}" width="${n(B.w)}" height="${n(B.h)}" font-family="'Arial Narrow', 'Roboto Condensed', Arial, sans-serif"`
    + ` data-labels="${S.labels}" data-label-displaced="${S.displaced}" data-label-leaders="${S.leaders}" data-label-fallback="${S.fallback}" data-label-crossed="${S.crossed}" data-label-overlap="${S.overlap}" data-street-skipped="${S.streetSkipped}">`);
  out.push(`<defs>${fogPattern()}`
    + `<pattern id="spm-block" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><path d="M0 0 V5" stroke="${RED}" stroke-width="1.2"/></pattern>`
    + `<pattern id="spm-gutted" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0 V4" stroke="${PENCIL}" stroke-width="0.6" stroke-opacity="0.7"/></pattern></defs>`);
  // grid squares + references in the margin
  const G = m.grid;
  out.push(`<g class="spm-grid" stroke="${BLUE}" stroke-width="0.7" stroke-opacity="0.75">`);
  for (const x of G.xs) out.push(`<line x1="${n(x)}" y1="${n(E.z0)}" x2="${n(x)}" y2="${n(E.z1)}"/>`);
  for (const z of G.zs) out.push(`<line x1="${n(E.x0)}" y1="${n(z)}" x2="${n(E.x1)}" y2="${n(z)}"/>`);
  out.push('</g><g class="spm-gridref" fill="' + BLUE + '" font-size="9" text-anchor="middle" font-weight="700">');
  G.cols.forEach((c, i) => { const x = (G.xs[i] + G.xs[i + 1]) / 2; out.push(`<text x="${n(x)}" y="${n(E.z0 - 8)}">${c}</text><text x="${n(x)}" y="${n(E.z1 + 18)}">${c}</text>`); });
  G.rows.forEach((r, i) => { const z = (G.zs[i] + G.zs[i + 1]) / 2 + 3; out.push(`<text x="${n(E.x0 - 14)}" y="${n(z)}">${r}</text><text x="${n(E.x1 + 14)}" y="${n(z)}">${r}</text>`); });
  out.push('</g>');
  // streets (carriageways), blocks, buildings (lighter on unexplored ground)
  out.push(`<g class="spm-streets">`);
  for (const s of m.streets) {
    const h = s.width / 2, r = {x0: Math.min(s.ax, s.bx) - h, z0: Math.min(s.az, s.bz) - h, x1: Math.max(s.ax, s.bx) + h, z1: Math.max(s.az, s.bz) + h};
    out.push(rect(r, `fill="#f3ecd9" fill-opacity="0.55" stroke="#776d58" stroke-width="0.5"`));
    if (s.rank === 'avenue') out.push(`<line x1="${n(s.ax)}" y1="${n(s.az)}" x2="${n(s.bx)}" y2="${n(s.bz)}" stroke="#776d58" stroke-width="0.6" stroke-dasharray="4 3"/>`);
  }
  out.push('</g><g class="spm-blocks">');
  for (const b of m.blocks) out.push(rect(b.rect, `fill="none" stroke="#6d6450" stroke-width="${b.core ? 0.9 : 0.5}"`));
  if (m.base) out.push(basePlotsSvg(m.base)); // (v3: the compound's open zones, dashed plots under its buildings)
  for (const b of m.buildings) {
    const fill = b.condition === 'collapsed' ? 'none' : b.condition === 'gutted' ? 'url(#spm-gutted)' : '#bdb091';
    const op = (b.condition === 'damaged' ? 0.45 : 0.6) * (b.explored || b.entered ? 1 : MAP_FOG.building / 0.6);
    out.push(rect(b.rect, `class="spm-bldg" data-building="${b.id}" fill="${fill}" fill-opacity="${n2(op)}" stroke="${b.destination ? INK : '#7b725d'}" stroke-width="${b.destination ? 1.1 : 0.5}"${b.condition === 'collapsed' ? ' stroke-dasharray="2 2"' : ''}`));
  }
  out.push('</g>');
  if (m.base) out.push(baseWorksSvg(m.base)); // (v3: the fence runs, the gate, the towers, the helipad's H)
  // core (area of operations) outline
  out.push(rect(m.core, `fill="none" stroke="${BLUE}" stroke-width="1.6" stroke-dasharray="9 5"`));
  out.push(`<text x="${n(m.core.x0 + 3)}" y="${n(m.core.z0 - 3)}" font-size="${MAP_FONT.core.size}" fill="${BLUE}" font-weight="700" ${HALO}>AO CORE</text>`);
  // the checkpoint compound + tent at the real place (its frame, name and notes are the callout beside it)
  const cp = m.markers.find(k => k.kind === 'checkpoint');
  out.push(`<g class="spm-cp"${cp ? ` data-marker="${cp.id}" data-at="${n(cp.x)},${n(cp.z)}"` : ''}>${rect(m.checkpoint.rect, `fill="none" stroke="${BLUE}" stroke-width="1.2"`)}${rect(m.checkpoint.tent, `fill="${BLUE}" fill-opacity="0.18" stroke="${BLUE}" stroke-width="0.8"`)}</g>`);
  // fog (unexplored ground): the wash + sparse hatch, and its edge against explored ground
  const F = m.fog;
  out.push(`<g class="spm-fog" fill="url(#spm-fog)" shape-rendering="crispEdges">`);
  for (const [r, c0, c1] of F.runs) out.push(`<rect x="${n(F.x0 + c0 * F.cell)}" y="${n(F.z0 + r * F.cell)}" width="${n((c1 - c0 + 1) * F.cell)}" height="${n(F.cell)}"/>`);
  out.push('</g>');
  const edges = fogEdges(F).map(([x0, z0, x1, z1]) => {
    const c = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
    return `M${n(c(x0, E.x0, E.x1))} ${n(c(z0, E.z0, E.z1))}L${n(c(x1, E.x0, E.x1))} ${n(c(z1, E.z0, E.z1))}`;
  });
  if (edges.length) out.push(`<path class="spm-fog-edge" d="${edges.join('')}" fill="none" stroke="${MAP_FOG.edge}" stroke-width="${MAP_FOG.edgeWidth}" stroke-opacity="${MAP_FOG.edgeOpacity}" stroke-dasharray="${MAP_FOG.edgeDash}"/>`);
  // (v3, lane MAP) the district's outline: plain margin paper beyond it (white in the multiply blend: the paper itself), its neat line
  if (m.frame && m.outline) out.push(outlineSvg(maskFrame(m.frame, m.fog), m.outline));
  // street names (over the fog: the city plan is printed), placed
  out.push(`<g class="spm-street-names" ${HALO}>`);
  for (const L of Lay.labels) if (L.kind === 'street' || L.kind === 'zone') out.push(labelSvg(L)); // (v3: + the base's zones, named in place)
  out.push('</g>');
  // leaders (under the symbols and text): a thin line from the text to its symbol; a point label (no symbol) gets a dot at its point
  out.push('<g class="spm-leaders" fill="none" stroke-width="0.45" stroke-opacity="0.85">');
  for (const L of Lay.labels) {
    const l = L.placed.leader;
    if (!l) continue;
    out.push(`<path d="M${n(l[0])} ${n(l[1])}L${n(l[2])} ${n(l[3])}" stroke="${L.colour}"/>`);
    if (L.kind === 'report' || L.kind === 'street' || L.kind === 'zone') out.push(`<circle cx="${n(l[2])}" cy="${n(l[3])}" r="0.9" fill="${L.colour}" stroke="none"/>`);
  }
  out.push('</g>');
  // symbols at their real places (the live arrows last, on top)
  out.push('<g class="spm-markers">');
  for (const ic of Lay.icons) if (ic.kind !== 'truck' && ic.kind !== 'player') out.push(iconSvg(m.markers.find(k => k.id === ic.id)!, ic, m.base));
  for (const ic of Lay.icons) if (ic.kind === 'truck' || ic.kind === 'player') out.push(iconSvg(m.markers.find(k => k.id === ic.id)!, ic, m.base));
  out.push('</g>');
  // the placed text (callout prefixes first)
  out.push(`<g class="spm-labels" ${HALO}>`);
  for (const L of Lay.labels) if (L.kind !== 'street' && L.kind !== 'zone') { if (L.lines.some(l => l.prefix)) out.push(`<g class="spm-callout-icons" stroke="none">${prefixSvg(L)}</g>`); out.push(labelSvg(L)); }
  out.push('</g>');
  // title band, legend, scale, north
  // (the subline ends at the sheet's right edge, over the key, clear of a long district name; both pinned to their estimated width)
  const sub = `CHECKPOINT COPY · GRID SQUARES = 1 BLOCK · EXPLORED ${Math.round(m.explored * 100)} %`;
  out.push(`<text x="${n(E.x0)}" y="${n(E.z0 - SHEET.margin - 10)}" font-size="${MAP_FONT.title.size}" font-weight="700" fill="${INK}" letter-spacing="${MAP_FONT.title.track}" textLength="${n(textWidth(TITLE(m), MAP_FONT.title))}" lengthAdjust="spacingAndGlyphs">${esc(TITLE(m))}</text>`);
  out.push(`<text x="${n(B.x + B.w - SHEET.margin / 2)}" y="${n(E.z0 - SHEET.margin - 10)}" font-size="${MAP_FONT.sub.size}" fill="${PENCIL}" text-anchor="end" textLength="${n(textWidth(sub, MAP_FONT.sub))}" lengthAdjust="spacingAndGlyphs">${sub}</text>`);
  out.push(legendSvg(E.x1 + SHEET.margin + 6, E.z0, m));
  out.push('</svg>');
  return out.join('');
}

const n2 = (v: number) => (Math.round(v * 100) / 100).toString();

// --- (v3, lane MAP) the Military Base layer ---------------------------------------------------------------------------------------

/** The breach symbol's chevrons (pointing up = north before the rotation into the compound). */
const BREACH_CHEVRONS = `<path d="M-2 0.8 L0 -1.2 L2 0.8 M-2 2.6 L0 0.6 L2 2.6" fill="none" stroke="${BLUE}" stroke-width="0.8" stroke-linejoin="round"/>`;
/** The helipad's H circle (m). */
const HELI_R = 7;

/** The base layer's symbols at their real places (the vehicle gate across its opening, the watchtowers, the helipad's H): their boxes. */
export function baseSymbols(b: MapBase): {id: string; box: LBox}[] {
  const g = b.gate, along = g.side === 'N' || g.side === 'S';
  const out = [{id: 'gate', box: along ? boxAt(g.x, g.z, g.width + 2.4, 4) : boxAt(g.x, g.z, 4, g.width + 2.4)}];
  b.towers.forEach((r, k) => out.push({id: `tower-${k}`, box: {x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1}}));
  if (b.helipad) out.push({id: 'helipad', box: boxAt(b.helipad.x, b.helipad.z, HELI_R * 2 + 1, HELI_R * 2 + 1)});
  return out;
}

/** The compound's open zones as dashed pencil plots (under its buildings, like the blocks). */
function basePlotsSvg(b: MapBase): string {
  const S = MAP_BASE_STYLE;
  return `<g class="spm-base-plots" fill="none" stroke="${S.plot}" stroke-width="0.5" stroke-dasharray="${S.plotDash}">${b.zones.map(z => rect(z.rect, `data-zone="${esc(z.id)}"`)).join('')}</g>`;
}

/** The fence runs (HESCO: a heavy double line; chain-link: a light line with ticks), the vehicle gate, the towers, the helipad's H. */
function baseWorksSvg(b: MapBase): string {
  const S = MAP_BASE_STYLE, hesco: string[] = [], chain: string[] = [], ticks: string[] = [];
  for (const r of b.runs) {
    const seg = `M${n(r.x0)} ${n(r.z0)}L${n(r.x1)} ${n(r.z1)}`;
    if (r.kind === 'chain') {
      chain.push(seg);
      const len = Math.hypot(r.x1 - r.x0, r.z1 - r.z0), ux = (r.x1 - r.x0) / (len || 1), uz = (r.z1 - r.z0) / (len || 1);
      for (let t = S.tick / 2; t < len; t += S.tick) { const x = r.x0 + ux * t, z = r.z0 + uz * t; ticks.push(`M${n(x - 0.9)} ${n(z - 0.9)}L${n(x + 0.9)} ${n(z + 0.9)}M${n(x + 0.9)} ${n(z - 0.9)}L${n(x - 0.9)} ${n(z + 0.9)}`); }
    } else hesco.push(seg);
  }
  const out = [`<g class="spm-base-works" data-base="${esc(b.name)}">`];
  if (hesco.length) out.push(`<path class="spm-fence-hesco" d="${hesco.join('')}" fill="none" stroke="${INK}" stroke-width="${S.hesco}"/><path d="${hesco.join('')}" fill="none" stroke="${PAPER}" stroke-width="${S.hescoCore}"/>`);
  if (chain.length) out.push(`<path class="spm-fence-chain" d="${chain.join('')}" fill="none" stroke="${INK}" stroke-width="${S.chain}"/><path d="${ticks.join('')}" fill="none" stroke="${INK}" stroke-width="0.45"/>`);
  // the vehicle gate: its posts at the opening's ends and the dashed boom across it
  const g = b.gate, along = g.side === 'N' || g.side === 'S', h = g.width / 2;
  const [ax, az, bx, bz] = along ? [g.x - h, g.z, g.x + h, g.z] : [g.x, g.z - h, g.x, g.z + h];
  out.push(`<g class="spm-gate" data-at="${n(g.x)},${n(g.z)}"><path d="M${n(ax)} ${n(az)}L${n(bx)} ${n(bz)}" stroke="${INK}" stroke-width="0.9" stroke-dasharray="2 1.4"/>`
    + `${rect(boxAt(ax, az, 1.6, 1.6), `fill="${INK}"`)}${rect(boxAt(bx, bz, 1.6, 1.6), `fill="${INK}"`)}</g>`);
  for (const r of b.towers) {
    const c = {x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2};
    out.push(`<g class="spm-tower">${rect(r, `fill="${PAPER}" fill-opacity="0.85" stroke="${INK}" stroke-width="0.7"`)}${rect(boxAt(c.x, c.z, 2.2, 2.2), `fill="${INK}" fill-opacity="0.75"`)}</g>`);
  }
  if (b.helipad) {
    const p = b.helipad;
    out.push(`<g class="spm-helipad" transform="translate(${n(p.x)} ${n(p.z)})"><circle r="${HELI_R}" fill="none" stroke="${INK}" stroke-width="0.8"/><path d="M-2.6 -3.6 V3.6 M2.6 -3.6 V3.6 M-2.6 0 H2.6" fill="none" stroke="${INK}" stroke-width="1.2"/></g>`);
  }
  out.push('</g>');
  return out.join('');
}

/** (v3) The area the margin paper covers: the frame, and the fog grid's last part-cells past its far edges (whole 8 m cells). */
function maskFrame(f: SRect, F: PlanningMap['fog']): SRect {
  return {x0: Math.min(f.x0, F.x0), z0: Math.min(f.z0, F.z0), x1: Math.max(f.x1, F.x0 + F.w * F.cell), z1: Math.max(f.z1, F.z0 + F.h * F.cell)};
}

/** The sheet beyond the district's outline as plain margin paper, and the outline's neat line. */
function outlineSvg(frame: SRect, outline: readonly SRect[]): string {
  const S = MAP_BASE_STYLE, sh = outlineShape(frame, outline);
  return `<g class="spm-outside" fill="#ffffff" stroke="none" shape-rendering="crispEdges">${sh.outside.map(r => rect(r, '')).join('')}</g>`
    + `<path class="spm-outline" d="${sh.edges.map(([x0, z0, x1, z1]) => `M${n(x0)} ${n(z0)}L${n(x1)} ${n(z1)}`).join('')}" fill="none" stroke="${S.outline}" stroke-width="${S.outlineWidth}" stroke-opacity="${S.outlineOpacity}"/>`;
}

/** A marker's symbol (no text: the labels are placed separately). `data-at` = the marker's real point (the model's). */
function iconSvg(mk: MapMarker, ic: MapIcon, base?: MapBase): string {
  const t = `translate(${n(ic.x)} ${n(ic.z)})`, at = `data-marker="${esc(mk.id)}" data-at="${n(mk.x)},${n(mk.z)}"`;
  switch (mk.kind) {
    case 'destination': case 'depot': {
      const entered = mk.entered ? `<path d="M5.6 -6.6 l1.4 1.6 l3 -3.4" fill="none" stroke="${GREEN}" stroke-width="1.1"/>` : '';
      return `<g class="spm-dest" ${at} data-ref="building:${mk.ref.type === 'building' ? mk.ref.id : ''}" transform="${t}"><rect x="-6" y="-4.5" width="12" height="9" fill="${PAPER}" fill-opacity="0.85" stroke="${INK}" stroke-width="0.9"/>${glyph(mk.symbol)}${entered}</g>`;
    }
    case 'portal':
      return `<g class="spm-portal" ${at} transform="${t}"><circle r="4" fill="${PAPER}" stroke="${BLUE}" stroke-width="1"/><path d="M0 -2.4 v4.4 M-2 0.4 l2 2 l2 -2" fill="none" stroke="${BLUE}" stroke-width="0.9"/></g>`;
    case 'blocked':
      return `<g class="spm-blocked" ${at} transform="${t}"><rect x="-5" y="-5" width="10" height="10" fill="url(#spm-block)" stroke="${RED}" stroke-width="0.9"/><path d="M-5 -5 L5 5 M5 -5 L-5 5" stroke="${RED}" stroke-width="1.3"/></g>`;
    case 'note': {
      const c = MAP_TONE_COLOUR[mk.tone ?? 'info'] ?? RED, d = Math.hypot(ic.x - mk.x, ic.z - mk.z);
      // (a glyph set further than one step beside its point keeps a pencil tick back to it)
      const tick = d > 12 ? `<path d="M0 0 L${n(mk.x - ic.x)} ${n(mk.z - ic.z)}" stroke="${c}" stroke-width="0.4" stroke-opacity="0.7"/>` : '';
      return `<g class="spm-note" ${at} transform="${t}">${tick}${toneGlyph(mk.symbol, c)}</g>`;
    }
    case 'truck': {
      const deg = headingDeg(mk.yaw ?? 0);
      return `<g class="spm-truck" ${at} transform="${t}"><g transform="rotate(${n(deg)})"><rect x="-2.6" y="-4.4" width="5.2" height="8.8" rx="1" fill="${BLUE}" fill-opacity="0.85"/><path d="M0 -9 L2.4 -5.4 H-2.4 Z" fill="${BLUE}"/></g></g>`;
    }
    case 'player': {
      const deg = headingDeg(mk.yaw ?? 0);
      return `<g class="spm-player" ${at} transform="${t}"><circle r="4.2" fill="none" stroke="${RED}" stroke-width="1.1"/><g transform="rotate(${n(deg)})"><path d="M0 -9 L3 -2 L0 -3.6 L-3 -2 Z" fill="${RED}"/></g></g>`;
    }
    case 'breach': { // (v3) an on-foot gap in the fence: blue chevrons through it, pointing into the compound
      const side = base?.breaches[Number(mk.id.slice(2))]?.side ?? 'S', deg = {N: 180, S: 0, E: 270, W: 90}[side];
      return `<g class="spm-breach" ${at} transform="${t}"><circle r="3.6" fill="${PAPER}" fill-opacity="0.9" stroke="${BLUE}" stroke-width="0.8"/><g transform="rotate(${deg})">${BREACH_CHEVRONS}</g></g>`;
    }
    default: return '';
  }
}

function legendSvg(x: number, y: number, m: PlanningMap): string {
  const rows: [string, string][] = [
    ['store', 'Store'], ['centre', 'Shopping centre'], ['office', 'Offices'], ['depot', 'Rail depot'], ['civic', 'Civic'], ['industrial', 'Industrial'],
  ];
  const out: string[] = [`<g class="spm-legend" transform="translate(${n(x)} ${n(y)})"><text x="0" y="0" font-size="8" font-weight="700" fill="${INK}">KEY</text>`];
  let yy = 12;
  for (const [k, label] of rows) {
    out.push(`<g transform="translate(7 ${yy})"><rect x="-6" y="-4.5" width="12" height="9" fill="none" stroke="${INK}" stroke-width="0.8"/>${glyph(k)}</g><text x="18" y="${yy + 2.5}" font-size="6" fill="${INK}">${label}</text>`);
    yy += 13;
  }
  const tones: [string, string][] = [['hazard', 'Hazard'], ['enemy', 'Hostiles'], ['supply', 'Supplies'], ['route', 'Route / blocked'], ['info', 'Info']];
  for (const [k, label] of tones) { out.push(`<g transform="translate(7 ${yy})">${toneGlyph(k, MAP_TONE_COLOUR[k])}</g><text x="18" y="${yy + 2.5}" font-size="6" fill="${INK}">${label}</text>`); yy += 11; }
  // (the sheet's own fog: the same pattern, its edge drawn round the swatch)
  out.push(`<g class="spm-legend-fog" transform="translate(7 ${yy})"><rect x="-6" y="-4" width="12" height="8" fill="url(#spm-fog)" stroke="${MAP_FOG.edge}" stroke-width="${MAP_FOG.edgeWidth}" stroke-opacity="${MAP_FOG.edgeOpacity}" stroke-dasharray="${MAP_FOG.edgeDash}"/></g><text x="18" y="${yy + 2.5}" font-size="6" fill="${INK}">Not yet explored</text>`);
  yy += 13;
  out.push(`<g transform="translate(7 ${yy})"><rect x="-6" y="-4" width="12" height="8" fill="url(#spm-block)" stroke="${RED}" stroke-width="0.8"/></g><text x="18" y="${yy + 2.5}" font-size="6" fill="${INK}">Blocked span</text>`);
  // (v3, lane MAP) the Military Base's symbols
  if (m.base) {
    yy += 13;
    const S = MAP_BASE_STYLE, row = (sym: string, label: string, step = 11) => { out.push(`<g transform="translate(7 ${yy})">${sym}</g><text x="18" y="${yy + 2.5}" font-size="6" fill="${INK}">${label}</text>`); yy += step; };
    out.push(`<g class="spm-legend-base">`);
    row(`<rect x="-6" y="-4.5" width="12" height="9" fill="none" stroke="${INK}" stroke-width="0.8"/>${glyph('military')}`, 'Military base building', 13);
    row(`<path d="M-6 0 H6" stroke="${INK}" stroke-width="${S.hesco}"/><path d="M-6 0 H6" stroke="${PAPER}" stroke-width="${S.hescoCore}"/>`, 'HESCO wall');
    row(`<path d="M-6 0 H6" stroke="${INK}" stroke-width="${S.chain}"/><path d="M-0.9 -0.9 L0.9 0.9 M0.9 -0.9 L-0.9 0.9" stroke="${INK}" stroke-width="0.45"/>`, 'Chain-link fence');
    row(`<path d="M-5 0 H5" stroke="${INK}" stroke-width="0.9" stroke-dasharray="2 1.4"/><rect x="-5.8" y="-0.8" width="1.6" height="1.6" fill="${INK}"/><rect x="4.2" y="-0.8" width="1.6" height="1.6" fill="${INK}"/>`, 'Vehicle gate');
    row(`<circle r="3.6" fill="${PAPER}" stroke="${BLUE}" stroke-width="0.8"/>${BREACH_CHEVRONS}`, 'Fence breach (on foot)');
    row(`<rect x="-3.2" y="-3.2" width="6.4" height="6.4" fill="none" stroke="${INK}" stroke-width="0.7"/><rect x="-1.1" y="-1.1" width="2.2" height="2.2" fill="${INK}" fill-opacity="0.75"/>`, 'Watchtower');
    row(`<path d="M-6 3 V-3 H6" fill="none" stroke="${S.outline}" stroke-width="${S.outlineWidth}"/>`, 'District edge (fog beyond)', 2);
    out.push('</g>');
  }
  yy += 22;
  // scale bar (100 m) + north arrow
  out.push(`<g transform="translate(0 ${yy})"><path d="M0 0 h100 M0 -3 v6 M50 -2 v4 M100 -3 v6" stroke="${INK}" stroke-width="0.9"/><text x="0" y="11" font-size="6" fill="${INK}">0</text><text x="100" y="11" font-size="6" fill="${INK}" text-anchor="end">100 m</text></g>`);
  yy += 34;
  out.push(`<g transform="translate(20 ${yy})"><path d="M0 -14 L5 4 L0 0 L-5 4 Z" fill="${INK}"/><text x="0" y="14" font-size="8" text-anchor="middle" font-weight="700" fill="${INK}">N</text></g>`);
  out.push(`<text x="0" y="${yy + 34}" font-size="5.4" fill="${PENCIL}">${esc(m.name)} · local area only</text></g>`);
  return out.join('');
}

// --- the table-top canvas ------------------------------------------------------------------------------------------------------

/** The 2D context calls the table-top drawing uses (CanvasRenderingContext2D satisfies it; tests use a recording fake). */
export interface MapCtx {
  fillStyle: string | unknown; strokeStyle: string | unknown; lineWidth: number; font: string; textAlign: string; globalAlpha: number;
  save(): void; restore(): void; setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  fillRect(x: number, y: number, w: number, h: number): void; strokeRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void; moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; closePath(): void; fill(): void; stroke(): void;
  arc(x: number, y: number, r: number, a0: number, a1: number): void;
  /** (maxWidth: the label placer's width for the line — the canvas squeezes a wider font into it) */
  fillText(s: string, x: number, y: number, maxWidth?: number): void;
}

/**
 * The same planning map, simplified, on a `px` x `px` canvas (the map table's top). The district's extent is fitted into the square with
 * a small margin; text is limited to the destination names, the grid references and the YOU / TRUCK tags (legible from the table).
 */
export function drawPlanningCanvas(ctx: MapCtx, m: PlanningMap, px: number): {scale: number; labels: LabelStats} {
  // (v3, lane MAP: the frame — the city and its Military Base — fitted and centred; v1 / v2: the extent, exactly as before)
  const E = m.frame ?? m.extent, pad = px * 0.05, s = (px - pad * 2) / Math.max(E.x1 - E.x0, E.z1 - E.z0);
  const ox = m.frame ? (px - pad * 2 - (E.x1 - E.x0) * s) / 2 : 0, oy = m.frame ? (px - pad * 2 - (E.z1 - E.z0) * s) / 2 : 0;
  const X = (x: number) => pad + ox + (x - E.x0) * s, Y = (z: number) => pad + oy + (z - E.z0) * s;
  const R = (r: SRect, mode: 'fill' | 'stroke') => (mode === 'fill' ? ctx.fillRect(X(r.x0), Y(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s) : ctx.strokeRect(X(r.x0), Y(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, px, px);
  // streets, blocks, buildings
  ctx.fillStyle = '#f4eedc';
  for (const st of m.streets) { const h = st.width / 2; R({x0: Math.min(st.ax, st.bx) - h, z0: Math.min(st.az, st.bz) - h, x1: Math.max(st.ax, st.bx) + h, z1: Math.max(st.az, st.bz) + h}, 'fill'); }
  ctx.strokeStyle = '#6d6450';
  ctx.lineWidth = Math.max(1, px / 900);
  for (const b of m.blocks) R(b.rect, 'stroke');
  for (const b of m.buildings) {
    ctx.fillStyle = b.condition === 'collapsed' ? '#d7ccb0' : b.condition === 'gutted' ? '#c9bda0' : '#b9ab8a';
    R(b.rect, 'fill');
    if (b.destination) { ctx.strokeStyle = INK; R(b.rect, 'stroke'); ctx.strokeStyle = '#6d6450'; }
  }
  // (v3) the base's fence runs (the HESCO front heavier) and its towers
  if (m.base) {
    ctx.strokeStyle = INK;
    for (const kind of ['hesco', 'chain'] as const) {
      ctx.lineWidth = kind === 'hesco' ? Math.max(2, MAP_BASE_STYLE.hesco * s) : Math.max(1, MAP_BASE_STYLE.chain * s);
      ctx.beginPath();
      for (const q of m.base.runs) if ((q.kind === 'chain') === (kind === 'chain')) { ctx.moveTo(X(q.x0), Y(q.z0)); ctx.lineTo(X(q.x1), Y(q.z1)); }
      ctx.stroke();
    }
    ctx.fillStyle = INK;
    for (const q of m.base.towers) R(q, 'fill');
  }
  // grid
  ctx.strokeStyle = BLUE;
  ctx.globalAlpha = 0.6;
  for (const x of m.grid.xs) { ctx.beginPath(); ctx.moveTo(X(x), Y(E.z0)); ctx.lineTo(X(x), Y(E.z1)); ctx.stroke(); }
  for (const z of m.grid.zs) { ctx.beginPath(); ctx.moveTo(X(E.x0), Y(z)); ctx.lineTo(X(E.x1), Y(z)); ctx.stroke(); }
  // fog: the overlay's wash, sparse hatch (the same 45-degree lines: x + z = sqrt2 (S/2 + kS)) and dashed edge against explored ground
  const F = m.fog, FG = MAP_FOG, step = FG.spacing * Math.SQRT2, off = step / 2;
  ctx.globalAlpha = FG.washOpacity;
  ctx.fillStyle = FG.wash;
  for (const [r, c0, c1] of F.runs) ctx.fillRect(X(F.x0 + c0 * F.cell), Y(F.z0 + r * F.cell), (c1 - c0 + 1) * F.cell * s, F.cell * s);
  ctx.globalAlpha = FG.lineOpacity;
  ctx.strokeStyle = FG.hatch;
  ctx.lineWidth = Math.max(1, FG.line * s);
  ctx.beginPath();
  for (const [r, c0, c1] of F.runs) {
    const x0 = F.x0 + c0 * F.cell, x1 = F.x0 + (c1 + 1) * F.cell, z0 = F.z0 + r * F.cell, z1 = z0 + F.cell;
    for (let c = Math.ceil((x0 + z0 - off) / step) * step + off; c <= x1 + z1; c += step) {
      const xa = Math.max(x0, c - z1), xb = Math.min(x1, c - z0);
      if (xb > xa) { ctx.moveTo(X(xa), Y(c - xa)); ctx.lineTo(X(xb), Y(c - xb)); }
    }
  }
  ctx.stroke();
  ctx.globalAlpha = FG.edgeOpacity;
  ctx.strokeStyle = FG.edge;
  ctx.lineWidth = Math.max(1, FG.edgeWidth * s);
  ctx.beginPath();
  const [on, gap] = FG.edgeDash.split(' ').map(Number);
  for (const [x0, z0, x1, z1] of fogEdges(F)) {
    const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    for (let t = 0; t < len; t += on + gap) { const t1 = Math.min(len, t + on); ctx.moveTo(X(x0 + ux * t), Y(z0 + uz * t)); ctx.lineTo(X(x0 + ux * t1), Y(z0 + uz * t1)); }
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  // (v3) the sheet beyond the district's outline is plain paper, the outline its neat line
  if (m.frame && m.outline) {
    const sh = outlineShape(maskFrame(m.frame, m.fog), m.outline);
    ctx.fillStyle = PAPER;
    for (const q of sh.outside) R(q, 'fill');
    ctx.strokeStyle = MAP_BASE_STYLE.outline;
    ctx.lineWidth = Math.max(1.5, px / 600);
    ctx.beginPath();
    for (const [x0, z0, x1, z1] of sh.edges) { ctx.moveTo(X(x0), Y(z0)); ctx.lineTo(X(x1), Y(z1)); }
    ctx.stroke();
  }
  // core + checkpoint
  ctx.strokeStyle = BLUE;
  ctx.lineWidth = Math.max(1.5, px / 400);
  R(m.core, 'stroke');
  R(m.checkpoint.rect, 'stroke');
  // markers: the symbols at their real places, then their labels placed clear of every symbol and of each other (the overlay's placer
  // in canvas pixels; lane MAP): YOU, TRUCK, then the destination names (two lines when long), a leader when one stands off its frame
  const fs = Math.max(9, Math.round(px / 64)), r = Math.max(3, px / 110), font: FontSpec = {size: fs, bold: true};
  const obstacles: Obstacle[] = [], reqs: LabelReq[] = [], texts = new Map<string, {lines: string[]; fill: string}>();
  for (const mk of m.markers) {
    const x = X(mk.x), y = Y(mk.z);
    if (mk.kind === 'destination' || mk.kind === 'depot') {
      ctx.fillStyle = PAPER; ctx.fillRect(x - r * 1.4, y - r, r * 2.8, r * 2); ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, px / 700); ctx.strokeRect(x - r * 1.4, y - r, r * 2.8, r * 2);
      obstacles.push({box: {x0: x - r * 1.4, z0: y - r, x1: x + r * 1.4, z1: y + r}, tag: 'icon'});
    } else if (mk.kind === 'blocked' || mk.kind === 'note') { // (the table copy keeps the overlay's text reports off: too small to read there)
      ctx.strokeStyle = MAP_TONE_COLOUR[mk.tone ?? 'info'] ?? RED; ctx.lineWidth = Math.max(1.5, px / 500);
      ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke();
      obstacles.push({box: boxAt(x, y, r * 2, r * 2), tag: 'icon'});
    } else if (mk.kind === 'checkpoint' || mk.kind === 'portal') {
      ctx.strokeStyle = BLUE; ctx.lineWidth = Math.max(1.5, px / 500); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      obstacles.push({box: boxAt(x, y, r * 2, r * 2), tag: 'icon'});
    } else if (mk.kind === 'breach') { // (v3) an on-foot gap in the fence: a blue ring on the fence line
      ctx.strokeStyle = BLUE; ctx.lineWidth = Math.max(1.5, px / 500); ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, Math.PI * 2); ctx.stroke();
      obstacles.push({box: boxAt(x, y, r * 1.6, r * 1.6), tag: 'icon'});
    }
  }
  for (const kind of ['player', 'truck'] as const) { // (the live arrows on top; YOU's label first)
    const mk = m.markers.find(k => k.kind === kind);
    if (!mk) continue;
    const x = X(mk.x), y = Y(mk.z), c = kind === 'truck' ? BLUE : RED, fx = -Math.sin(mk.yaw ?? 0), fz = -Math.cos(mk.yaw ?? 0), L = r * 2.4;
    const pts: [number, number][] = [[x + fx * L, y + fz * L], [x - fz * r, y + fx * r], [x + fz * r, y - fx * r]];
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(pts[1][0], pts[1][1]); ctx.lineTo(pts[2][0], pts[2][1]); ctx.closePath(); ctx.fill();
    const box = {x0: Math.min(...pts.map(p => p[0])) - 1, z0: Math.min(...pts.map(p => p[1])) - 1, x1: Math.max(...pts.map(p => p[0])) + 1, z1: Math.max(...pts.map(p => p[1])) + 1};
    obstacles.push({box, tag: 'icon'});
    const t = mk.label.toUpperCase();
    texts.set(mk.id, {lines: [t], fill: c});
    reqs.push({id: mk.id, ax: x, az: y, anchor: box, w: textWidth(t, font), h: fs * LINE.lead, dirs: ['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW']});
  }
  // (v3) the city's names keep to the city's extent (as on a v2 sheet); then the base's name and its buildings' names over the frame
  const E0 = m.extent, cityB: Pick<LabelReq, 'bounds'> = m.frame ? {bounds: {x0: X(E0.x0), z0: Y(E0.z0), x1: X(E0.x1), z1: Y(E0.z1)}} : {};
  const fonts = new Map<string, FontSpec>();
  const destName = (mk: MapMarker, extra: Pick<LabelReq, 'bounds'>) => {
    const lines = wrapText(mk.label, MAP_WRAP.name), x = X(mk.x), y = Y(mk.z);
    texts.set(mk.id, {lines, fill: INK});
    reqs.push({id: mk.id, ax: x, az: y, anchor: {x0: x - r * 1.4, z0: y - r, x1: x + r * 1.4, z1: y + r}, w: Math.max(...lines.map(l => textWidth(l, font))), h: lines.length * fs * LINE.lead, dirs: ['S', 'N', 'E', 'W', 'SE', 'SW', 'NE', 'NW'], ...extra});
  };
  for (const mk of m.markers) if ((mk.kind === 'destination' || mk.kind === 'depot') && !mk.base) destName(mk, cityB);
  if (m.base) {
    const bm = m.markers.find(k => k.kind === 'base'), Bs = m.base;
    if (bm) {
      const bf: FontSpec = {size: Math.round(fs * 1.15), bold: true}, t = bm.label.toUpperCase(), F0 = Bs.fence, ns = Bs.side === 'N' || Bs.side === 'S';
      fonts.set(bm.id, bf);
      texts.set(bm.id, {lines: [t], fill: MAP_BASE_STYLE.name});
      const dirs: LabelDir[] = ns ? [Bs.side, 'W', 'E'] : ['N', 'S', Bs.side];
      for (const d of ['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW'] as const) if (!dirs.includes(d)) dirs.push(d);
      reqs.push({id: bm.id, ax: X(bm.x), az: Y(bm.z), anchor: {x0: X(F0.x0), z0: Y(F0.z0), x1: X(F0.x1), z1: Y(F0.z1)}, w: textWidth(t, bf), h: bf.size * LINE.lead, dirs});
    }
    // (the small copy names only what a run plans round: the armory and the motor pool where the truck loads — the full sheet has them all)
    const roleOf = new Map(Bs.buildings.map(q => [q.id, q.role]));
    for (const role of MAP_BASE_STYLE.tableRoles) for (const mk of m.markers) if (mk.kind === 'destination' && mk.base && mk.ref.type === 'building' && roleOf.get(mk.ref.id) === role) destName(mk, {});
  }
  // (v3: the names keep to the centred frame — the grid references stand in the margin round it, as on a v2 copy)
  const sheetB: LBox = m.frame ? {x0: Math.max(pad, X(E.x0)), z0: Math.max(pad, Y(E.z0)), x1: Math.min(px - pad, X(E.x1)), z1: Math.min(px - pad, Y(E.z1))} : {x0: pad, z0: pad, x1: px - pad, z1: px - pad};
  const lab = placeLabels(reqs, obstacles, sheetB, [], s);
  ctx.font = `bold ${fs}px Arial, sans-serif`;
  for (const p of lab.placed) {
    const t = texts.get(p.id)!, b = p.box, pf = fonts.get(p.id);
    if (pf) ctx.font = `bold ${pf.size}px Arial, sans-serif`;
    if (p.leader) { ctx.strokeStyle = t.fill; ctx.lineWidth = Math.max(1, px / 900); ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.moveTo(p.leader[0], p.leader[1]); ctx.lineTo(p.leader[2], p.leader[3]); ctx.stroke(); ctx.globalAlpha = 1; }
    const align = p.dir === 'E' || p.dir === 'NE' || p.dir === 'SE' ? 'left' : p.dir === 'W' || p.dir === 'NW' || p.dir === 'SW' ? 'right' : 'center';
    ctx.textAlign = align;
    ctx.fillStyle = t.fill;
    const lf = pf ?? font;
    t.lines.forEach((l, i) => ctx.fillText(l, align === 'left' ? b.x0 : align === 'right' ? b.x1 : (b.x0 + b.x1) / 2, b.z0 + lf.size * (LINE.lead * i + LINE.ascent), textWidth(l, lf)));
    if (pf) ctx.font = `bold ${fs}px Arial, sans-serif`;
  }
  ctx.textAlign = 'center';
  // grid references along the top / left
  ctx.fillStyle = BLUE;
  ctx.font = `bold ${fs}px Arial, sans-serif`;
  const top = m.frame ? Y(E.z0) - pad * 0.25 : pad * 0.75, left = m.frame ? X(E.x0) - pad * 0.5 : pad * 0.5; // (v3: along the centred frame)
  m.grid.cols.forEach((c, i) => ctx.fillText(c, X((m.grid.xs[i] + m.grid.xs[i + 1]) / 2), top));
  m.grid.rows.forEach((r, i) => ctx.fillText(r, left, Y((m.grid.zs[i] + m.grid.zs[i + 1]) / 2) + fs / 3));
  ctx.restore();
  return {scale: s, labels: lab.stats}; // (lane MAP: + the placer's figures, for the tests)
}
