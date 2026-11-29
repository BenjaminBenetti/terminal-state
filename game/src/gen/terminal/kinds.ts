// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL's own hero props — code-drawn (box parts merged per material,
// the Skyways destination path: gen/skyways/destinations/kindTypes.ts DestKindSpec `parts`, drawn by world/skywaysDestinations.ts; one
// tagged line in gen/skyways/destinations/registry.ts spreads them into PROP_DEFS / PROP_DAMAGE / PROP_PHYSICS_AUDIT / OPENABLE_AUDIT).
// Existing shape / purpose materials only: no new model, no new texture (root CLAUDE.md: processing / procedural geometry, no
// hand-painted art). Placed by gen/terminal/dress.ts.
//  - tmMeetingClock: one of the Clock Plaza's two original Meeting Clocks — a granite plinth, a dark steel column and a four-faced clock
//    head (variant 0 the gilt "east" clock, 1 the pewter "west" clock), both stopped at 5:47;
//  - tmBellFrame: the Bell Court's timber bell frame, its bronze bell and the striker lever in front (the lure: world/terminal/*);
//  - tmWaterClock: the Hill Court's stone water clock — a long basin under a stone back wall, three glass vessels stepping down with
//    their spouts, the float rod and the dial;
//  - tmStoneLantern, tmGardenRock, tmBambooScreen, tmTsukubai: the Stone Garden (a stone lantern, a rock group, a bamboo fence panel, a
//    stone water basin with its bamboo spout);
//  - tmRaisedBed, tmTrellis, tmWindTurbine: the Roof Farm (a timber raised bed of crops by variant, a planted lattice, a small mast
//    turbine);
//  - tmRillChannel: a segment of the Rill Terrace's shallow stone water channel (low: stepped over, never a wall);
//  - tmRoofShrine: the small roof shrine of the Stone Garden — a vermilion gate before a timber shrine house on a stone base;
//  - tmDepartureBoard: a freestanding departure board (its face is the runtime's dynamic text: world/terminal/*);
//  - tmMessageBoard: the Clock Plaza's roofed timber message board (cork face, pinned notes);
//  - tmPaperLantern: a paper lantern hung on the Food Alley's wire (variant 0 red, 1 white).
// Affordances (root CLAUDE.md "Props — core design rules"): none reads as storage (rule 1: no door, lid or drawer — the shrine house is a
// sealed altar box with no opening, the water clock's works are behind its stone); all are anchored / built-in / too heavy or hung
// (rule 3, the reasons below); nothing loose is baked in (rule 4: the plants are the beds' planting, the notes are printed on the
// board); scale (rule 5): TERMINAL_KIND_SCALE below.
//
// Task studio-station-city-meshy-auth-recovery-20261128-235333-01 (the user: re-work the hand-made items): every kind but the brass
// Meeting Clock (variant 0: its Meshy request is held uncertain, never re-sent) and the rill channel is now DRAWN by a Meshy T2.5 model
// from the level's own Codex conditioning image (assets/terminalProps.generated.ts; world/terminal/terminalModels.ts), fitted inside the
// collider box below. The parts here stay the code stand-in while a model file is missing, and the rill's / brass clock's drawing. The
// models bake in nothing loose either (rule 4): the bells, lever, spout and crops are their fixtures / planting.

import type {DestDrawnPart, DestKindSpec} from '../skyways/destinations/kindTypes';
import type {PartMat} from '../purposeShapes';

export const TERMINAL_KINDS = [
  'tmMeetingClock', 'tmBellFrame', 'tmWaterClock', 'tmStoneLantern', 'tmGardenRock', 'tmBambooScreen', 'tmTsukubai', 'tmRaisedBed',
  'tmTrellis', 'tmWindTurbine', 'tmRillChannel', 'tmRoofShrine', 'tmDepartureBoard', 'tmMessageBoard', 'tmPaperLantern',
] as const;
export type TerminalKind = (typeof TERMINAL_KINDS)[number];
const KIND_SET: ReadonlySet<string> = new Set(TERMINAL_KINDS);
export const isTerminalKind = (k: string): k is TerminalKind => KIND_SET.has(k);

/** The Meeting Clocks' stopped time (the hour the terminal fell silent): hour / minute hand angles, clockwise from 12 (radians). */
export const TERMINAL_CLOCK_STOP = {h: 5, m: 47} as const;
const HOUR = ((TERMINAL_CLOCK_STOP.h % 12) + TERMINAL_CLOCK_STOP.m / 60) * (Math.PI / 6), MINUTE = TERMINAL_CLOCK_STOP.m * (Math.PI / 30);

