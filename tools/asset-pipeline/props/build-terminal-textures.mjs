// Task studio-station-city-level-20261128-205735-01 (lane ART): runtime textures of the Grand Terminal (LevelId 'terminal') from its
// Codex-generated ORIGINAL sources — the roof garden / farm / concourse surface sets (raked gravel, moss, farm soil, granite paver and
// weathered granite, timber decking, bamboo fence, yellow tactile blocks, aged bronze, brushed brass, pewter, dark painted steel deck,
// pale terrazzo), the paper lanterns' washi, the poster / noren / chalkboard / locker-door art atlas, the two handless clock dials and
// the gardeners' crest. Root CLAUDE.md "Textures — Codex for INITIAL sources": every source is ONE logged Codex native image_gen call
// (owned Codex CLI; text-only prompts); nothing here draws. Processing only, deterministic, recorded per output in the provenance:
//   surface sets: a. per-axis crop — 'full' (the whole frame; a wrap seam clearly worse than the interior gets a cosine-feathered band
//                    from an interior strip, the build-subway-arch-textures.mjs recipe; never on the one-block tactile faces, whose
//                    frame edge is the real joint) or 'lines' (from the first to the last strong gap / furrow line found on the
//                    source's own row / column profile, so the wrap lies in a gap);
//                 b. a cropped axis is feathered across the wrap with the source's own continuation (the pixels before the crop start);
//                 c. a low-frequency lighting field above the threshold is divided out (eligible sets only: never the patinas / stone);
//                 d. wrap-exact resize to 1024 (3 x 3 tiled, centre extract; sharp lanczos3);
//                 e. HEIGHT from multi-scale luminance band-passes (per class, metres) -> NORMAL (the Reactor kit convention:
//                    R = -dh/dx, G = +dh/dy with image y down, B = z) and ORM (R ambient occlusion from cavity, G roughness in the class
//                    range, B metalness: the bare metals 1, bronze 1 except its verdigris, else 0);
//                 f. the colour map's LINEAR mean albedo and the ORM's mean roughness / metalness go into the generated registry.
//   washi:        the same crop / flatten / wrap resize, colour only (512; tinted red by code).
//   art atlas:    each piece resized to its rect ('cover', centred; lanczos3) and packed into one 2048 x 2048 JPEG.
//   dials atlas:  the two dials resized to 1024 x 1024 each, one 2048 x 1024 JPEG (decals on the hand-built clocks; the hands are code).
//   crest:        512 x 512 RGBA PNG: alpha = the source's darkness against its own white ground, RGB = the mark's measured colour.
//
// Reads (never modifies) the private task folder kept OUTSIDE Git (reference/tasks/station-city-level-20261128-205735/):
//   gen/codex/codex.jsonl (the fsynced intent + result row of every Codex call), assets-raw/codex/<ID>-a<n>.png (byte-exact outputs),
//   gen/codex/runs/<ID>-a<n>/prompt.txt
// and writes deterministically:
//   game/public/assets/textures/terminal/terminal-<name>-{color,normal,orm}.jpg, terminal-washi-color.jpg, terminal-art.jpg,
//   terminal-dials.jpg, terminal-crest.png
//   game/public/assets/derivatives/terminal-textures-20261128.json   ONE provenance record (no prompt text / URLs / local paths)
//   game/src/assets/terminalTextures.generated.ts                    urls / bytes / dims / span / mean albedo / roughness / atlas rects
//   game/public/assets/CREDITS.md                                    the marked terminal-textures-20261128 section
//   tools/release/public-inputs.json                                 ONLY this script's paths (+ CREDITS.md)
//
// Usage: node tools/asset-pipeline/props/build-terminal-textures.mjs [--dry-run | --check] [--task-dir=<private task folder>] [--debug-dir=<dir>]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

const root = path.resolve(import.meta.dirname, '../../..');
const TASK = 'studio-station-city-level-20261128-205735-01';
const TASK_REL = 'reference/tasks/station-city-level-20261128-205735';
const PUB = path.join(root, 'game/public');
const OUT_DIR_REL = 'assets/textures/terminal';
const PROV_REL = 'assets/derivatives/terminal-textures-20261128.json';
const TS_REL = 'game/src/assets/terminalTextures.generated.ts';
const ALLOW = path.join(root, 'tools/release/public-inputs.json');
const CREDITS_REL = 'assets/CREDITS.md';
const CREDITS_BEGIN = '<!-- BEGIN terminal-textures-20261128 (build-terminal-textures.mjs) -->';
const CREDITS_END = '<!-- END terminal-textures-20261128 -->';
const N = 1024;
const Q = {color: 85, normal: 90, orm: 88, art: 86};
const GENERATOR = 'Codex native image_gen (owned Codex CLI)';

const DRY = process.argv.includes('--dry-run');
const CHECK = process.argv.includes('--check');
const DEBUG_DIR = process.argv.find(a => a.startsWith('--debug-dir='))?.slice('--debug-dir='.length) ?? null;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const fail = m => { console.error(`build-terminal-textures: ${m}`); process.exit(1); };

