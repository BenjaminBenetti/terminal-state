// Task studio-station-city-level-20261128-205735-01 (lane FEAT): THE GRAND TERMINAL's two DYNAMIC ATLASES, one canvas each per layout
// (root CLAUDE.md: dynamic content may stay code-drawn — per-seed text / symbols composited over lane ART's generated art; nothing here is
// hand-painted art):
//  - the DECAL atlas (1024 x 1024, lit): the two handless dials (TERMINAL_DIALS, as generated), the message board (the blank chalkboard
//    TERMINAL_ART.chalkboard cropped to the board, with the seeded chalk notes written over it), the water clock's crest dial (the
//    pewter dial with TERMINAL_CREST over it and an arrow toward the crest door), the crest door's stencil plate (the crest on the
//    door's paint) and the Coin Lockers' enamel number plates;
//  - the LED atlas (2048 x 1024, emissive): the departure boards' faces (world/terminal/terminalContent.ts departureFace).
// Without a 2D canvas (Node tests) or before the art loaded: material null — the props draw their plain stand-ins (never presented as
// the art). One live set at a time: building another layout's atlases releases the previous ones.

import * as THREE from 'three';
import type {StationLayout} from '../../gen/stationTypes';
import {TERMINAL_ART, TERMINAL_CREST, TERMINAL_DIALS, type TerminalAtlasPiece} from '../../assets/terminalTextures.generated';
import {SurfaceNodeMaterial} from '../materials';
import {tagReflect} from '../../render/reflectTag';
import {terminalImage} from './terminalTextures';
import {departureFace, messageNotes, TERMINAL_LINES, type BoardFace} from './terminalContent';
import {coinLockers, crestDoorOf, waterClockProp} from './terminalPlaces';

/** [u0, v0, u1, v1] (three's flipY: v = 0 at the canvas bottom). */
export type AtlasRect = readonly [number, number, number, number];

/** Decal atlas layout (canvas px, y down). */
export const DECAL_ATLAS = {
  size: 1024,
  brass: [0, 0, 512, 512], pewter: [512, 0, 512, 512],
  message: [0, 512, 640, 384], crestDial: [640, 512, 384, 384],
  crestDoor: [0, 896, 128, 128],
  /** Locker plates: 56 x 28 px from x 128 in rows of 16 (64 plates). */
  plates: {x: 128, y: 896, w: 56, h: 28, cols: 16, rows: 4},
} as const;
/** LED atlas: 2048 x 1024, 640 x 225 px slots, 3 per row, 4 rows (board k face f = slot 2k + f, wrapping). */
export const LED_ATLAS = {w: 2048, h: 1024, slot: {w: 640, h: 225}, cols: 3, rows: 4} as const;

const rectUv = (r: readonly number[], W: number, H: number): AtlasRect => {
  const [x, y, w, h] = r, ix = 0.5 / W, iy = 0.5 / H;
  return [x / W + ix, 1 - (y + h) / H + iy, (x + w) / W - ix, 1 - y / H - iy];
};

export interface DecalRects {
  brass: AtlasRect; pewter: AtlasRect; message: AtlasRect; crestDial: AtlasRect; crestDoor: AtlasRect;
  /** The plate of locker k (its order in coinLockers). */
  plate(k: number): AtlasRect;
}
export interface TerminalDecals { material: THREE.Material | null; texture: THREE.CanvasTexture | null; rects: DecalRects; drawn: boolean }
export interface TerminalLed { material: THREE.Material | null; texture: THREE.CanvasTexture | null; rectOf(board: number, face: number): AtlasRect; faces: BoardFace[] }