/**
 * Collider boxes (m: width x, depth z, height): what dress.ts reserves and the scale check measures. Task
 * studio-station-city-meshy-auth-recovery-20261128-235333-01: the boxes follow the Meshy models that now draw the kinds
 * (assets/terminalProps.generated.ts, fitted inside them): the bell frame 4.3 wide (its five-bell gantry; 1.3 deep for the lever's pull),
 * the stone basin 0.62 high (its bamboo spout), the roof shrine 2.45 and the departure board 2.2 high, the message board 1.35 deep (its
 * roof's eaves over head height).
 */
export const TERMINAL_KIND_SIZE: Readonly<Record<TerminalKind, {w: number; d: number; h: number}>> = {
  tmMeetingClock: {w: 1.6, d: 1.6, h: 5.4},
  tmBellFrame: {w: 4.3, d: 1.3, h: 4.2},
  tmWaterClock: {w: 3.2, d: 1.2, h: 4.6},
  tmStoneLantern: {w: 0.8, d: 0.8, h: 1.85},
  tmGardenRock: {w: 1.4, d: 1.0, h: 0.8},
  tmBambooScreen: {w: 2.0, d: 0.14, h: 1.8},
  tmTsukubai: {w: 0.9, d: 0.9, h: 0.62},
  tmRaisedBed: {w: 2.4, d: 1.0, h: 0.55},
  tmTrellis: {w: 2.0, d: 0.3, h: 2.2},
  tmWindTurbine: {w: 1.0, d: 1.0, h: 5.6},
  tmRillChannel: {w: 3.0, d: 0.6, h: 0.16},
  tmRoofShrine: {w: 2.4, d: 2.4, h: 2.45},
  tmDepartureBoard: {w: 2.6, d: 0.3, h: 2.2},
  tmMessageBoard: {w: 2.2, d: 1.35, h: 2.05},
  tmPaperLantern: {w: 0.4, d: 0.4, h: 0.72},
};

/**
 * Where a kind's code-drawn parts (the stand-in drawn only when its model file is missing: Node tests, a failed fetch) stand taller than
 * the model-sized collider above: their own height (m). Every other kind's parts stay inside its box.
 */
export const TERMINAL_CODE_PART_H: Readonly<Partial<Record<TerminalKind, number>>> = {tmRoofShrine: 3.1, tmDepartureBoard: 2.8};

type V3 = readonly [number, number, number];
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const box = (m: PartMat, s: V3, p: V3, rx?: number, ry?: number): DestDrawnPart => ({m, s, p, ...(rx ? {rx} : {}), ...(ry ? {ry} : {})});
/** `p` (prop frame) turned by `psi` about +Y (three's rotateY). */
const turn = (p: V3, psi: number): V3 => [r3(p[0] * Math.cos(psi) + p[2] * Math.sin(psi)), p[1], r3(-p[0] * Math.sin(psi) + p[2] * Math.cos(psi))];

/**
 * One clock face on the side `psi` turns the front (+Z) to: its bezel plate, the dial and the two hands at the stopped time. A hand is
 * a bar along +Y turned about X by its angle, then a quarter turn (+ psi) about Y lays it in the face's plane, clockwise as seen.
 */
function clockFace(out: DestDrawnPart[], psi: number, cy: number, off: number, dial: number, bezel: PartMat): void {
  out.push(box(bezel, [dial + 0.1, dial + 0.1, 0.03], turn([0, cy, off], psi), undefined, psi));
  out.push(box('porcelain', [dial, dial, 0.02], turn([0, cy, off + 0.02], psi), undefined, psi));
  for (const [a, len, w] of [[HOUR, dial * 0.3, 0.05], [MINUTE, dial * 0.44, 0.035]] as const) {
    const c: V3 = [Math.sin(a) * (len / 2 - 0.04), cy + Math.cos(a) * (len / 2 - 0.04), off + 0.04];
    out.push(box('black', [0.015, len, w], turn(c, psi), a, Math.PI / 2 + psi));
  }
  out.push(box('black', [0.06, 0.06, 0.02], turn([0, cy, off + 0.05], psi), undefined, psi));
}