function taskDir() {
  const arg = process.argv.find(a => a.startsWith('--task-dir='));
  if (arg) return path.resolve(arg.slice('--task-dir='.length));
  for (let d = root, i = 0; i < 6; i++, d = path.dirname(d)) if (fs.existsSync(path.join(d, TASK_REL, 'gen/codex/codex.jsonl'))) return path.join(d, TASK_REL);
  return fail(`missing ${TASK_REL}/gen/codex (raw Codex outputs live outside Git; pass --task-dir=)`);
}
const TD = taskDir();
const rows = fs.readFileSync(path.join(TD, 'gen/codex/codex.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));

// ---------- the accepted Codex sources (one logged call each) ----------
// Surface sets. frame = metres the prompt's frame covers horizontally (the scale). Axis modes: {mode: 'full', [patch: false]} |
// {mode: 'lines', polarity} (gap / furrow lines). flatten: the low-frequency lighting correction is eligible. cls: the height / finish
// class. (The tactile blocks: the source frames one 300 mm block whose outer margins add up to one dot / bar pitch, measured: it wraps at
// the pitch as generated.)
const SURFACES = {
  gravel: {id: 'TEX_GRAVEL', attempt: 1, sha256: 'bd1f3b35f68d8e7c8cba9eb9783f1b2988e30a85e53c5cbc01cfc16395601172', cls: 'gravel', frame: 1.2, u: {mode: 'full'}, v: {mode: 'lines', polarity: 'dark'}, flatten: true,
    subject: 'pale grey-white crushed granite gravel raked into parallel ripple furrows (top-down, tileable)', use: 'Stone Garden: the raked gravel beds (karesansui)'},
  moss: {id: 'TEX_MOSS', attempt: 1, sha256: 'c205583e2e2312f71ac626beb507fec6cb41e3255a15947ef51b97e323156f6d', cls: 'moss', frame: 1.0, u: {mode: 'full'}, v: {mode: 'full'}, flatten: true,
    subject: 'dense low cushion / star moss groundcover with a few dwarf grass blades (top-down, tileable)', use: 'Stone Garden / Hill Court: moss islands and planting beds'},
  soil: {id: 'TEX_SOIL', attempt: 1, sha256: '354e7cf054046e669cb8365d741befb2a7d0f7f0fafcf56989f62b2988ef524f', cls: 'soil', frame: 1.2, u: {mode: 'full'}, v: {mode: 'full'}, flatten: true,
    subject: 'freshly tilled dark loamy farm soil with clods, pebbles and straw bits (top-down, tileable)', use: 'Roof Farm: raised beds and the dry paddy basin'},
  paver: {id: 'TEX_PAVER', attempt: 1, sha256: 'd24e54d0ac351cf76dc2e41add2e6dfcbf7d55e3ea85d18bcc4616078ec3e852', cls: 'stone', frame: 0.6, u: {mode: 'full'}, v: {mode: 'full'}, flatten: true,
    subject: 'flame-finished pale grey speckled granite paving slab face, no joints (tileable)', use: 'stepping stones, plaza pavers, cube seats'},
  granite: {id: 'TEX_GRANITE', attempt: 1, sha256: 'a111ed6e57c0c7e754a8eae47540db9dd2c2e8914c6a27ca94cf47b6dcdb340e', cls: 'granite', frame: 0.8, u: {mode: 'full'}, v: {mode: 'full'}, flatten: false,
    subject: 'weathered coarse grey granite face with lichen spots and moss-stained hollows (tileable)', use: 'the hand-built stone lantern, water basin, feature stones and footings'},
  decking: {id: 'TEX_DECKING', attempt: 1, sha256: '8c4c0b29a668436b36c9fe58a1050f29c98edb6362932d0a02e7a207afa55592', cls: 'wood', frame: 1.2, u: {mode: 'full'}, v: {mode: 'lines', polarity: 'dark'}, flatten: true,
    subject: 'weathered silver-grey hardwood deck boards running along u, narrow dark gaps (top-down, tileable)', use: 'Rill Terrace deck, bell-frame plinth, timber benches'},
  bamboo: {id: 'TEX_BAMBOO', attempt: 1, sha256: '15644eae34757b293110a3331b0dd02f8298a2aca193dcbca97927e94a105154', cls: 'bamboo', frame: 1.8, u: {mode: 'lines', polarity: 'dark'}, v: {mode: 'full'}, flatten: true,
    subject: 'garden fence panel of vertical whole bamboo poles with two lashed split-bamboo rails (straight-on; tiles along u)', use: 'Stone Garden bamboo screen and fences'},
  tactileDot: {id: 'TEX_TACTILE_DOT', attempt: 1, sha256: '4ce4eb321e41da1abf525994ec89daa4ada701bbc29fcd75687b5645d4cfeeb0', cls: 'tactile', frame: 0.3, u: {mode: 'full', patch: false}, v: {mode: 'full', patch: false}, flatten: true,
    subject: 'one 300 mm yellow tactile warning block face, 5 x 5 truncated domes (top-down)', use: 'tactile warning blocks at platform edges, stair heads and gates'},
  // (one block per repeat; the bars' rounded ends at the block edges are the real gap between blocks, so the wrap is never patched)
  tactileLine: {id: 'TEX_TACTILE_LINE', attempt: 1, sha256: '3b4882996d831feb49e5e0a28685561a47840db12cf7818089a2ba656354af94', cls: 'tactile', frame: 0.3, u: {mode: 'full', patch: false}, v: {mode: 'full', patch: false}, flatten: true,
    subject: 'one 300 mm yellow tactile guiding block face, 4 raised bars along v with rounded ends (top-down)', use: 'tactile guiding lines from the gates to the concourses'},
  bronze: {id: 'TEX_BRONZE', attempt: 1, sha256: 'b9f924b48b0f1cc7e839751b7549614ca59144ebd79d80d646bb03fbf5d20fc9', cls: 'bronze', frame: 0.5, u: {mode: 'full'}, v: {mode: 'full'}, flatten: false,
    subject: 'aged cast bronze with mottled blue-green verdigris patina (tileable)', use: 'the hand-built bells and the armillary sundial rings'},
  brass: {id: 'TEX_BRASS', attempt: 1, sha256: '932e0759de2fcb16540795c602a74fc2f8f7072ae391429b0277681a280e8861', cls: 'brass', frame: 0.4, u: {mode: 'full'}, v: {mode: 'full'}, flatten: true,
    subject: 'warm brushed brass, fine horizontal brushing, subtle tarnish (tileable)', use: 'the brass Meeting Clock column, bezels and rails'},
  pewter: {id: 'TEX_PEWTER', attempt: 1, sha256: '6880eee174cf1acbbe0f14da81b6828ca1b09f43a471f93a61aca9b30267bc90', cls: 'pewter', frame: 0.4, u: {mode: 'full'}, v: {mode: 'full'}, flatten: true,
    subject: 'cast pewter / dark nickel satin metal with faint mottling (tileable)', use: 'the pewter Meeting Clock lattice and clock box'},
  deckSteel: {id: 'TEX_DECK_STEEL', attempt: 1, sha256: 'a2fe956e9d6052681dbc66dcdb620aacc303c75f360b7698ed4f8a08904ec75e', cls: 'paintedSteel', frame: 1.2, u: {mode: 'lines', polarity: 'dark'}, v: {mode: 'full'}, flatten: true,
    subject: 'underside of dark charcoal painted trapezoidal ribbed steel roof deck, ribs along v (tileable)', use: 'the canopy decking between the skylight strips, truss soffits'},
  terrazzo: {id: 'TEX_TERRAZZO', attempt: 1, sha256: 'afe52fcbf581f086dc8e67b7ea9cfd37bad9e2ef56b324b8a8150db33bc5afa1', cls: 'terrazzo', frame: 1.2, u: {mode: 'full'}, v: {mode: 'full'}, flatten: true,
    subject: 'polished pale terrazzo, off-white matrix with small grey / white / ochre chips, no strips (tileable)', use: 'the concourse and plaza floors'},
};
const WASHI = {id: 'TEX_WASHI', attempt: 1, sha256: '40eebd64eeb1ea3758551b0e1e3ef1114b60127d5ba8b2c441c02de3e89f6552', cls: 'paper', frame: 0.4, size: 512, flatten: true,
  subject: 'thin pale translucent washi paper with long plant fibres (tileable; tinted by code)', use: 'the hanging paper lanterns (tinted red at runtime)'};
// Art atlas (2048 x 2048): posters 512 x 768 (3 x 2), noren 512 x 512 (right column), chalkboard 1536 x 512 + locker door 512 x 512 (bottom row).
const ART_W = 2048, ART_H = 2048;
const ART = {
  posterTea: {id: 'ART_POSTER_TEA', attempt: 1, sha256: '191a2954335988cafd32ef4fa47db571c88be6c37e1efc88c1a32eb7f9a45e98', rect: [0, 0, 512, 768], subject: 'poster: a fictional bottled green tea (mid-century graphic style, no text)'},
  posterTravel: {id: 'ART_POSTER_TRAVEL', attempt: 1, sha256: '76940a44d7bbdfc3805bf7da5b1814ee9eef21552ae9fed7c42c62757d3f3980', rect: [512, 0, 512, 768], subject: 'poster: a fictional scenic railway, train on a stone viaduct (no text)'},
  posterNoodle: {id: 'ART_POSTER_NOODLE', attempt: 1, sha256: '9559abceb1d849acaea4fc8e6e7d3532538cb4f0bc1e0bd13fa1abd08110ca46', rect: [1024, 0, 512, 768], subject: 'poster: a fictional instant noodle cup (pop graphic style, no text)'},
  posterLotion: {id: 'ART_POSTER_LOTION', attempt: 1, sha256: '525a796210de387e21d94a62b6bfb3027ac69565069a2b8ec158f01b904fb793', rect: [0, 768, 512, 768], subject: 'poster: a fictional skin lotion with blossom petals (no text)'},
  posterCamera: {id: 'ART_POSTER_CAMERA', attempt: 1, sha256: '638c3300342d08b43217381c6ebbf464ea0e9f1c36aa4099738379f467f82958', rect: [512, 768, 512, 768], subject: 'poster: a fictional compact film camera on diagonal stripes (no text)'},
  posterFestival: {id: 'ART_POSTER_FESTIVAL', attempt: 1, sha256: '9caaf1317e8a45ae69c5c7aa58cee0a4b8c2139c7acf1c8329e2eeb29b04c11b', rect: [1024, 768, 512, 768], subject: 'poster: a fictional harbour fireworks festival (woodblock style, no text)'},
  norenIndigo: {id: 'ART_NOREN_INDIGO', attempt: 1, sha256: '09ea42831fda347c08a3ebf3a085c49e1446fd468008423eee498d23a970f8f8', rect: [1536, 0, 512, 512], subject: 'noren print: indigo cotton, white noodle-bowl-and-steam motif (no text)'},
  norenOchre: {id: 'ART_NOREN_OCHRE', attempt: 1, sha256: 'c629d2244ca8c6e04a2f4d39b9aa260ea41b8a87e5811f7e496cf5fb47dc8ee0', rect: [1536, 512, 512, 512], subject: 'noren print: ochre cotton, brown dumpling-skewer-and-blossom motif (no text)'},
  norenCharcoal: {id: 'ART_NOREN_CHARCOAL', attempt: 2, sha256: '0a6dad84668aed82040cd3930f8a87cdbb9e5bff99df519a8d2a72f6b1d1eba7', rect: [1536, 1024, 512, 512], subject: 'noren print: charcoal cotton, off-white rice-ball-and-chopsticks motif (no text)'},
  chalkboard: {id: 'ART_CHALKBOARD', attempt: 1, sha256: 'c8ec27893fd643622bbe92bc4e6fae6a033feac838352c85c71ffc7ee99dfebd', rect: [0, 1536, 1536, 512], subject: 'a blank wiped chalkboard surface (chalk messages are drawn by code)'},
  lockerDoor: {id: 'ART_LOCKER', attempt: 1, sha256: 'f9db7e1bc21ddfea75adcfa021541c83d2f08ff4896e727778b25668601a385f', rect: [1536, 1536, 512, 512], subject: 'a blank painted-steel coin-locker door face: keyhole lock, empty number plate (numbers are code)'},
};
const DIAL_W = 2048, DIAL_H = 1024;
const DIALS = {
  brass: {id: 'ART_DIAL_BRASS', attempt: 1, sha256: 'd5f475341b60f05b9143fed03286073d12ebfc65cbf68966ca051a4a4e345174', rect: [0, 0, 1024, 1024], subject: 'round cream enamel clock dial, brass bezel and bar markers, NO hands (the hands are code)'},
  pewter: {id: 'ART_DIAL_PEWTER', attempt: 1, sha256: '78273203dbd61ae25c3738873bc3d39df9121169dafbcd1826e83b0d163f48ca', rect: [1024, 0, 1024, 1024], subject: 'square silver-grey sunburst clock dial in a stepped pewter frame, bar markers, NO hands'},
};
const CREST = {id: 'DECAL_CREST', attempt: 1, sha256: 'cf3cee3d80bbda7293a87b0558baa209b9a99f58731ce4ee5618c60c54d52a3c', size: 512, subject: "the gardeners' crest: an original leaf inside a gear-tooth ring, one colour (alpha derived)"};

/**
 * Per-class relief / finish. bands = [[fine blur m, base blur m, amplitude m per standard deviation], ...] of the luminance band-pass
 * height; rough = [lo, hi] (darker than its surroundings -> rougher); metal = 'none' | 'all' | 'bronze' (verdigris pixels non-metal);
 * ao = [cavity gain per metre, blur radius px, floor].
 */
const CLASS = {
  gravel: {bands: [[0.002, 0.01, 0.0015], [0.02, 0.1, 0.006]], rough: [0.85, 0.95], metal: 'none', ao: [120, 6, 0.4]},
  moss: {bands: [[0.002, 0.01, 0.0015], [0.015, 0.06, 0.004]], rough: [0.86, 0.97], metal: 'none', ao: [120, 6, 0.45]},
  soil: {bands: [[0.002, 0.01, 0.0015], [0.015, 0.06, 0.005]], rough: [0.9, 0.99], metal: 'none', ao: [120, 6, 0.4]},
  stone: {bands: [[0.001, 0.006, 0.0003], [0.006, 0.03, 0.0008]], rough: [0.6, 0.75], metal: 'none', ao: [200, 5, 0.5]},
  granite: {bands: [[0.002, 0.012, 0.0008], [0.01, 0.05, 0.002]], rough: [0.7, 0.9], metal: 'none', ao: [160, 6, 0.45]},
  wood: {bands: [[0.001, 0.006, 0.0003], [0.008, 0.04, 0.0015]], rough: [0.7, 0.86], metal: 'none', ao: [160, 6, 0.4]},
  bamboo: {bands: [[0.001, 0.006, 0.0003], [0.006, 0.03, 0.002]], rough: [0.42, 0.6], metal: 'none', ao: [160, 6, 0.4]},
  tactile: {bands: [[0.002, 0.01, 0.0006], [0.006, 0.03, 0.002]], rough: [0.6, 0.75], metal: 'none', ao: [160, 5, 0.5]},
  bronze: {bands: [[0.001, 0.005, 0.0001], [0.004, 0.02, 0.0003]], rough: [0.38, 0.55], metal: 'bronze', ao: [200, 4, 0.6]},
  brass: {bands: [[0.0005, 0.003, 0.00005], [0.004, 0.02, 0.0001]], rough: [0.3, 0.42], metal: 'all', ao: [200, 4, 0.7]},
  pewter: {bands: [[0.0005, 0.003, 0.00008], [0.004, 0.02, 0.0002]], rough: [0.36, 0.5], metal: 'all', ao: [200, 4, 0.7]},
  paintedSteel: {bands: [[0.002, 0.01, 0.0003], [0.02, 0.1, 0.006]], rough: [0.6, 0.8], metal: 'none', ao: [80, 8, 0.4]},
  terrazzo: {bands: [[0.001, 0.006, 0.0001]], rough: [0.26, 0.4], metal: 'none', ao: [200, 4, 0.7]},
};

// ---------- source verification (the Codex log, the byte-exact raw, the frozen prompt) ----------
function source(s) {
  const res = rows.filter(r => r.phase === 'result' && r.id === s.id && r.attempt === s.attempt && r.status === 'ok');
  if (res.length !== 1) fail(`${s.id}: expected one ok result row for attempt ${s.attempt}, found ${res.length}`);
  const r = res[0];
  if (r.imageGenGenerations !== 1) fail(`${s.id} a${s.attempt}: the session rollout does not show exactly one image_gen generation`);
  if (s.sha256 && r.sha256 !== s.sha256) fail(`${s.id} a${s.attempt}: pinned sha256 ${s.sha256} != logged ${r.sha256}`);
  const intent = rows.filter(x => x.phase === 'intent' && x.id === s.id && x.attempt === s.attempt);
  if (intent.length !== 1 || intent[0].at > r.at) fail(`${s.id} a${s.attempt}: no single intent row before its result`);
  const file = `${s.id}-a${s.attempt}.png`;
  const raw = fs.readFileSync(path.join(TD, 'assets-raw/codex', file));
  if (sha(raw) !== r.sha256 || raw.length !== r.bytes) fail(`${file} does not match its log row`);
  const promptRel = `runs/${s.id}-a${s.attempt}/prompt.txt`;
  const frozen = fs.readFileSync(path.join(TD, 'gen/codex', promptRel), 'utf8');
  const full = frozen.endsWith('\n') ? frozen.slice(0, -1) : frozen;
  if (sha(Buffer.from(full)) !== intent[0].promptSha256) fail(`${promptRel} differs from the logged prompt`);
  if (!/^[0-9a-f-]{36}$/.test(r.session ?? '')) fail(`${s.id}: no Codex session id`);
  return {raw, rec: {
    codex: {generator: GENERATOR, id: s.id, attempt: s.attempt, session: r.session, requested: intent[0].at, finished: r.at, seconds: r.elapsedS, imageGenGenerations: r.imageGenGenerations,
      conditionedOnSha256: intent[0].conditionedOnSha256 ?? null},
    prompt: {file: promptRel, sha256: intent[0].promptSha256},
    source: {file, sha256: r.sha256, bytes: raw.length, size: r.size}}};
}

// ---------- numeric helpers (deterministic; wrap-around where the image is periodic) ----------
const lumOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const s2l = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const l2s = c => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)));
const median = a => { const s = Float64Array.from(a).sort(); return s.length ? s[s.length >> 1] : 0; };
const r3 = v => Math.round(v * 1000) / 1000;
const r4 = v => Math.round(v * 10000) / 10000;
const cosW = (d, B) => 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, d) / B));
function boxWrap(src, w, h, r) {
  if (r < 1) return Float32Array.from(src);
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), k = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const o = y * w; let s = 0;
    for (let d = -r; d <= r; d++) s += src[o + ((d % w) + w) % w];
    for (let x = 0; x < w; x++) { tmp[o + x] = s / k; s += src[o + (x + r + 1) % w] - src[o + ((x - r) % w + w) % w]; }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let d = -r; d <= r; d++) s += tmp[(((d % h) + h) % h) * w + x];
    for (let y = 0; y < h; y++) { out[y * w + x] = s / k; s += tmp[((y + r + 1) % h) * w + x] - tmp[(((y - r) % h + h) % h) * w + x]; }
  }
  return out;
}
const blurWrap = (src, w, h, r) => (r < 1 ? Float32Array.from(src) : boxWrap(boxWrap(boxWrap(src, w, h, r), w, h, r), w, h, r));
function highPass(p, win) {
  const n = p.length, r = win >> 1, out = new Float64Array(n), buf = new Float64Array(2 * r + 1);
  for (let i = 0; i < n; i++) {
    for (let d = -r; d <= r; d++) buf[d + r] = p[Math.min(n - 1, Math.max(0, i + d))];
    buf.sort(); out[i] = p[i] - buf[r];
  }
  return out;
}
/** Row (v) / column (u) luminance means. */
function profiles(rgb, w, h) {
  const prow = new Float64Array(h), pcol = new Float64Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 3, v = lumOf(rgb[i], rgb[i + 1], rgb[i + 2]); prow[y] += v / w; pcol[x] += v / h; }
  return {prow, pcol};
}
/** Strong lines of a signed profile (features positive): weighted centroids of the runs above 4 x MAD, >= 35 % of the top half's peak. */
function strongLines(score) {
  const n = score.length, mad = median(Array.from(score, Math.abs)), thr = Math.max(2, 4 * mad), runs = [];
  for (let i = 0; i < n;) {
    if (score[i] > thr) { let j = i, sw = 0, sx = 0, peak = 0; for (; j < n && score[j] > thr; j++) { sw += score[j]; sx += score[j] * j; peak = Math.max(peak, score[j]); } runs.push({at: sx / sw, peak}); i = j; }
    else i++;
  }
  const top = median(runs.map(r => r.peak).sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(runs.length / 2))));
  return runs.filter(r => r.peak >= 0.35 * top);
}
/** Wrap seam vs interior neighbours (mean abs grey difference, 0..255). */
function seamCheck(rgb, W, H) {
  const g = (x, y) => { const i = (y * W + x) * 3; return lumOf(rgb[i], rgb[i + 1], rgb[i + 2]); };
  const col = (a, b) => { let s = 0; for (let y = 0; y < H; y++) s += Math.abs(g(a, y) - g(b, y)); return s / H; };
  const row = (a, b) => { let s = 0; for (let x = 0; x < W; x++) s += Math.abs(g(x, a) - g(x, b)); return s / W; };
  let mLR = 0, mTB = 0;
  for (let x = 0; x + 1 < W; x += 3) mLR += col(x, x + 1); mLR /= Math.ceil((W - 1) / 3);
  for (let y = 0; y + 1 < H; y += 3) mTB += row(y, y + 1); mTB /= Math.ceil((H - 1) / 3);
  const r1 = v => Math.round(v * 10) / 10;
  return {seamLR: r1(col(W - 1, 0)), meanLR: r1(mLR), ratioLR: r3(col(W - 1, 0) / Math.max(0.1, mLR)), seamTB: r1(row(H - 1, 0)), meanTB: r1(mTB), ratioTB: r3(row(H - 1, 0) / Math.max(0.1, mTB))};
}
function lowField(rgb, W, H) {
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = lumOf(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
  const r = Math.round(Math.min(W, H) / 9), f = blurWrap(blurWrap(L, W, H, r), W, H, r);
  let lo = Infinity, hi = -Infinity, s = 0;
  for (const v of f) { lo = Math.min(lo, v); hi = Math.max(hi, v); s += v; }
  return {field: f, range: r3((hi - lo) / (s / f.length))};
}
/** Wrap-exact resize: the 3 x 3 tiled image -> 3 n, centre extract. */
async function wrapResize(img, w, h, n) {
  const big = new Uint8Array(9 * w * h * 3), bw = 3 * w;
  for (let ty = 0; ty < 3; ty++) for (let y = 0; y < h; y++) for (let tx = 0; tx < 3; tx++) big.set(img.subarray(y * w * 3, (y + 1) * w * 3), ((ty * h + y) * bw + tx * w) * 3);
  return sharp(big, {raw: {width: bw, height: 3 * h, channels: 3}}).resize(3 * n, 3 * n, {kernel: 'lanczos3', fit: 'fill'}).extract({left: n, top: n, width: n, height: n}).raw().toBuffer();
}

// ---------- tileable processing (crop / feather / patch / flatten / resize) ----------
async function tileable(key, s, n) {
  const src0 = source(s);
  const {data: src, info} = await sharp(src0.raw).removeAlpha().toColourspace('srgb').raw().toBuffer({resolveWithObject: true});
  const W = info.width, H = info.height;
  const {prow, pcol} = profiles(src, W, H);
  const ax = {};
  for (const a of ['u', 'v']) {
    const c = s[a] ?? {mode: 'full'}, len = a === 'u' ? W : H, prof = a === 'u' ? pcol : prow;
    if (c.mode === 'full') { ax[a] = {mode: 'full', start: 0, size: len, feather: 0, mPerPx: s.frame / W, why: 'the full frame'}; continue; }
    const pol = c.polarity === 'light' ? 1 : -1;
    const score = Float64Array.from(highPass(prof, 41), v => v * pol);
    if (c.mode !== 'lines') fail(`${key}: ${a}: unknown axis mode ${c.mode}`);
    const L = strongLines(score).map(l => l.at).filter(x => x >= 8 && x <= len - 1);
    if (L.length < 2) fail(`${key}: ${a}: expected >= 2 gap lines, found ${L.length}`);
    const x0 = Math.round(L[0]), x1 = Math.round(L[L.length - 1]);
    ax[a] = {mode: 'lines', start: x0, size: x1 - x0, feather: Math.min(x0, 12), mPerPx: s.frame / W, lines: L.length,
      why: `from the first to the last of ${L.length} ${c.polarity} lines (${r3(L[0])} -> ${r3(L[L.length - 1])} px): the wrap lies in a line`};
  }
  const cw = ax.u.size, ch = ax.v.size, x0 = ax.u.start, y0 = ax.v.start, Bu = ax.u.feather, Bv = ax.v.feather;
  // crop + wrap feather with the source's own continuation (pixels just before the crop start)
  const TH = ch + Bv, T = new Float32Array(cw * TH * 3);
  for (let r = 0; r < TH; r++) {
    const sy = y0 - Bv + r;
    for (let x = 0; x < cw; x++) {
      const d = cw - x, w = Bu && d <= Bu ? cosW(d - 0.5, Bu) : 0;
      for (let k = 0; k < 3; k++) { const v0 = src[(sy * W + x0 + x) * 3 + k]; T[(r * cw + x) * 3 + k] = w ? (1 - w) * v0 + w * src[(sy * W + x0 - d) * 3 + k] : v0; }
    }
  }
  let work = new Float32Array(cw * ch * 3);
  for (let y = 0; y < ch; y++) {
    const d = ch - y, w = Bv && d <= Bv ? cosW(d - 0.5, Bv) : 0;
    for (let x = 0; x < cw; x++) for (let k = 0; k < 3; k++) { const v0 = T[((y + Bv) * cw + x) * 3 + k]; work[(y * cw + x) * 3 + k] = w ? (1 - w) * v0 + w * T[((Bv - d) * cw + x) * 3 + k] : v0; }
  }
  const toU8 = f => Uint8Array.from(f, v => Math.round(Math.min(255, Math.max(0, v))));
  const plain = toU8(work);
  // full-frame axes: a wrap seam clearly worse than the interior -> a cosine-feathered band from an interior strip laid across the wrap
  const patch = {}, PB = 48;
  for (const a of ['u', 'v']) {
    if (ax[a].mode !== 'full') continue;
    const sc = seamCheck(toU8(work), cw, ch), ratio = a === 'u' ? sc.ratioLR : sc.ratioTB;
    patch[a] = {ratio, applied: ratio > 1.25 && s[a]?.patch !== false, ...(s[a]?.patch === false ? {disabled: 'one block per repeat: its own edge is the joint'} : {})};
    if (!patch[a].applied) continue;
    const nn = a === 'u' ? cw : ch, at = Math.round(0.5 * nn);
    patch[a].bandAt = at; patch[a].band = PB;
    const next = Float32Array.from(work);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const p = a === 'u' ? x : y, o = p >= nn - PB ? p - nn : p < PB ? p : null;
      if (o === null) continue;
      const al = cosW(Math.abs(o + 0.5), PB), sx = a === 'u' ? at + o : x, sy = a === 'u' ? y : at + o;
      for (let k = 0; k < 3; k++) next[(y * cw + x) * 3 + k] = (1 - al) * work[(y * cw + x) * 3 + k] + al * work[(sy * cw + sx) * 3 + k];
    }
    work = next;
  }
  const workU8 = toU8(work);
  const low = lowField(workU8, cw, ch);
  const flatten = {eligible: !!s.flatten, threshold: {lowRange: 0.08}, before: low.range, applied: false};
  if (s.flatten && low.range > 0.08) {
    const f = low.field, mean = f.reduce((x, y) => x + y, 0) / f.length;
    for (let i = 0; i < cw * ch; i++) { const gain = mean / Math.max(1, f[i]); for (let k = 0; k < 3; k++) workU8[i * 3 + k] = l2s(s2l(workU8[i * 3 + k]) * gain); }
    flatten.applied = true;
  }
  const rgb = await wrapResize(workU8, cw, ch, n), plainRgb = await wrapResize(plain, cw, ch, n);
  flatten.after = lowField(rgb, n, n).range;
  const span = [r4(cw * ax.u.mPerPx), r4(ch * ax.v.mPerPx)];
  return {src0, W, H, ax, patch, flatten, rgb, seamBefore: seamCheck(plainRgb, n, n), seamAfter: seamCheck(rgb, n, n), span,
    crop: {x: x0, y: y0, w: cw, h: ch}};
}