const D = DECAL_ATLAS;
const DECAL_RECTS: DecalRects = {
  brass: rectUv(D.brass, D.size, D.size), pewter: rectUv(D.pewter, D.size, D.size), message: rectUv(D.message, D.size, D.size),
  crestDial: rectUv(D.crestDial, D.size, D.size), crestDoor: rectUv(D.crestDoor, D.size, D.size),
  plate: k => { const P = D.plates, i = ((k % (P.cols * P.rows)) + P.cols * P.rows) % (P.cols * P.rows); return rectUv([P.x + (i % P.cols) * P.w, P.y + Math.floor(i / P.cols) * P.h, P.w, P.h], D.size, D.size); },
};
const ledRect = (board: number, face: number): AtlasRect => {
  const n = LED_ATLAS.cols * LED_ATLAS.rows, i = (((Math.max(0, board) * 2 + face) % n) + n) % n;
  return rectUv([(i % LED_ATLAS.cols) * LED_ATLAS.slot.w, Math.floor(i / LED_ATLAS.cols) * LED_ATLAS.slot.h, LED_ATLAS.slot.w, LED_ATLAS.slot.h], LED_ATLAS.w, LED_ATLAS.h);
};

type Ctx = CanvasRenderingContext2D;
function canvas(w: number, h: number): {c: HTMLCanvasElement; g: Ctx} | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  try {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    return g ? {c, g} : null;
  } catch { return null; }
}

/** Draws atlas piece `piece` of `img` (an atlas of `aw` x `ah` px) into the dest rect, centre-cropped to the dest's aspect. */
function drawPiece(g: Ctx, img: CanvasImageSource, aw: number, ah: number, piece: TerminalAtlasPiece, dest: readonly number[]): void {
  const [u0, v0, u1, v1] = piece.uv;
  let sx = u0 * aw, sy = (1 - v1) * ah, sw = (u1 - u0) * aw, sh = (v1 - v0) * ah;
  const want = dest[2] / dest[3];
  if (sw / sh > want) { const w = sh * want; sx += (sw - w) / 2; sw = w; } else { const h = sw / want; sy += (sh - h) / 2; sh = h; }
  g.drawImage(img, sx, sy, sw, sh, dest[0], dest[1], dest[2], dest[3]);
}

/** Wraps `text` to lines of at most `maxW` px in the current font. */
export function wrapText(measure: (s: string) => number, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > maxW) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

const CHALK_FONT = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", cursive';
const LED_FONT = '"DejaVu Sans Mono", "Consolas", "Courier New", monospace';