function meetingClockParts(variant: number): DestDrawnPart[] {
  const trim: PartMat = variant === 1 ? 'steelBright' : 'paintYellow';
  const out: DestDrawnPart[] = [
    box('concrete', [1.6, 0.45, 1.6], [0, 0.225, 0]),
    box('concrete', [1.2, 0.3, 1.2], [0, 0.6, 0]),
    box('steelDark', [0.36, 3.0, 0.36], [0, 2.25, 0]),
    box(trim, [0.62, 0.18, 0.62], [0, 3.84, 0]),
    box('steelDark', [1.1, 1.1, 1.1], [0, 4.48, 0]),
    box(trim, [1.2, 0.08, 1.2], [0, 5.07, 0]),
    box(trim, [0.36, 0.2, 0.36], [0, 5.21, 0]),
    box(trim, [0.08, 0.1, 0.08], [0, 5.35, 0]),
  ];
  for (const psi of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) clockFace(out, psi, 4.48, 0.565, 0.86, trim);
  return out;
}

function bellFrameParts(): DestDrawnPart[] {
  const out: DestDrawnPart[] = [];
  for (const sx of [-1, 1]) {
    out.push(box('concrete', [0.56, 0.3, 0.56], [sx * 1.2, 0.15, 0]));
    out.push(box('wood', [0.28, 3.75, 0.28], [sx * 1.2, 2.17, 0]));
    out.push(box('wood', [0.12, 1.4, 0.12], [sx * 1.2, 0.9, 0], sx * 0.35)); // (raking braces)
  }
  out.push(box('wood', [3.0, 0.32, 0.4], [0, 3.95, 0]), box('wood', [2.6, 0.14, 0.3], [0, 3.66, 0]));
  // the bell: crown, shoulder, waist, lip (bronze-dark steel), hung on its yoke under the beam
  out.push(box('steelDark', [0.2, 0.22, 0.2], [0, 3.48, 0]), box('steelDark', [0.32, 0.16, 0.32], [0, 3.31, 0]),
    box('steelDark', [0.64, 0.26, 0.64], [0, 3.1, 0]), box('steelDark', [0.78, 0.62, 0.78], [0, 2.66, 0]),
    box('steelDark', [0.94, 0.16, 0.94], [0, 2.27, 0]));
  // the striker log on its two ropes, and the lever post in front with its red handle (the lure's control)
  out.push(box('wood', [0.5, 0.18, 0.18], [-0.78, 2.66, 0]), box('black', [0.02, 1.04, 0.02], [-0.95, 3.27, 0]),
    box('black', [0.02, 1.04, 0.02], [-0.6, 3.27, 0]));
  out.push(box('steelDark', [0.12, 1.05, 0.12], [0.7, 0.53, 0.6]), box('paintRed', [0.1, 0.1, 0.42], [0.7, 1.08, 0.48], 0.5),
    box('black', [0.02, 2.73, 0.02], [0.7, 2.45, 0.29], -0.14)); // (the pull cord up to the beam's pulley)
  return out;
}

function waterClockParts(): DestDrawnPart[] {
  const out: DestDrawnPart[] = [
    box('concrete', [3.2, 0.5, 1.2], [0, 0.25, 0]),
    box('glass', [2.96, 0.02, 0.96], [0, 0.47, 0.04]),
    box('concrete', [3.2, 4.1, 0.26], [0, 2.55, -0.47]),
    box('concrete', [3.2, 0.16, 0.42], [0, 4.52, -0.39]),
  ];
  // three glass vessels stepping down to the basin (steel rims, spouts between them)
  const vessels: V3[] = [[0.95, 3.55, -0.08], [0, 2.6, -0.08], [-0.95, 1.65, -0.08]];
  vessels.forEach(([x, y, z], k) => {
    out.push(box('glass', [0.62, 0.72, 0.5], [x, y, z]), box('steelBright', [0.68, 0.06, 0.56], [x, y + 0.39, z]),
      box('steelBright', [0.68, 0.06, 0.56], [x, y - 0.39, z]), box('steelDark', [0.06, 0.5, 0.06], [x, y - 0.66, -0.3]));
    if (k < 2) out.push(box('steelBright', [0.5, 0.06, 0.08], [x - 0.48, y - 0.3, z + 0.1]));
  });
  out.push(box('steelBright', [0.05, 0.52, 0.05], [-1.38, 0.9, 0.2])); // (the last spout into the basin)
  out.push(box('steelBright', [0.04, 0.3, 0.04], [0, 3.12, -0.2])); // the float rod from the middle vessel up to the dial
  clockFace(out, 0, 3.7, -0.34, 0.8, 'steelBright');
  out.push(box('steelDark', [0.9, 0.18, 0.03], [0.2, 0.8, -0.335]));
  return out;
}