// ---------- surface sets: + height / normal / ORM ----------
async function surfaceSet(key, s) {
  const t = await tileable(key, s, N);
  const C = CLASS[s.cls];
  const NN = N * N, rgb = t.rgb;
  const tU = t.span[0] / N, tV = t.span[1] / N, texel = Math.min(tU, tV);
  const L = new Float32Array(NN);
  for (let i = 0; i < NN; i++) L[i] = lumOf(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) / 255;
  const Hm = new Float32Array(NN);
  for (const [fb, bb, amp] of C.bands) {
    const a = blurWrap(L, N, N, Math.max(1, Math.round(fb / texel / 2))), b = blurWrap(L, N, N, Math.max(2, Math.round(bb / texel / 2)));
    let sd = 0; for (let i = 0; i < NN; i++) sd += (a[i] - b[i]) ** 2; sd = Math.sqrt(sd / NN) || 1;
    for (let i = 0; i < NN; i++) Hm[i] += amp * Math.max(-3, Math.min(3, (a[i] - b[i]) / sd));
  }
  const Hs = blurWrap(Hm, N, N, 1), cavity = blurWrap(Hm, N, N, C.ao[1]);
  const Lb3 = blurWrap(L, N, N, 3), Lb12 = blurWrap(L, N, N, 12);
  let tSd = 0; for (let i = 0; i < NN; i++) tSd += (Lb12[i] - Lb3[i]) ** 2; tSd = Math.sqrt(tSd / NN) || 1;
  const nrm = Buffer.alloc(NN * 3), orm = Buffer.alloc(NN * 3);
  let patinaPx = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const dx = (Hs[y * N + (x + 1) % N] - Hs[y * N + (x - 1 + N) % N]) / (2 * tU), dy = (Hs[((y + 1) % N) * N + x] - Hs[((y - 1 + N) % N) * N + x]) / (2 * tV);
    const l = Math.hypot(dx, dy, 1);
    nrm[i * 3] = Math.round((-dx / l * 0.5 + 0.5) * 255); nrm[i * 3 + 1] = Math.round((dy / l * 0.5 + 0.5) * 255); nrm[i * 3 + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
    const ao = Math.min(1, Math.max(C.ao[2], 1 - Math.max(0, cavity[i] - Hm[i]) * C.ao[0]));
    const tt = Math.min(1, Math.max(0, 0.5 + 0.5 * (Lb12[i] - Lb3[i]) / tSd));
    let rough = C.rough[0] + (C.rough[1] - C.rough[0]) * tt, metal = C.metal === 'all' ? 1 : 0;
    if (C.metal === 'bronze') {
      // verdigris (this source's muted olive-teal: green >= red, e.g. rgb 106 111 79; the bronze runs g - r ~ -20..-30) is a mineral
      // crust: not metal, rough; the bronze between it stays metal
      const r8 = rgb[i * 3], g8 = rgb[i * 3 + 1];
      const pat = Math.min(1, Math.max(0, (g8 - r8 + 10) / 20));
      metal = 1 - pat; rough = rough + (0.82 - rough) * pat;
      if (pat > 0.5) patinaPx++;
    }
    orm[i * 3] = Math.round(ao * 255); orm[i * 3 + 1] = Math.round(Math.min(1, rough) * 255); orm[i * 3 + 2] = Math.round(metal * 255);
  }
  const colorJpg = await sharp(rgb, {raw: {width: N, height: N, channels: 3}}).jpeg({quality: Q.color, mozjpeg: true, chromaSubsampling: '4:2:0'}).toBuffer();
  const normalJpg = await sharp(nrm, {raw: {width: N, height: N, channels: 3}}).jpeg({quality: Q.normal, mozjpeg: true, chromaSubsampling: '4:4:4'}).toBuffer();
  const ormJpg = await sharp(orm, {raw: {width: N, height: N, channels: 3}}).jpeg({quality: Q.orm, mozjpeg: true, chromaSubsampling: '4:4:4'}).toBuffer();
  if (DEBUG_DIR) { fs.mkdirSync(DEBUG_DIR, {recursive: true}); for (const [m, b] of [['color', colorJpg], ['normal', normalJpg], ['orm', ormJpg]]) fs.writeFileSync(path.join(DEBUG_DIR, `${key}-${m}.jpg`), b); }
  const colDec = await sharp(colorJpg).raw().toBuffer(), ormDec = await sharp(ormJpg).raw().toBuffer();
  const mean = [0, 0, 0]; let rough = 0, metal = 0;
  for (let i = 0; i < NN; i++) { for (let k = 0; k < 3; k++) mean[k] += s2l(colDec[i * 3 + k]) / NN; rough += ormDec[i * 3 + 1] / 255 / NN; metal += ormDec[i * 3 + 2] / 255 / NN; }
  const name = key.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`), base = `${OUT_DIR_REL}/terminal-${name}`;
  const out = {color: {url: `${base}-color.jpg`, buf: colorJpg}, normal: {url: `${base}-normal.jpg`, buf: normalJpg}, orm: {url: `${base}-orm.jpg`, buf: ormJpg}};
  const rec = {use: s.use, subject: s.subject, cls: s.cls, ...t.src0.rec,
    recipe: {crop: {...t.crop, u: axisRec(t.ax.u), v: axisRec(t.ax.v)}, fullFramePatch: Object.keys(t.patch).length ? t.patch : null, lighting: t.flatten,
      resize: {width: N, height: N, kernel: 'lanczos3', fit: 'fill', wrap: '3 x 3 tiled, centre extract'},
      height: {bands: C.bands, note: '[fine blur m, base blur m, amplitude m per standard deviation] luminance band-passes'},
      normal: 'tangent space, R = -dh/dx, G = +dh/dy (image y down), B = z (build-reactor-kit.mjs convention)',
      orm: {r: 'ambient occlusion from cavity', g: `roughness ${C.rough[0]}-${C.rough[1]} (darker than its surroundings -> rougher)`, b: C.metal === 'all' ? 'metalness 1 (bare metal)' : C.metal === 'bronze' ? `metalness 1 on bronze, 0 on verdigris (${patinaPx} px; roughness 0.82 there)` : 'metalness 0', ao: C.ao},
      encode: {color: {quality: Q.color, mozjpeg: true, chromaSubsampling: '4:2:0'}, normal: {quality: Q.normal, mozjpeg: true, chromaSubsampling: '4:4:4'}, orm: {quality: Q.orm, mozjpeg: true, chromaSubsampling: '4:4:4'}, metadata: 'stripped'}},
    tileCheck: {before: t.seamBefore, after: t.seamAfter, note: 'mean absolute grey difference (0..255) across the wrap seams vs neighbour rows / columns (pre-JPEG buffers); before = the plain crop'},
    spanM: {u: t.span[0], v: t.span[1]}, meanLinearAlbedo: mean.map(r4), meanRoughness: r3(rough), meanMetalness: r3(metal),
    outputs: Object.fromEntries(Object.entries(out).map(([k, o]) => [k, {url: o.url, bytes: o.buf.length, sha256: sha(o.buf), width: N, height: N, format: 'jpeg'}]))};
  return {key, s, out, rec, span: t.span, mean: mean.map(r4), rough: r3(rough), metal: r3(metal), t};
}
function axisRec(a) {
  return {mode: a.mode, cropStart: a.start, cropSize: a.size, featherPx: a.feather, mmPerPx: r4(a.mPerPx * 1000), ...(a.lines ? {lines: a.lines} : {}), why: a.why};
}

async function washiSet() {
  const t = await tileable('washi', WASHI, WASHI.size);
  const jpg = await sharp(t.rgb, {raw: {width: WASHI.size, height: WASHI.size, channels: 3}}).jpeg({quality: Q.color, mozjpeg: true, chromaSubsampling: '4:2:0'}).toBuffer();
  const dec = await sharp(jpg).raw().toBuffer(), NN = WASHI.size ** 2, mean = [0, 0, 0];
  for (let i = 0; i < NN; i++) for (let k = 0; k < 3; k++) mean[k] += s2l(dec[i * 3 + k]) / NN;
  const url = `${OUT_DIR_REL}/terminal-washi-color.jpg`;
  return {url, buf: jpg, span: t.span, mean: mean.map(r4), rec: {use: WASHI.use, subject: WASHI.subject, cls: WASHI.cls, ...t.src0.rec,
    recipe: {crop: {...t.crop, u: axisRec(t.ax.u), v: axisRec(t.ax.v)}, fullFramePatch: Object.keys(t.patch).length ? t.patch : null, lighting: t.flatten,
      resize: {width: WASHI.size, height: WASHI.size, kernel: 'lanczos3', fit: 'fill', wrap: '3 x 3 tiled, centre extract'}, encode: {quality: Q.color, mozjpeg: true, chromaSubsampling: '4:2:0', metadata: 'stripped'}},
    tileCheck: {before: t.seamBefore, after: t.seamAfter}, spanM: {u: t.span[0], v: t.span[1]}, meanLinearAlbedo: mean.map(r4),
    outputs: {color: {url, bytes: jpg.length, sha256: sha(jpg), width: WASHI.size, height: WASHI.size, format: 'jpeg'}}}};
}

/** Packs pieces ({rect}) into one JPEG atlas; UV rects in the three.js flipY convention (v = 0 at the bottom), inset half a texel. */
async function atlas(pieces, AW, AH, url) {
  const comps = [], recs = {}, uv = {};
  for (const [key, p] of Object.entries(pieces)) {
    const src0 = source(p);
    const [x, y, w, h] = p.rect;
    const m = await sharp(src0.raw).metadata();
    const buf = await sharp(src0.raw).removeAlpha().toColourspace('srgb').resize(w, h, {kernel: 'lanczos3', fit: 'cover', position: 'centre'}).raw().toBuffer();
    comps.push({input: buf, raw: {width: w, height: h, channels: 3}, left: x, top: y});
    const sa = m.width / m.height, ta = w / h;
    const crop = sa > ta ? {keepW: r4(ta / sa), keepH: 1} : {keepW: 1, keepH: r4(sa / ta)};
    uv[key] = {uv: [r4((x + 0.5) / AW), r4(1 - (y + h - 0.5) / AH), r4((x + w - 0.5) / AW), r4(1 - (y + 0.5) / AH)], aspect: r4(w / h), w, h};
    recs[key] = {subject: p.subject, ...src0.rec, rect: {x, y, w, h}, recipe: {resize: {width: w, height: h, kernel: 'lanczos3', fit: 'cover', position: 'centre', keptFraction: crop}}};
  }
  const buf = await sharp({create: {width: AW, height: AH, channels: 3, background: {r: 0, g: 0, b: 0}}}).composite(comps).toColourspace('srgb')
    .jpeg({quality: Q.art, mozjpeg: true, chromaSubsampling: '4:2:0'}).toBuffer();
  return {url, buf, uv, recs, width: AW, height: AH};
}

async function crestDecal() {
  const src0 = source(CREST), n = CREST.size;
  const {data} = await sharp(src0.raw).removeAlpha().toColourspace('srgb').resize(n, n, {kernel: 'lanczos3', fit: 'contain', background: {r: 255, g: 255, b: 255}}).raw().toBuffer({resolveWithObject: true});
  const NN = n * n, L = new Float32Array(NN);
  for (let i = 0; i < NN; i++) L[i] = lumOf(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
  const border = []; for (let i = 0; i < n; i++) border.push(L[i], L[(n - 1) * n + i], L[i * n], L[i * n + n - 1]);
  const Lw = median(border);
  let lmin = 255; for (const v of L) lmin = Math.min(lmin, v);
  const mid = (Lw + lmin) / 2, mark = [];
  for (let i = 0; i < NN; i++) if (L[i] < mid) mark.push(i);
  if (mark.length < 0.01 * NN) fail('crest: no mark found on its white ground');
  const Lm = median(mark.map(i => L[i]));
  const col = [0, 1, 2].map(k => Math.round(median(mark.map(i => data[i * 3 + k]))));
  const out = Buffer.alloc(NN * 4);
  let covered = 0;
  for (let i = 0; i < NN; i++) {
    const a = Math.min(1, Math.max(0, (Lw - L[i]) / Math.max(1, Lw - Lm)));
    out[i * 4] = col[0]; out[i * 4 + 1] = col[1]; out[i * 4 + 2] = col[2]; out[i * 4 + 3] = Math.round(a * 255);
    if (a > 0.5) covered++;
  }
  const png = await sharp(out, {raw: {width: n, height: n, channels: 4}}).png({compressionLevel: 9, adaptiveFiltering: false, palette: false}).toBuffer();
  const url = `${OUT_DIR_REL}/terminal-crest.png`;
  return {url, buf: png, color: col, rec: {subject: CREST.subject, ...src0.rec,
    recipe: {resize: {width: n, height: n, kernel: 'lanczos3', fit: 'contain', background: 'white'}, alpha: `(ground luminance ${r3(Lw)} - L) / (ground - mark median ${r3(Lm)}), clamped`, rgb: `the mark's median colour [${col.join(', ')}] everywhere`, coverage: r4(covered / NN),
      encode: {format: 'png', compressionLevel: 9}},
    outputs: {crest: {url, bytes: png.length, sha256: sha(png), width: n, height: n, format: 'png'}}}};
}