function drawDecals(layout: StationLayout, g: Ctx): boolean {
  const dials = terminalImage('dials'), art = terminalImage('art'), crest = terminalImage('crest');
  g.fillStyle = '#d8d2c2';
  g.fillRect(0, 0, D.size, D.size);
  if (dials) {
    drawPiece(g, dials, TERMINAL_DIALS.file.width, TERMINAL_DIALS.file.height, TERMINAL_DIALS.pieces.brass, D.brass);
    drawPiece(g, dials, TERMINAL_DIALS.file.width, TERMINAL_DIALS.file.height, TERMINAL_DIALS.pieces.pewter, D.pewter);
    drawPiece(g, dials, TERMINAL_DIALS.file.width, TERMINAL_DIALS.file.height, TERMINAL_DIALS.pieces.pewter, D.crestDial);
  }
  // the message board: the blank chalkboard, the seeded chalk notes written over it in two columns
  const [mx, my, mw, mh] = D.message;
  if (art) drawPiece(g, art, TERMINAL_ART.file.width, TERMINAL_ART.file.height, TERMINAL_ART.pieces.chalkboard, D.message);
  else { g.fillStyle = '#1f2a24'; g.fillRect(mx, my, mw, mh); }
  const notes = messageNotes(layout.seed), colW = (mw - 60) / 2;
  g.font = `19px ${CHALK_FONT}`;
  g.textBaseline = 'top';
  const col = [my + 26, my + 26];
  notes.forEach((n, k) => {
    const c = col[0] <= col[1] ? 0 : 1, lines = wrapText(s => g.measureText(s).width, n, colW - 8);
    const x = mx + 24 + c * (colW + 12), y = col[c];
    if (y + lines.length * 22 > my + mh - 12) return;
    g.save();
    g.translate(x, y);
    g.rotate(((k * 37) % 7 - 3) * 0.006);
    g.fillStyle = k % 3 === 2 ? 'rgba(244,226,150,0.88)' : 'rgba(238,236,228,0.9)';
    lines.forEach((l, i) => g.fillText(l, 0, i * 22));
    g.restore();
    col[c] = y + lines.length * 22 + 16;
  });
  // the crest dial: the crest over the pewter dial's centre, an arrow under it toward the crest door
  const [cx, cy, cw] = D.crestDial;
  if (crest) { const s = cw * 0.62; g.drawImage(crest, cx + (cw - s) / 2, cy + (cw - s) / 2 - cw * 0.04, s, s); }
  const dir = crestArrowDir(layout);
  g.fillStyle = `rgb(${TERMINAL_CREST.color.join(',')})`;
  const ay = cy + cw * 0.82, ax = cx + cw / 2;
  g.beginPath();
  g.moveTo(ax + dir * 52, ay); g.lineTo(ax + dir * 22, ay - 20); g.lineTo(ax + dir * 22, ay - 8); g.lineTo(ax - dir * 48, ay - 8);
  g.lineTo(ax - dir * 48, ay + 8); g.lineTo(ax + dir * 22, ay + 8); g.lineTo(ax + dir * 22, ay + 20); g.closePath();
  g.fill();
  // the crest door's stencil plate: the crest on the door's paint
  const [dx, dy, dw] = D.crestDoor;
  g.fillStyle = '#5b625c';
  g.fillRect(dx, dy, dw, dw);
  if (crest) g.drawImage(crest, dx + dw * 0.08, dy + dw * 0.08, dw * 0.84, dw * 0.84);
  // the lockers' enamel number plates
  const P = D.plates, lockers = coinLockers(layout);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold 20px ${LED_FONT}`;
  for (let k = 0; k < Math.min(lockers.length, P.cols * P.rows); k++) {
    const x = P.x + (k % P.cols) * P.w, y = P.y + Math.floor(k / P.cols) * P.h;
    g.fillStyle = '#ebe6d6'; g.fillRect(x + 1, y + 1, P.w - 2, P.h - 2);
    g.fillStyle = '#202322'; g.fillText(String(lockers[k].number), x + P.w / 2, y + P.h / 2 + 1);
  }
  g.textAlign = 'left';
  return !!(dials && art && crest);
}

/** Which way (in the water clock's frame, +1 = its +X) the crest door lies (the arrow under the crest). */
export function crestArrowDir(layout: StationLayout): 1 | -1 {
  const wc = waterClockProp(layout), d = crestDoorOf(layout);
  if (!wc || !d) return 1;
  const dx = (d.x0 + d.x1) / 2 - wc.x, dz = (d.z0 + d.z1) / 2 - wc.z;
  const local = dx * Math.cos(wc.rot) - dz * Math.sin(wc.rot);
  return local >= 0 ? 1 : -1;
}

function drawLed(faces: BoardFace[], g: Ctx): void {
  const S = LED_ATLAS.slot;
  g.fillStyle = '#030405';
  g.fillRect(0, 0, LED_ATLAS.w, LED_ATLAS.h);
  faces.forEach((f, i) => {
    if (i >= LED_ATLAS.cols * LED_ATLAS.rows) return;
    const x0 = (i % LED_ATLAS.cols) * S.w, y0 = Math.floor(i / LED_ATLAS.cols) * S.h;
    g.save();
    // (no clip: every run of text is bounded by its own maxWidth inside the slot)
    g.fillStyle = '#05070a'; g.fillRect(x0, y0, S.w, S.h);
    if (f.mode === 'dark') { g.restore(); return; }
    const dim = f.mode === 'frozen' ? 0.7 : 1, amber = `rgba(255,176,40,${dim})`;
    g.textBaseline = 'middle';
    g.font = `bold 24px ${LED_FONT}`;
    g.fillStyle = amber;
    g.fillText(f.title, x0 + 14, y0 + 20, S.w - 150);
    g.textAlign = 'right';
    g.fillText(f.clock, x0 + S.w - 14, y0 + 20, 110);
    g.textAlign = 'left';
    g.fillStyle = 'rgba(255,176,40,0.35)'; g.fillRect(x0 + 10, y0 + 36, S.w - 20, 2);
    g.font = `22px ${LED_FONT}`;
    f.rows.forEach((r, k) => {
      const y = y0 + 58 + k * 34;
      if (f.mode === 'garbled') {
        g.fillStyle = `rgba(255,176,40,${0.35 + ((k * 7) % 5) * 0.1})`;
        g.fillText('#'.repeat(3 + ((k * 5) % 7)) + ' ' + r.dest.toUpperCase().split('').reverse().join('').replace(/[AEIOU]/g, '#'), x0 + 14, y, S.w - 28);
        return;
      }
      g.fillStyle = amber; g.fillText(r.time, x0 + 14, y);
      if (r.line) {
        g.fillStyle = TERMINAL_LINES[r.line].color; g.fillRect(x0 + 98, y - 13, 46, 26);
        g.fillStyle = '#ffffff'; g.font = `bold 18px ${LED_FONT}`; g.fillText(r.line, x0 + 104, y + 1); g.font = `22px ${LED_FONT}`;
      }
      g.fillStyle = r.tone === 'green' ? `rgba(90,255,120,${dim})` : amber;
      g.fillText(r.dest.toUpperCase().slice(0, 16), x0 + 156, y, 232);
      g.fillText(r.plat, x0 + 396, y, 30);
      g.fillStyle = r.tone === 'green' ? `rgba(90,255,120,${dim})` : r.tone === 'red' ? `rgba(255,70,50,${dim})` : amber;
      g.fillText(r.status, x0 + 432, y, S.w - 446);
    });
    // the LED matrix: a fine dark grid over the lit text
    g.fillStyle = 'rgba(0,0,0,0.38)';
    for (let y = y0; y < y0 + S.h; y += 3) g.fillRect(x0, y, S.w, 1);
    for (let x = x0; x < x0 + S.w; x += 3) g.fillRect(x, y0, 1, S.h);
    g.restore();
  });
}

let liveDecals: {layout: StationLayout; d: TerminalDecals} | null = null;
let liveLed: {layout: StationLayout; d: TerminalLed} | null = null;

/** The decal atlas of `layout` (built once per layout; the previous layout's is released). */
export function terminalDecals(layout: StationLayout): TerminalDecals {
  if (liveDecals?.layout === layout) return liveDecals.d;
  releaseDecals();
  const cv = canvas(D.size, D.size);
  let d: TerminalDecals = {material: null, texture: null, rects: DECAL_RECTS, drawn: false};
  if (cv) {
    const drawn = drawDecals(layout, cv.g);
    const t = new THREE.CanvasTexture(cv.c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const m = new SurfaceNodeMaterial({map: t, roughness: 0.62, metalness: 0});
    m.name = 'tm-decals';
    m.userData.lightAlbedo = [0.5, 0.48, 0.44];
    tagReflect(m, 'none');
    d = {material: m, texture: t, rects: DECAL_RECTS, drawn};
  }
  liveDecals = {layout, d};
  return d;
}

/** The LED atlas of `layout`'s departure boards (built once per layout). */
export function terminalLed(layout: StationLayout): TerminalLed {
  if (liveLed?.layout === layout) return liveLed.d;
  releaseLed();
  const boards = layout.props.filter(p => p.kind === 'tmDepartureBoard');
  const faces = boards.flatMap((_, k) => [departureFace(layout.seed, k, 0), departureFace(layout.seed, k, 1)]);
  const cv = canvas(LED_ATLAS.w, LED_ATLAS.h);
  let d: TerminalLed = {material: null, texture: null, rectOf: ledRect, faces};
  if (cv) {
    drawLed(faces, cv.g);
    const t = new THREE.CanvasTexture(cv.c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const m = new SurfaceNodeMaterial({color: 0x101010, map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.35, metalness: 0});
    m.name = 'tm-led';
    m.userData.lightAlbedo = [0.02, 0.02, 0.02];
    tagReflect(m, 'none');
    d = {material: m, texture: t, rectOf: ledRect, faces};
  }
  liveLed = {layout, d};
  return d;
}

function releaseDecals(): void {
  liveDecals?.d.material?.dispose();
  liveDecals?.d.texture?.dispose();
  liveDecals = null;
}
function releaseLed(): void {
  liveLed?.d.material?.dispose();
  liveLed?.d.texture?.dispose();
  liveLed = null;
}

/** Releases both live atlases (the terminal runtime's teardown: the world that drew them is gone; a rebuild draws them again). */
export function releaseTerminalAtlases(): void {
  releaseDecals();
  releaseLed();
}