function stoneLanternParts(): DestDrawnPart[] {
  return [
    box('concrete', [0.76, 0.16, 0.76], [0, 0.08, 0]), box('concrete', [0.5, 0.1, 0.5], [0, 0.21, 0]),
    box('concrete', [0.24, 0.62, 0.24], [0, 0.57, 0]), box('concrete', [0.58, 0.12, 0.58], [0, 0.94, 0]),
    box('concrete', [0.42, 0.34, 0.42], [0, 1.17, 0]), box('black', [0.22, 0.18, 0.44], [0, 1.18, 0]), box('black', [0.44, 0.18, 0.22], [0, 1.18, 0]),
    box('concrete', [0.8, 0.12, 0.8], [0, 1.4, 0]), box('concrete', [0.52, 0.12, 0.52], [0, 1.52, 0]),
    box('concrete', [0.24, 0.12, 0.24], [0, 1.64, 0]), box('concrete', [0.12, 0.16, 0.12], [0, 1.77, 0]),
  ];
}

function gardenRockParts(variant: number): DestDrawnPart[] {
  const v = variant % 3;
  if (v === 1) return [box('concrete', [0.9, 0.62, 0.7], [-0.2, 0.31, 0], undefined, 0.3), box('concrete', [0.6, 0.36, 0.5], [0.33, 0.18, 0.12], undefined, -0.5)];
  if (v === 2) return [box('concrete', [0.6, 0.78, 0.55], [0, 0.39, 0], 0.08, 0.6), box('concrete', [0.9, 0.26, 0.6], [0.1, 0.13, 0.12], undefined, 0.2)];
  return [box('concrete', [1.1, 0.48, 0.8], [0, 0.24, 0], undefined, 0.2), box('concrete', [0.6, 0.34, 0.5], [0.1, 0.62, -0.05], 0.12, -0.4)];
}

function bambooScreenParts(): DestDrawnPart[] {
  const out: DestDrawnPart[] = [box('wood', [0.09, 1.8, 0.09], [-0.95, 0.9, 0]), box('wood', [0.09, 1.8, 0.09], [0.95, 0.9, 0]),
    box('wood', [2.0, 0.05, 0.12], [0, 0.35, 0.02]), box('wood', [2.0, 0.05, 0.12], [0, 1.45, 0.02])];
  for (let k = 0; k < 13; k++) out.push(box('paintYellow', [0.06, 1.66, 0.05], [r3(-0.84 + k * 0.14), 0.87, -0.02]));
  return out;
}

function tsukubaiParts(): DestDrawnPart[] {
  return [box('concrete', [0.8, 0.42, 0.8], [0, 0.21, 0]), box('glass', [0.44, 0.02, 0.44], [0, 0.41, 0]), box('concrete', [0.5, 0.06, 0.5], [0, 0.45, 0]),
    box('paintYellow', [0.06, 0.06, 0.52], [0.0, 0.66, -0.2], -0.25), box('paintYellow', [0.06, 0.4, 0.06], [0.0, 0.45, -0.47])];
}

/** Crops by variant: 0 leafy rows, 1 staked tomatoes, 2 flowers (pollinators), 3 gone to seed. */
function raisedBedParts(variant: number): DestDrawnPart[] {
  const out: DestDrawnPart[] = [box('wood', [2.4, 0.5, 0.08], [0, 0.25, 0.46]), box('wood', [2.4, 0.5, 0.08], [0, 0.25, -0.46]),
    box('wood', [0.08, 0.5, 0.84], [-1.16, 0.25, 0]), box('wood', [0.08, 0.5, 0.84], [1.16, 0.25, 0]),
    box('wood', [2.44, 0.05, 0.12], [0, 0.525, 0.46]), box('wood', [2.44, 0.05, 0.12], [0, 0.525, -0.46]),
    box('black', [2.28, 0.04, 0.84], [0, 0.48, 0])];
  const v = variant % 4;
  for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) {
    const x = r3(-0.9 + i * 0.45), z = j ? 0.2 : -0.2;
    if (v === 0) out.push(box('paintGreen', [0.26, 0.16, 0.26], [x, 0.58, z], undefined, (i + j) * 0.4));
    else if (v === 1) out.push(box('wood', [0.03, 1.0, 0.03], [x, 0.98, z]), box('paintGreen', [0.2, 0.55, 0.2], [x, 0.85, z]), box('paintRed', [0.08, 0.08, 0.08], [x + 0.06, 0.8, z + 0.08]));
    else if (v === 2) out.push(box('paintGreen', [0.16, 0.24, 0.16], [x, 0.62, z]), box('flowers', [0.24, 0.1, 0.24], [x, 0.78, z]));
    else out.push(box('cardboard', [0.18, 0.34, 0.18], [x, 0.66, z], 0.1 * (j ? 1 : -1)));
  }
  return out;
}