// ---------- build ----------
const sets = [];
for (const [key, s] of Object.entries(SURFACES)) sets.push(await surfaceSet(key, s));
const washi = await washiSet();
const art = await atlas(ART, ART_W, ART_H, `${OUT_DIR_REL}/terminal-art.jpg`);
const dials = await atlas(DIALS, DIAL_W, DIAL_H, `${OUT_DIR_REL}/terminal-dials.jpg`);
const crest = await crestDecal();

const outputs = [];
for (const t of sets) for (const o of Object.values(t.out)) outputs.push({path: o.url, buf: o.buf});
outputs.push({path: washi.url, buf: washi.buf}, {path: art.url, buf: art.buf}, {path: dials.url, buf: dials.buf}, {path: crest.url, buf: crest.buf});
const atlasRec = a => ({url: a.url, bytes: a.buf.length, sha256: sha(a.buf), width: a.width, height: a.height, format: 'jpeg', encode: {quality: Q.art, mozjpeg: true, chromaSubsampling: '4:2:0', metadata: 'stripped'}, pieces: a.recs});
const prov = {schema: 'last-line-derivative/1', asset: 'terminal-textures-20261128', task: TASK, lane: 'ART',
  status: "runtime derivatives (crop / seam feather / resize / derived normal + ORM / atlas packing / alpha from the white ground / JPEG or PNG; deterministic processing only) of ORIGINAL textures and art generated for this project with Codex native image_gen (owned Codex CLI, text-only prompts) under the user's authorization for the Grand Terminal level (Codex initial images, no numerical cap); provider terms apply; unapproved prototype, no licence or commercial clearance implied",
  rebuild: 'node tools/asset-pipeline/props/build-terminal-textures.mjs',
  rawStorage: `${TASK_REL}/{gen/codex/codex.jsonl, assets-raw/codex/<ID>-a<n>.png, gen/codex/runs/<ID>-a<n>/prompt.txt} (private, outside Git; independent backup with a sha256 manifest)`,
  generator: GENERATOR, tool: 'sharp (libvips) + plain JS via tools/asset-pipeline/props/build-terminal-textures.mjs',
  surfaces: Object.fromEntries(sets.map(t => [t.key, t.rec])), washi: washi.rec, art: atlasRec(art), dials: atlasRec(dials), crest: crest.rec};
