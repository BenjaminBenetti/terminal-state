// Task studio-surface-military-base-20261128-204709-01 (lane MAP): opt-in CPU review pictures (no browser, no WebGL) of the planning map
// of version 3 districts with their Military Base — the full-screen sheet (the overlay SVG multiplied over the paper texture, as the
// view's CSS does) and the table-top / dash copy (drawPlanningCanvas through an SVG-recording 2D context), rasterised with sharp:
//   MAP_BASE_PICTURES=<out dir> ./node_modules/.bin/vitest run --config game/vitest.config.ts --maxWorkers=1 --no-file-parallelism game/tests/surface-map-base-pictures.preview.test.ts
// (optional MAP_BASE_CASES=subway:7,office:4,mall:2). Fonts are the host's fallbacks, not the browser's. Pictures are QA evidence: never
// committed.
import {describe, expect, it} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {LEVELS} from '../src/levels/registry';
import type {SRect, SurfaceInfo} from '../src/gen/surface/surfaceTypes';
import {EXPLORE, exploreGridFor, markDisc} from '../src/world/surface/mapExplore';
import {buildPlanningMap, mapFrame, mapOutline, type MapState} from '../src/world/surface/mapModel';
import {drawPlanningCanvas, renderPlanningSvg, sheetBox, type MapCtx} from '../src/world/surface/mapDraw';
import {DEFAULT_PAPER_TEXTURE} from '../src/ui/paperMap';

const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.MAP_BASE_PICTURES;
const CASES = (process.env.MAP_BASE_CASES ?? 'subway:7,office:4,mall:2').split(',').map(c => c.split(':') as ['subway' | 'office' | 'mall', string]);
const PX_PER_M = 2.2;
const centre = (r: SRect) => ({x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2});

/** A run part-way in: the arrival, the table, a walk along the core's cross, the nearest shops and the base's gate road explored. */
function state(s: SurfaceInfo): MapState {
  const g = exploreGridFor(mapFrame(s)), r = s.checkpoint.mapTable.read, C = s.core;
  markDisc(g, s.portal.pose.x, s.portal.pose.z, EXPLORE.revealM);
  markDisc(g, r.x, r.z, EXPLORE.revealM);
  for (let t = 0; t <= 1; t += 0.04) markDisc(g, C.x0 + (C.x1 - C.x0) * t, (C.z0 + C.z1) / 2, EXPLORE.revealM);
  for (let t = 0; t <= 1; t += 0.04) markDisc(g, (C.x0 + C.x1) / 2, C.z0 + (C.z1 - C.z0) * t, EXPLORE.revealM);
  const B = s.base!, gate = B.gate, road = s.streets.find(q => q.id === B.road[0]);
  if (road) for (let t = 0; t <= 1; t += 0.05) markDisc(g, road.ax + (road.bx - road.ax) * t, road.az + (road.bz - road.az) * t, EXPLORE.revealM);
  markDisc(g, gate.x, gate.z, EXPLORE.revealM);
  const armory = s.buildings.find(b => b.programme === 'base-armory')!;
  markDisc(g, centre(armory.footprint).x, centre(armory.footprint).z, EXPLORE.interiorRevealM);
  return {explore: g, entered: new Set([armory.id]), stats: new Map([[armory.id, {holders: 6, searched: 2, hostiles: 3, down: 1}]]),
    player: {x: centre(armory.footprint).x, z: centre(armory.footprint).z + 4, yaw: 0}, truck: {x: B.loading.x, z: B.loading.z, yaw: B.loading.yaw}};
}