function trellisParts(): DestDrawnPart[] {
  const out: DestDrawnPart[] = [box('wood', [0.08, 2.2, 0.08], [-0.96, 1.1, 0]), box('wood', [0.08, 2.2, 0.08], [0.96, 1.1, 0])];
  for (let k = 0; k < 4; k++) out.push(box('wood', [1.92, 0.04, 0.04], [0, r3(0.5 + k * 0.5), 0]));
  for (let k = 0; k < 6; k++) out.push(box('wood', [0.04, 1.9, 0.04], [r3(-0.8 + k * 0.32), 1.15, 0]));
  out.push(box('paintGreen', [0.7, 0.9, 0.2], [-0.45, 0.9, 0.04]), box('paintGreen', [0.6, 1.2, 0.18], [0.4, 1.3, -0.03]),
    box('paintGreen', [0.5, 0.5, 0.16], [0.05, 1.8, 0.03]), box('wood', [0.5, 0.2, 0.3], [0, 0.1, 0]));
  return out;
}

function windTurbineParts(): DestDrawnPart[] {
  const hub = 4.72;
  const out: DestDrawnPart[] = [box('concrete', [0.9, 0.25, 0.9], [0, 0.125, 0]), box('steelBright', [0.14, 4.4, 0.14], [0, 2.45, 0]),
    box('steelBright', [0.3, 0.3, 0.7], [0, hub, -0.05]), box('steelBright', [0.04, 0.5, 0.36], [0, hub + 0.1, -0.44])];
  // the rotor (high over head height: it may overhang the mast's footprint)
  for (let k = 0; k < 3; k++) {
    const a = 0.3 + k * (2 * Math.PI / 3);
    out.push(box('paintWhite', [0.03, 0.8, 0.14], [r3(Math.sin(a) * 0.44), r3(hub + Math.cos(a) * 0.44), 0.34], a, Math.PI / 2));
  }
  out.push(box('steelDark', [0.16, 0.16, 0.12], [0, hub, 0.34]));
  return out;
}

function rillChannelParts(): DestDrawnPart[] {
  return [box('concrete', [3.0, 0.14, 0.12], [0, 0.07, 0.24]), box('concrete', [3.0, 0.14, 0.12], [0, 0.07, -0.24]),
    box('concrete', [3.0, 0.04, 0.36], [0, 0.02, 0]), box('glass', [3.0, 0.02, 0.36], [0, 0.1, 0])];
}

function roofShrineParts(): DestDrawnPart[] {
  const out: DestDrawnPart[] = [box('concrete', [2.0, 0.3, 1.5], [0, 0.15, -0.4]), box('concrete', [1.2, 0.1, 0.5], [0, 0.05, 0.75])];
  // the shrine house: a closed timber box on the base (no opening), its gabled roof as two pitched boards and a ridge
  out.push(box('wood', [1.3, 1.0, 1.0], [0, 0.8, -0.45]), box('black', [1.0, 0.7, 0.02], [0, 0.82, 0.06]),
    box('steelDark', [1.7, 0.06, 0.62], [0, 1.43, -0.2], 0.45), box('steelDark', [1.7, 0.06, 0.62], [0, 1.43, -0.7], -0.45), box('steelDark', [1.74, 0.08, 0.1], [0, 1.62, -0.45]));
  // the vermilion gate before it: two posts, the tie beam and the upturned lintel
  for (const sx of [-1, 1]) out.push(box('paintRed', [0.16, 2.8, 0.16], [sx * 0.95, 1.4, 0.95]), box('black', [0.22, 0.2, 0.22], [sx * 0.95, 0.1, 0.95]));
  out.push(box('paintRed', [2.1, 0.12, 0.14], [0, 2.4, 0.95]), box('paintRed', [2.4, 0.14, 0.2], [0, 2.82, 0.95]), box('black', [2.5, 0.08, 0.24], [0, 2.93, 0.95]));
  return out;
}