const provBuf = Buffer.from(JSON.stringify(prov, null, 1) + '\n');
const hit = provBuf.toString().match(/.{0,60}(https?:|Signature=|X-Amz|Key-Pair-Id|token=|api[_-]?key|\/home\/|\/workspaces\/|~\/).{0,20}/i);
if (hit) fail(`URL / token / local-path-like string in public provenance: ...${hit[0]}...`);
outputs.push({path: PROV_REL, buf: provBuf});

const fileTs = (url, buf, w, h) => `{url: '${url}', bytes: ${buf.length}, width: ${w}, height: ${h}}`;
const pieceTs = p => `{uv: [${p.uv.join(', ')}], aspect: ${p.aspect}, width: ${p.w}, height: ${p.h}}`;
const tsText = [
  `// GENERATED by tools/asset-pipeline/props/build-terminal-textures.mjs — do not edit (task ${TASK}, lane ART).`,
  "// The Grand Terminal's ORIGINAL Codex-generated textures (Codex native image_gen sources; crop / seam feather / resize; normal + ORM",
  '// derived locally; atlas packing). Provenance assets/derivatives/terminal-textures-20261128.json. Surface sets: colour (sRGB), normal',
  '// (tangent space, +Y up) and ORM (R ao, G roughness, B metalness) JPEGs; span = metres one repeat covers (u, v); mean = the colour',
  "// map's LINEAR mean albedo; rough / metal = the ORM's means; cls = the finish class. Atlases: uv = [u0, v0, u1, v1] (three.js flipY:",
  '// v = 0 at the image bottom, inset half a texel), aspect = width / height of the piece. Dynamic content (names, numerals, chalk',
  '// messages, locker numbers, clock hands, the red lantern tint) is drawn by code over these.',
  "export type TerminalSurfaceClass = 'gravel' | 'moss' | 'soil' | 'stone' | 'granite' | 'wood' | 'bamboo' | 'tactile' | 'bronze' | 'brass' | 'pewter' | 'paintedSteel' | 'terrazzo';",
  'export interface TerminalTexFile { readonly url: string; readonly bytes: number; readonly width: number; readonly height: number }',
  'export interface TerminalSurfaceSet {',
  '  readonly color: TerminalTexFile; readonly normal: TerminalTexFile; readonly orm: TerminalTexFile; readonly span: readonly [number, number];',
  '  readonly mean: readonly [number, number, number]; readonly rough: number; readonly metal: number; readonly cls: TerminalSurfaceClass;',
  '}',
  'export interface TerminalAtlasPiece { readonly uv: readonly [number, number, number, number]; readonly aspect: number; readonly width: number; readonly height: number }',
  'export const TERMINAL_SURFACES = {',
  ...sets.map(t => `  ${t.key}: {color: ${fileTs(t.out.color.url, t.out.color.buf, N, N)}, normal: ${fileTs(t.out.normal.url, t.out.normal.buf, N, N)},\n    orm: ${fileTs(t.out.orm.url, t.out.orm.buf, N, N)}, span: [${t.span.join(', ')}], mean: [${t.mean.join(', ')}], rough: ${t.rough}, metal: ${t.metal}, cls: '${t.s.cls}'},`),
  '} as const satisfies Readonly<Record<string, TerminalSurfaceSet>>;',
  'export type TerminalSurfaceKey = keyof typeof TERMINAL_SURFACES;',
  `/** The paper lanterns' washi (colour only; tinted red and lit from inside by code). */`,
  `export const TERMINAL_WASHI = {color: ${fileTs(washi.url, washi.buf, WASHI.size, WASHI.size)}, span: [${washi.span.join(', ')}], mean: [${washi.mean.join(', ')}]} as const;`,
  '/** Posters / noren prints / the blank chalkboard / the blank locker-door face. */',
  `export const TERMINAL_ART = {file: ${fileTs(art.url, art.buf, ART_W, ART_H)}, pieces: {`,
  ...Object.entries(art.uv).map(([k, p]) => `  ${k}: ${pieceTs(p)},`),
  '}} as const satisfies {readonly file: TerminalTexFile; readonly pieces: Readonly<Record<string, TerminalAtlasPiece>>};',
  'export type TerminalArtKey = keyof typeof TERMINAL_ART.pieces;',
  `export const TERMINAL_POSTERS = [${Object.keys(ART).filter(k => k.startsWith('poster')).map(k => `'${k}'`).join(', ')}] as const satisfies readonly TerminalArtKey[];`,
  `export const TERMINAL_NOREN = [${Object.keys(ART).filter(k => k.startsWith('noren')).map(k => `'${k}'`).join(', ')}] as const satisfies readonly TerminalArtKey[];`,
  '/** The two Meeting Clocks\' handless dials (brass: round, the corners outside the circle unused; pewter: square). */',
  `export const TERMINAL_DIALS = {file: ${fileTs(dials.url, dials.buf, DIAL_W, DIAL_H)}, pieces: {`,
  ...Object.entries(dials.uv).map(([k, p]) => `  ${k}: ${pieceTs(p)},`),
  '}} as const satisfies {readonly file: TerminalTexFile; readonly pieces: Readonly<Record<string, TerminalAtlasPiece>>};',
  "/** The gardeners' crest: one colour (rgb 0..255) with alpha. */",
  `export const TERMINAL_CREST = {file: ${fileTs(crest.url, crest.buf, CREST.size, CREST.size)}, color: [${crest.color.join(', ')}]} as const;`,
  '',
].join('\n');