/** A 2D context recording drawPlanningCanvas into SVG elements (identity transform: the drawing sets none). */
function svgCtx(px: number): {ctx: MapCtx; svg: () => string} {
  const out: string[] = [];
  let d: string[] = [];
  const st = {fillStyle: '#000' as unknown, strokeStyle: '#000' as unknown, lineWidth: 1, font: '10px sans-serif', textAlign: 'left', globalAlpha: 1};
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const ctx = Object.assign(st, {
    save() {}, restore() {}, setTransform() {},
    fillRect(x: number, y: number, w: number, h: number) { out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${String(st.fillStyle)}" fill-opacity="${st.globalAlpha}"/>`); },
    strokeRect(x: number, y: number, w: number, h: number) { out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${String(st.strokeStyle)}" stroke-width="${st.lineWidth}" stroke-opacity="${st.globalAlpha}"/>`); },
    beginPath() { d = []; }, moveTo(x: number, y: number) { d.push(`M${x} ${y}`); }, lineTo(x: number, y: number) { d.push(`L${x} ${y}`); }, closePath() { d.push('Z'); },
    arc(x: number, y: number, r: number) { d.push(`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`); },
    fill() { out.push(`<path d="${d.join('')}" fill="${String(st.fillStyle)}" fill-opacity="${st.globalAlpha}"/>`); },
    stroke() { out.push(`<path d="${d.join('')}" fill="none" stroke="${String(st.strokeStyle)}" stroke-width="${st.lineWidth}" stroke-opacity="${st.globalAlpha}"/>`); },
    fillText(t: string, x: number, y: number, w?: number) {
      const m = /(bold )?(\d+(?:\.\d+)?)px/.exec(st.font), anchor = st.textAlign === 'center' ? 'middle' : st.textAlign === 'right' ? 'end' : 'start';
      out.push(`<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-size="${m?.[2] ?? 10}"${m?.[1] ? ' font-weight="700"' : ''} text-anchor="${anchor}" fill="${String(st.fillStyle)}"${w ? ` textLength="${w}" lengthAdjust="spacingAndGlyphs"` : ''}>${esc(t)}</text>`);
    },
  });
  return {ctx: ctx as unknown as MapCtx, svg: () => `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${px} ${px}">${out.join('')}</svg>`};
}

type Sharp = (typeof import('sharp'))['default'];
/**
 * librsvg ignores textLength: the host's only sans (DejaVu) draws wider than the Arial metrics the placer measures, which would show
 * labels running into each other that the browser keeps apart. Each fitted <text> is scaled along its line to its textLength (the
 * browser's lengthAdjust="spacingAndGlyphs"; `squeezeOnly`: the canvas's fillText maxWidth, which only ever narrows).
 */
async function fitTexts(sharp: Sharp, svg: string, squeezeOnly: boolean): Promise<string> {
  const re = /<text ([^>]*?) ?textLength="([-\d.]+)" lengthAdjust="spacingAndGlyphs"([^>]*)>([^<]*)<\/text>/g;
  const attr = (a: string, k: string) => new RegExp(`(?:^| )${k}="([^"]*)"`).exec(a)?.[1];
  const keyOf = (a: string, t: string) => `${attr(a, 'font-size')}|${attr(a, 'font-weight')}|${attr(a, 'font-style')}|${attr(a, 'letter-spacing')}|${t}`;
  const natural = new Map<string, number>();
  for (const m of svg.matchAll(re)) {
    const a = `${m[1]} ${m[3]}`, key = keyOf(a, m[4]);
    if (natural.has(key)) continue;
    const size = Number(attr(a, 'font-size') ?? 10), S = 40 / size, ls = attr(a, 'letter-spacing'), fw = attr(a, 'font-weight'), fst = attr(a, 'font-style');
    const probe = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(m[4].length * 50 + 40)}" height="80"><text x="10" y="56" font-family="Arial, sans-serif" font-size="40"`
      + `${fw ? ` font-weight="${fw}"` : ''}${fst ? ` font-style="${fst}"` : ''}${ls ? ` letter-spacing="${Number(ls) * S}"` : ''}>${m[4]}</text></svg>`;
    const {data, info} = await sharp(Buffer.from(probe)).ensureAlpha().raw().toBuffer({resolveWithObject: true});
    let x0 = info.width, x1 = -1;
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
    natural.set(key, x1 >= x0 ? (x1 - x0 + 1) / S : 0);
  }
  return svg.replace(re, (_all, a1: string, len: string, a2: string, t: string) => {
    const a = `${a1} ${a2}`, w = natural.get(keyOf(a, t)) ?? 0, k = w > 0 ? Number(len) / w : 1, kk = squeezeOnly ? Math.min(1, k) : k;
    const x = Number(attr(a, 'x') ?? 0), y = Number(attr(a, 'y') ?? 0), tr = attr(a, 'transform');
    const rest = a.replace(/ ?transform="[^"]*"/, '');
    return `<text ${rest} transform="${tr ? `${tr} ` : ''}translate(${x} ${y}) scale(${kk.toFixed(4)} 1) translate(${-x} ${-y})">${t}</text>`;
  });
}

describe.skipIf(!OUT)('Surface Run planning map: Military Base review pictures (opt-in)', () => {
  it('the full sheet over the paper, a crop of the base, and the table-top copy, per district', async () => {
    const sharp = (await import('sharp')).default;
    fs.mkdirSync(OUT!, {recursive: true});
    const paper = path.join(GAME, 'public', DEFAULT_PAPER_TEXTURE);
    const written: string[] = [];
    for (const [host, seed] of CASES) {
      const s = LEVELS[host].generate('surface', {levelSeed: Number(seed), surfaceVersion: 2, districtVersion: 3}).surface as SurfaceInfo;
      s.portal.label ||= 'Back inside';
      expect(s.base).toBeDefined();
      const m = buildPlanningMap(s, state(s)), B = sheetBox(m), W = Math.round(B.w * PX_PER_M), H = Math.round(B.h * PX_PER_M);
      const fitted = await fitTexts(sharp, renderPlanningSvg(m), false);
      const sized = (w: number, h: number, vb: string) => fitted.replace(/^<svg ([^>]*?)viewBox="[^"]*" width="[^"]*" height="[^"]*"/, (_a, pre: string) => `<svg xmlns="http://www.w3.org/2000/svg" ${pre}viewBox="${vb}" width="${w}" height="${h}"`);
      /** The overlay multiplied over the paper (stretched over the whole sheet, as the view's CSS does); `vb`: a part of the sheet. */
      const onPaper = async (w: number, h: number, vb = {x: B.x, y: B.y, w: B.w, h: B.h}) => {
        const ink = await sharp(Buffer.from(sized(w, h, `${vb.x} ${vb.y} ${vb.w} ${vb.h}`))).png().toBuffer();
        const pw = Math.round(w * B.w / vb.w), ph = Math.round(h * B.h / vb.h);
        const sheetPaper = await sharp(paper).resize(pw, ph, {fit: 'fill'}).png().toBuffer();
        const part = await sharp(sheetPaper).extract({left: Math.round((vb.x - B.x) * w / vb.w), top: Math.round((vb.y - B.y) * h / vb.h), width: w, height: h}).png().toBuffer();
        return sharp(part).composite([{input: ink, blend: 'multiply'}]).png().toBuffer();
      };
      const base = `${host}-${seed}-${s.base!.side}`;
      const f1 = path.join(OUT!, `${base}-sheet.png`);
      fs.writeFileSync(f1, await onPaper(W, H));
      // the base at a readable zoom: the fence + its road's corridor and a margin, rendered at full resolution
      const F = s.base!.fence, lobe = mapOutline(s)[1]; // (the road's corridor)
      const cx0 = Math.max(B.x, Math.min(F.x0, lobe.x0) - 40), cz0 = Math.max(B.y, Math.min(F.z0, lobe.z0) - 40);
      const cx1 = Math.min(B.x + B.w, Math.max(F.x1, lobe.x1) + 40), cz1 = Math.min(B.y + B.h, Math.max(F.z1, lobe.z1) + 40);
      const cw = 1800, ch = Math.round(cw * (cz1 - cz0) / (cx1 - cx0));
      const f2 = path.join(OUT!, `${base}-base-crop.png`);
      fs.writeFileSync(f2, await onPaper(cw, ch, {x: cx0, y: cz0, w: cx1 - cx0, h: cz1 - cz0}));
      // the table-top / dash copy (1024 px, as the runtime draws it)
      const rec = svgCtx(1024);
      drawPlanningCanvas(rec.ctx, m, 1024);
      const f3 = path.join(OUT!, `${base}-table.png`);
      await sharp(Buffer.from(await fitTexts(sharp, rec.svg(), true))).png().toFile(f3);
      written.push(f1, f2, f3);
    }
    fs.writeFileSync(path.join(OUT!, 'README.txt'), `Planning map review pictures (lane MAP, CPU, sharp/librsvg fonts): ${CASES.map(c => c.join(':')).join(', ')}\n${written.map(f => path.basename(f)).join('\n')}\n`);
    expect(written.length).toBe(CASES.length * 3);
  }, 600_000);
});