function departureBoardParts(): DestDrawnPart[] {
  return [box('steelDark', [0.12, 1.6, 0.12], [-1.1, 0.8, 0]), box('steelDark', [0.12, 1.6, 0.12], [1.1, 0.8, 0]),
    box('steelDark', [0.5, 0.08, 0.3], [-1.1, 0.04, 0]), box('steelDark', [0.5, 0.08, 0.3], [1.1, 0.04, 0]),
    box('steelDark', [2.6, 1.2, 0.22], [0, 2.2, 0]), box('black', [2.44, 0.86, 0.02], [0, 2.1, 0.12]), box('black', [2.44, 0.86, 0.02], [0, 2.1, -0.12]),
    box('signBand', [2.6, 0.2, 0.24], [0, 2.7, 0])];
}

function messageBoardParts(): DestDrawnPart[] {
  return [box('wood', [0.1, 1.9, 0.1], [-1.0, 0.95, 0]), box('wood', [0.1, 1.9, 0.1], [1.0, 0.95, 0]),
    box('wood', [2.0, 1.25, 0.08], [0, 1.2, -0.02]), box('noticeBoard', [1.84, 1.1, 0.02], [0, 1.2, 0.03]),
    box('wood', [2.2, 0.06, 0.55], [0, 1.96, 0], 0.12), box('wood', [2.0, 0.08, 0.2], [0, 0.55, 0.05])];
}

function paperLanternParts(variant: number): DestDrawnPart[] {
  const paper: PartMat = variant % 2 ? 'paintWhite' : 'paintRed';
  return [box('black', [0.02, 0.14, 0.02], [0, 0.65, 0]), box('black', [0.26, 0.05, 0.26], [0, 0.56, 0]),
    box(paper, [0.34, 0.44, 0.34], [0, 0.31, 0]), box(paper, [0.38, 0.3, 0.38], [0, 0.31, 0]),
    box('black', [0.26, 0.05, 0.26], [0, 0.065, 0]), box('black', [0.04, 0.04, 0.04], [0, 0.02, 0])];
}

const PARTS: Readonly<Record<TerminalKind, (variant: number) => readonly DestDrawnPart[]>> = {
  tmMeetingClock: meetingClockParts, tmBellFrame: bellFrameParts, tmWaterClock: waterClockParts, tmStoneLantern: stoneLanternParts,
  tmGardenRock: gardenRockParts, tmBambooScreen: bambooScreenParts, tmTsukubai: tsukubaiParts, tmRaisedBed: raisedBedParts, tmTrellis: trellisParts,
  tmWindTurbine: windTurbineParts, tmRillChannel: rillChannelParts, tmRoofShrine: roofShrineParts, tmDepartureBoard: departureBoardParts,
  tmMessageBoard: messageBoardParts, tmPaperLantern: paperLanternParts,
};
/** The kinds' parts are pure: built once per variant (the drawer asks per batch, the scale check per render). */
const CACHE = new Map<string, readonly DestDrawnPart[]>();
const partsOf = (kind: TerminalKind) => (variant: number): readonly DestDrawnPart[] => {
  const key = `${kind}:${variant}`;
  let p = CACHE.get(key);
  if (!p) CACHE.set(key, (p = PARTS[kind](variant)));
  return p;
};