// CREDITS.md: the marked section
const credPath = path.join(PUB, CREDITS_REL);
const credSrc = fs.readFileSync(credPath, 'utf8');
const all = [...Object.values(SURFACES), WASHI, ...Object.values(ART), ...Object.values(DIALS), CREST];
const firstTry = all.every(s => s.attempt === 1);
const credSection = [CREDITS_BEGIN, '## Grand Terminal: surface textures, poster / noren / chalkboard / locker art, clock dials, crest', '',
  `Original textures and flat artwork generated for this project with Codex native image generation (the owned Codex CLI's built-in image_gen tool, text-only prompts), one logged call per source (${all.length} accepted calls${firstTry ? ', each accepted at its first call' : ''}), under the user's authorization for the Grand Terminal level (task ${TASK}). The posters, prints and dials are fictional designs with no text; no real names, logos or artwork were used as inputs. Runtime derivatives by \`tools/asset-pipeline/props/build-terminal-textures.mjs\` (deterministic processing only: crop, seam feather, resize, normal / ORM maps derived locally, atlas packing, the crest's alpha from its white ground; provenance: \`assets/derivatives/terminal-textures-20261128.json\`). Provider terms apply; unapproved prototypes, no licence or commercial clearance implied. Raw masters, prompts and the generation log are kept outside Git.`, '',
  ...sets.map(t => `- \`${OUT_DIR_REL}/terminal-${t.key.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`)}-{color,normal,orm}.jpg\` — ${t.s.subject}`),
  `- \`${washi.url}\` — ${WASHI.subject}`,
  `- \`${art.url}\` — atlas: six fictional posters, three noren prints, a blank chalkboard, a blank locker-door face`,
  `- \`${dials.url}\` — the two Meeting Clocks' handless dials (brass round, pewter square)`,
  `- \`${crest.url}\` — ${CREST.subject}`, CREDITS_END].join('\n');
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const credRe = new RegExp(`${esc(CREDITS_BEGIN)}[\\s\\S]*?${esc(CREDITS_END)}`);
const credText = credRe.test(credSrc) ? credSrc.replace(credRe, credSection) : `${credSrc.replace(/\n*$/, '\n')}\n${credSection}\n`;
outputs.push({path: CREDITS_REL, buf: Buffer.from(credText)});