type Row = Omit<DestKindSpec, 'def' | 'parts'> & {blocksSight?: boolean};
const ROWS: Readonly<Record<TerminalKind, Row>> = {
  tmMeetingClock: {phys: {dynamic: false, why: 'anchored', how: 'cast steel clock column (~2 t) on a granite plinth bolted through the plaza deck: a bump or a bullet never shifts it'},
    damage: 'steel', open: {cls: 'exception', role: 'equipment', how: 'the clock head\'s movement is sealed behind its four dials (equipment, not storage): nothing inside to take'}},
  tmBellFrame: {phys: {dynamic: false, why: 'anchored', how: 'heavy timber bell frame on concrete footings with a bronze bell (~600 kg) hung from its beam: the frame never moves; the lever is its fixed control'},
    damage: 'wood', open: {cls: 'none', role: 'equipment', how: 'a bell, its striker and a lever: nothing to open'}},
  tmWaterClock: {phys: {dynamic: false, why: 'built-in', how: 'stone water clock built into the court wall: a full basin (tonnes of stone and water) under its stone back wall and steel-rimmed vessels'},
    damage: 'concrete', open: {cls: 'none', role: 'equipment', how: 'basin, vessels and dial: its works are plumbed behind the stone, nothing to open (the valve is in the pump cupboard)'}},
  tmStoneLantern: {phys: {dynamic: false, why: 'too heavy', how: 'carved granite garden lantern (~350 kg) set on its own footing: a bump or a bullet does not shove it'},
    damage: 'concrete', open: {cls: 'none', role: 'decor', how: 'solid stone with an open light box: no door, lid or drawer'}},
  tmGardenRock: {phys: {dynamic: false, why: 'too heavy', how: 'a garden rock group (half a tonne and more) bedded into the gravel'},
    damage: 'concrete', open: {cls: 'none', role: 'decor', how: 'solid rock: nothing to open'}},
  tmBambooScreen: {phys: {dynamic: false, why: 'anchored', how: 'bamboo fence panel lashed to timber posts set into the roof garden\'s planting bed'},
    damage: 'wood', open: {cls: 'none', role: 'decor', how: 'a fence panel: nothing to open'}},
  tmTsukubai: {phys: {dynamic: false, why: 'too heavy', how: 'carved stone water basin (~250 kg) bedded in the gravel with its bamboo spout'},
    damage: 'concrete', open: {cls: 'none', role: 'decor', how: 'a solid stone basin: nothing to open'}},
  tmRaisedBed: {phys: {dynamic: false, why: 'built-in', how: 'timber raised bed full of soil (~800 kg) built on the farm deck: its collider is the frame; the crops are its planting'},
    damage: 'wood', open: {cls: 'none', role: 'decor', how: 'an open soil bed: no door, lid or drawer'}},
  tmTrellis: {phys: {dynamic: false, why: 'anchored', how: 'timber lattice on posts fixed into a planter footing, grown through with climbers'},
    damage: 'wood', open: {cls: 'none', role: 'decor', how: 'a lattice: nothing to open'}},
  tmWindTurbine: {phys: {dynamic: false, why: 'anchored', how: 'small wind turbine on a steel mast bolted to a concrete footing on the farm roof'},
    damage: 'steel', open: {cls: 'none', role: 'equipment', how: 'a sealed turbine head on a mast: nothing to open'}},
  tmRillChannel: {phys: {dynamic: false, why: 'built-in', how: 'shallow stone water channel set into the terrace paving (a stride across): part of the floor'},
    damage: 'concrete', open: {cls: 'none', role: 'decor', how: 'an open channel of water: nothing to open'}},
  tmRoofShrine: {phys: {dynamic: false, why: 'built-in', how: 'small timber shrine house on a stone base with its gate posts set into the garden roof: a built-in fixture'},
    damage: 'wood', open: {cls: 'none', role: 'decor', how: 'a sealed altar box with no door or opening, and an open gate: nothing to open'}},
  tmDepartureBoard: {phys: {dynamic: false, why: 'anchored', how: 'freestanding departure board (~250 kg) bolted to the deck through its two steel legs'},
    damage: 'screen', open: {cls: 'none', role: 'equipment', how: 'a sealed display cabinet: nothing to open'}},
  tmMessageBoard: {phys: {dynamic: false, why: 'anchored', how: 'roofed timber message board on two posts set into the plaza floor'},
    damage: 'wood', open: {cls: 'none', role: 'decor', how: 'a cork board under a roof, its notes pinned flat: nothing to open'}},
  tmPaperLantern: {phys: {dynamic: false, why: 'mounted', how: 'paper lantern hung on its cord from the alley\'s overhead wire, above head height (no floor contact)'},
    damage: 'cardboard', open: {cls: 'none', role: 'decor', how: 'a paper shade on a wire frame: nothing to open'}},
};