const allow = JSON.parse(fs.readFileSync(ALLOW, 'utf8'));
if (allow.schema !== 'terminal-state-public-inputs-v1' || !Array.isArray(allow.files)) fail('unknown public-input policy schema');
const mine = new Set(outputs.map(f => f.path));
const nextAllow = {...allow, files: [...allow.files.filter(f => !mine.has(f.path) && !f.path.startsWith(`${OUT_DIR_REL}/terminal-`)),
  ...outputs.map(f => ({path: f.path, bytes: f.buf.length, sha256: sha(f.buf)}))].sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0))};
const allowText = JSON.stringify(nextAllow, null, 2) + '\n';

console.log(JSON.stringify({task: TASK, sets: sets.map(t => ({key: t.key, crop: `${t.t.crop.x},${t.t.crop.y} ${t.t.crop.w}x${t.t.crop.h}`, modes: `${t.t.ax.u.mode}/${t.t.ax.v.mode}`, span: t.span, mean: t.mean, rough: t.rough, metal: t.metal,
  seam: `LR ${t.t.seamBefore.ratioLR} -> ${t.t.seamAfter.ratioLR}, TB ${t.t.seamBefore.ratioTB} -> ${t.t.seamAfter.ratioTB}`, patch: Object.fromEntries(Object.entries(t.t.patch).map(([a, p]) => [a, `${p.ratio}${p.applied ? ' patched' : ''}`])),
  flatten: `${t.t.flatten.before}${t.t.flatten.applied ? ' -> ' + t.t.flatten.after : ''}`})),
  washi: {span: washi.span, mean: washi.mean}, crest: crest.color, files: outputs.length,
  textureBytes: outputs.filter(o => /\.(jpg|png)$/.test(o.path)).reduce((n, o) => n + o.buf.length, 0)}, null, 1));

if (CHECK) {
  const diff = [...outputs.filter(f => !fs.existsSync(path.join(PUB, f.path)) || !fs.readFileSync(path.join(PUB, f.path)).equals(f.buf)).map(f => f.path),
    ...(fs.existsSync(path.join(root, TS_REL)) && fs.readFileSync(path.join(root, TS_REL), 'utf8') === tsText ? [] : [TS_REL]),
    ...(fs.readFileSync(ALLOW, 'utf8') === allowText ? [] : ['tools/release/public-inputs.json'])];
  if (diff.length) fail(`out of date: ${diff.join(', ')}`);
  console.log('build-terminal-textures: public files match a fresh build');
  process.exit(0);
}
if (DRY) process.exit(0);
fs.mkdirSync(path.join(PUB, OUT_DIR_REL), {recursive: true});
for (const o of outputs) fs.writeFileSync(path.join(PUB, o.path), o.buf);
fs.writeFileSync(path.join(root, TS_REL), tsText);
fs.writeFileSync(ALLOW, allowText);
console.log('build-terminal-textures: wrote', outputs.length, 'public files,', TS_REL, 'tools/release/public-inputs.json');