export const TERMINAL_KIND_SPECS: Readonly<Record<TerminalKind, DestKindSpec>> = Object.fromEntries(TERMINAL_KINDS.map(k => {
  const s = TERMINAL_KIND_SIZE[k], row = ROWS[k];
  const spec: DestKindSpec = {def: {w: s.w, d: s.d, h: s.h, blocksSight: row.blocksSight ?? false}, phys: row.phys, damage: row.damage, open: row.open, parts: partsOf(k)};
  return [k, spec];
})) as Record<TerminalKind, DestKindSpec>;

/**
 * Scale-check record (rule 5; tools/asset-pipeline/props/scale-check.mjs beside a runtime-scaled zombie): W x H x D, contact, notes. Task
 * studio-station-city-meshy-auth-recovery-20261128-235333-01: the kinds drawn by their Meshy models were checked as the cooked files
 * (scale-check --prop game/public/assets/models/terminal-<id>.glb, as authored = the runtime frame; beside lastshift 1.78 m, viewed).
 */
export const TERMINAL_KIND_SCALE: Readonly<Record<TerminalKind, string>> = {
  tmMeetingClock: 'collider 1.60 x 5.40 x 1.60 m. Pewter (v1, model): 1.29 x 5.40 x 1.28 m lattice obelisk, grounded on its plinth (5 contacts); four 0.61 m dials at 4.27 m, over a crowd\'s heads like a station meeting clock. Brass (v0, code: its Meshy request is held): plinth on the deck (4 corners), dials 0.86 m at 4.48 m',
  tmBellFrame: 'model 4.29 x 4.20 x 0.73 m in a 4.30 x 4.20 x 1.30 m collider (the lever\'s pull in front); two stone footings (grounded, 10 contacts); five bells under the 3.81 m beam, the lowest lip at 2.38 m (over head height); the lever grip at 2.1 m on the right post',
  tmWaterClock: 'model 3.09 x 4.60 x 1.20 m (fitted by height, depth squashed into the 1.20 m box); basin on the floor against the wall (4 contacts), its rim at 0.58 m (knee height), the water from 0.12 m; the bronze dial 1.13 m at 3.42 m; three vessel niches at 2.49 / 1.89 / 1.29 m',
  tmStoneLantern: 'model 0.79 x 1.85 x 0.69 m; base on the gravel (4 contacts); the light box at chest height (~1.2 m), its roof 1.55 m',
  tmGardenRock: 'model 1.40 x 0.80 x 1.00 m (per-axis into the box; v1 turned, v2 turned at 0.9 / 0.85 scale); bedded on the gravel (7 contacts, no floating face)',
  tmBambooScreen: 'model 2.00 x 1.71 x 0.10 m; two posts on the ground (3 contacts); shoulder-high fence',
  tmTsukubai: 'model 0.90 x 0.60 x 0.77 m; on the gravel (2 contacts); a low basin to stoop at (rim 0.37 m), its bamboo spout to 0.60 m',
  tmRaisedBed: 'model 2.40 x 0.55 x 1.00 m (per-axis into the box; odd variants turned); frame on the deck (4 contacts), soil at 0.39 m, leaves to 0.47 m; a work-height bed for kneeling',
  tmTrellis: 'model 1.84 x 2.20 x 0.26 m; posts on its planter footing (8 contacts); a little over head height',
  tmWindTurbine: 'model 1.60 x 5.60 x 0.81 m: mast on its concrete footing (4 contacts, 0.82 m square) inside the 1.0 m collider; rotor 1.6 m across at 4.4 m, the blade tips no lower than 3.6 m (over head height)',
  tmRillChannel: '3.00 x 0.16 x 0.60 m; flush on the terrace paving; ankle-high kerbs, stepped across (code parts)',
  tmRoofShrine: 'model 2.28 x 2.42 x 2.40 m; paved stone base on the roof (grounded); the vermilion gate 2.42 m before a shrine house to 1.6 m',
  tmDepartureBoard: 'model 2.60 x 2.19 x 0.23 m; two legs on the deck (2 contacts); the cabinet 1.17 to 2.19 m, its screen (the code LED rows, both faces) 1.21 to 1.97 m; stands aside, no walk-under',
  tmMessageBoard: 'model 2.20 x 1.92 x 1.31 m; two posts on the floor (grounded); the board centre at 1.0 m (eye level for a reader in front), its roof\'s eaves 1.6 to 1.9 m deep over the reader (the 1.35 m collider holds them)',
  tmPaperLantern: 'model 0.36 x 0.72 x 0.36 m (red; both variants), hung: its underside >= 2.3 m above the alley floor',
};
