// Task studio-station-city-level-20261128-205735-01 (lane ARCH): THE GRAND TERMINAL's CANOPY — the immense striped steel-and-glass roof
// over the train hall, and the glazed gables that close its ends. An original design (no real station's truss count, spacing or
// dimensions): parallel arched space-truss rows across the hall every ~7.5 m (a readable "ruler" along the platforms), purlins along
// the hall, and in every bay ribbed metal decking either side of a long glazed strip (striped daylight on the platforms), the two end
// bays glazed full width (bright ends), a few seeded missing deck panels and broken-out panes (light shafts).
//
// The profile follows the hall band's vault (gen/terminal/carve.ts `vault`): an ellipse from the springing line along both building
// faces (springY) to the crown (apexY) over the hall's centre line. The skin is drawn SKIN_DROP under that ellipse, always under the
// band ceiling (ceil = ellipse at the cell centre + 0.5 m), so rays, the flashlight and the light field terminate inside the hall.
//
// PURE plan (canopyPlan: deterministic from the layout seed, shared with the skylight bake's glazed mask) + geometry (buildCanopy:
// merged TMesh per part and 48 m chunk along the hall). Every part is tagged with every storey (the canopy is seen over the top from
// every storey that sees the hall, the Mall roof's rule).

import type {StationLayout} from '../gen/stationTypes';
import type {TerminalHall} from '../gen/terminal/terminalTypes';
import {CELL} from '../gen/grid';
import {mulberry32} from '../core/rng';
import {CHUNK_M} from './levelGeometry';
import {TMeshSet, type TMesh} from './terminalMesh';

type V3 = readonly [number, number, number];
/** Albedo (linear) of the outdoor-lit parts (world/terminalMaterials.ts `outdoor`), written into their vertex colours. */
export const OUTDOOR_ALBEDO = {
  deck: [0.34, 0.35, 0.36] as V3, membrane: [0.2, 0.2, 0.2] as V3, coping: [0.44, 0.43, 0.41] as V3, shell: [0.5, 0.49, 0.46] as V3,
  shellBand: [0.16, 0.17, 0.18] as V3, ground: [0.2, 0.19, 0.18] as V3, ballast: [0.25, 0.24, 0.22] as V3,
} as const;

/** Canopy dimensions (m). */
export const CANOPY_DIM = {
  /** Target truss-row spacing along the hall. */
  bay: 7.5,
  /** Arch segments across the hall (the skin's facets and the truss panel points). */
  seg: 28,
  /** Skin under the vault ellipse. */
  skinDrop: 0.12,
  /** Glazed strip: share of a bay's width (centred); the end bays are glazed full width. */
  strip: 0.44,
  /** Glass pane columns along the hall (glazing bars between them). */
  pane: 1.6,
  /** Truss: depth (top chords to bottom chord, along the inward normal), half spacing of the two top chords, member radii. */
  depth: 2.1, half: 0.55, chordR: 0.13, webR: 0.065,
  /** Top chords under the skin. */
  chordDrop: 0.3,
  /** Purlins (along the hall) at every `purlinEvery` arch segment, under the skin. */
  purlinEvery: 2, purlinDrop: 0.22,
  /** The deck top stands this far above its soffit (seen from the roof terraces). */
  deckThick: 0.08,
  /** Seeded missing deck panels (light shafts) and broken-out panes. */
  holes: [4, 7] as const, broken: 0.025,
  /** The gable frame (the heavy arched edge beam) this far inside each gable plane. */
  gableInset: 0.35,
} as const;

/** The gable walls: concrete base up to BASE_Y, then mullions + glazing to the vault (m). */
export const GABLE = {
  /** Top of the concrete base (absolute y): the ride-gate portals' headwall. */
  baseY: 6.8,
  /** Mullion spacing (z), transom spacing (y), wind-post spacing (z). */
  mullion: 1.6, transom: 3.0, windPost: 8.2,
  /** The glazing plane this far inside the gable wall plane. */
  inset: 0.04,
} as const;

export interface CanopyBay {
  /** Bay bounds along the hall (x) and its glazed strip [g0, g1]. */
  a: number; b: number; g0: number; g1: number;
  /** End bay: glazed full width. */
  end: boolean;
}

/** A missing deck panel: bay, side (0 = the deck before the strip, 1 = after it), arch segments [k0, k1). */
export interface CanopyHole { bay: number; side: 0 | 1; k0: number; k1: number }

export interface CanopyPlan {
  x0: number; x1: number; z0: number; z1: number;
  zc: number; half: number; spring: number; rise: number;
  seg: number;
  /** Truss rows (interior lines between the bays, x ascending). */
  rows: number[];
  bays: CanopyBay[];
  holes: CanopyHole[];
  /** Broken-out glass panes: `${bay}:${k}:${column}`. */
  broken: Set<string>;
  /** Plan stats. */
  glazedShare: number;
}

/** Point on the vault ellipse at arch parameter th (0 = the north springing, pi = the south): world z and y. */
export function archPoint(p: Pick<CanopyPlan, 'zc' | 'half' | 'spring' | 'rise'>, th: number, inset = 0): {z: number; y: number} {
  return {z: p.zc - Math.cos(th) * (p.half - inset), y: p.spring + Math.sin(th) * Math.max(0.2, p.rise - inset)};
}

/** The vault ellipse's height at world z (the canopy skin is SKIN_DROP below it); -Infinity outside the hall. */
export function vaultY(h: Pick<TerminalHall, 'z0' | 'z1' | 'springY' | 'apexY'>, z: number): number {
  const half = (h.z1 - h.z0) / 2, zc = (h.z0 + h.z1) / 2, t = (z - zc) / half;
  if (t < -1 || t > 1) return -Infinity;
  return h.springY + (h.apexY - h.springY) * Math.sqrt(Math.max(0, 1 - t * t));
}

const planCache = new WeakMap<object, CanopyPlan>();

/** The canopy of a terminal layout (null: not a terminal). Deterministic from the layout seed. */
export function canopyPlan(layout: Pick<StationLayout, 'seed' | 'terminal'>): CanopyPlan | null {
  const T = layout.terminal;
  if (!T) return null;
  const hit = planCache.get(T);
  if (hit) return hit;
  const h = T.hall, D = CANOPY_DIM;
  const x0 = h.gableW, x1 = h.gableE, L = x1 - x0;
  const n = Math.max(3, Math.round(L / D.bay)), bw = L / n;
  const rows: number[] = [];
  for (let k = 1; k < n; k++) rows.push(x0 + k * bw);
  const bays: CanopyBay[] = [];
  for (let k = 0; k < n; k++) {
    const a = x0 + k * bw, b = a + bw, end = k === 0 || k === n - 1;
    const g = end ? 0 : bw * (1 - D.strip) / 2;
    bays.push({a, b, g0: a + g, g1: b - g, end});
  }
  const rng = mulberry32(((layout.seed >>> 0) ^ 0x7e57ca) >>> 0 || 1);
  const holes: CanopyHole[] = [];
  const want = D.holes[0] + Math.floor(rng() * (D.holes[1] - D.holes[0] + 1));
  for (let t = 0; t < want * 6 && holes.length < want; t++) {
    const bay = 1 + Math.floor(rng() * (n - 2)), side = (rng() < 0.5 ? 0 : 1) as 0 | 1;
    const k0 = 5 + Math.floor(rng() * (D.seg - 12)), k1 = k0 + 1 + Math.floor(rng() * 2);
    if (holes.some(q => q.bay === bay && q.side === side && q.k0 < k1 + 1 && k0 < q.k1 + 1)) continue;
    holes.push({bay, side, k0, k1});
  }
  const broken = new Set<string>();
  for (const [bi, b] of bays.entries()) {
    const cols = Math.max(1, Math.round((b.g1 - b.g0) / D.pane));
    for (let k = 2; k < D.seg - 2; k++) for (let c = 0; c < cols; c++) if (rng() < D.broken) broken.add(`${bi}:${k}:${c}`);
  }
  const glazed = bays.reduce((s, b) => s + (b.g1 - b.g0), 0) / L;
  const plan: CanopyPlan = {
    x0, x1, z0: h.z0, z1: h.z1, zc: (h.z0 + h.z1) / 2, half: (h.z1 - h.z0) / 2, spring: h.springY, rise: h.apexY - h.springY,
    seg: D.seg, rows, bays, holes, broken, glazedShare: glazed,
  };
  planCache.set(T, plan);
  return plan;
}

/** Arch parameter of segment boundary k. */
const thOf = (p: CanopyPlan, k: number) => (Math.PI * k) / p.seg;

/**
 * Per cell of a W x H grid (cell size `cell`): 1 = the sky shows through the canopy straight above (a glazed strip, a full-width end
 * bay, a missing deck panel) — the skylight bake's glazed mask over the hall (the plaza well and the court skylight are added by the
 * bake: world/terminalSkylight.ts).
 */
export function canopyGlazedMask(p: CanopyPlan, W: number, H: number, cell = CELL): Uint8Array {
  const m = new Uint8Array(W * H);
  const holeZ = p.holes.map(q => {
    const za = archPoint(p, thOf(p, q.k0)).z, zb = archPoint(p, thOf(p, q.k1)).z;
    const b = p.bays[q.bay];
    return {x0: q.side ? b.g1 : b.a, x1: q.side ? b.b : b.g0, z0: Math.min(za, zb), z1: Math.max(za, zb)};
  });
  for (let cy = 0; cy < H; cy++) {
    const z = (cy + 0.5) * cell;
    if (z < p.z0 || z > p.z1) continue;
    for (let cx = 0; cx < W; cx++) {
      const x = (cx + 0.5) * cell;
      if (x < p.x0 || x > p.x1) continue;
      const b = p.bays.find(q => x >= q.a && x < q.b);
      if (b && x >= b.g0 && x <= b.g1) { m[cy * W + cx] = 1; continue; }
      if (holeZ.some(q => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1)) m[cy * W + cx] = 1;
    }
  }
  return m;
}

export interface CanopyStats { rows: number; bays: number; holes: number; broken: number; panes: number; deckQuads: number; members: number; glazedShare: number }

/**
 * The canopy geometry into `set` (parts: 'glass', 'deck' (soffit), 'deckTop' (outdoor), 'steel', 'bars'), chunked along the hall.
 * Returns stats.
 */
export function buildCanopy(p: CanopyPlan, set: TMeshSet): CanopyStats {
  const D = CANOPY_DIM;
  const stats: CanopyStats = {rows: p.rows.length, bays: p.bays.length, holes: p.holes.length, broken: p.broken.size, panes: 0, deckQuads: 0, members: 0, glazedShare: p.glazedShare};
  const ck = (x: number) => `${Math.floor(x / CHUNK_M)}`;
  // arc length along the profile at each segment boundary (v of the glass UVs in metres)
  const sAt: number[] = [0];
  for (let k = 1; k <= p.seg; k++) { const a = archPoint(p, thOf(p, k - 1)), b = archPoint(p, thOf(p, k)); sAt.push(sAt[k - 1] + Math.hypot(b.z - a.z, b.y - a.y)); }
  const skin = (k: number, drop: number = D.skinDrop) => { const q = archPoint(p, thOf(p, k)); return {z: q.z, y: q.y - drop}; };
  /** Inward (down / toward the centre) unit normal of segment k (between boundaries k, k+1). */
  const inward = (k: number): [number, number, number] => {
    const a = skin(k), b = skin(k + 1), tz = b.z - a.z, ty = b.y - a.y, l = Math.hypot(tz, ty) || 1;
    // tangent (tz, ty) rotated toward the hall: (ty, -tz) points down at the crown
    return [0, -tz / l, ty / l];
  };
  const holeAt = new Set(p.holes.flatMap(q => Array.from({length: q.k1 - q.k0}, (_, i) => `${q.bay}:${q.side}:${q.k0 + i}`)));
  // --- the skin: glass strips (pane columns), decking either side (soffit + outdoor top), glazing bars ---
  for (const [bi, b] of p.bays.entries()) {
    const cols = Math.max(1, Math.round((b.g1 - b.g0) / D.pane));
    const pw = (b.g1 - b.g0) / cols;
    for (let k = 0; k < p.seg; k++) {
      const A = skin(k), B = skin(k + 1), nIn = inward(k), nOut = [0, -nIn[1], -nIn[2]];
      const quadAt = (m: TMesh, xa: number, xb: number, dy: number, n: readonly number[], uv: boolean) => {
        const off = (q: {z: number; y: number}) => [q.z + nOut[2] * dy, q.y + nOut[1] * dy] as const;
        const [za, ya] = off(A), [zb, yb] = off(B);
        m.quad([[xa, ya, za], [xb, ya, za], [xb, yb, zb], [xa, yb, zb]], n, uv ? [[xa, sAt[k]], [xb, sAt[k]], [xb, sAt[k + 1]], [xa, sAt[k + 1]]] : [[xa, za], [xb, za], [xb, zb], [xa, zb]]);
      };
      // glass pane columns (a broken-out pane is simply absent: open to the sky)
      for (let c = 0; c < cols; c++) {
        if (p.broken.has(`${bi}:${k}:${c}`)) continue;
        const xa = b.g0 + c * pw, xb = xa + pw;
        quadAt(set.at('glass', ck((xa + xb) / 2)), xa, xb, 0, nIn, true);
        stats.panes++;
      }
      // decking (soffit seen from the hall: inward normal; top seen from the roof: outward, a little above)
      for (const side of [0, 1] as const) {
        const xa = side ? b.g1 : b.a, xb = side ? b.b : b.g0;
        if (xb - xa < 0.05 || holeAt.has(`${bi}:${side}:${k}`)) continue;
        quadAt(set.at('deck', ck((xa + xb) / 2)), xa, xb, 0, nIn, false);
        const top = set.at('deckTop', ck((xa + xb) / 2));
        top.color = OUTDOOR_ALBEDO.deck;
        quadAt(top, xa, xb, D.deckThick, nOut, false);
        stats.deckQuads++;
      }
    }
    // glazing bars along the arc between pane columns and at the strip edges (just under the glass)
    for (let c = 0; c <= cols; c++) {
      const x = b.g0 + c * pw;
      const bars = set.at('bars', ck(x));
      for (let k = 0; k < p.seg; k++) {
        const A = skin(k, D.skinDrop + 0.05), B = skin(k + 1, D.skinDrop + 0.05);
        bars.beam([x, A.y, A.z], [x, B.y, B.z], 0.06, 0.09);
        stats.members++;
      }
    }
  }
  // --- purlins along the hall (one run per chunk) at every purlinEvery segment boundary, and the edge girders at the springing ---
  const runs = (xa: number, xb: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let s = xa; s < xb - 1e-6;) { const e = Math.min(xb, (Math.floor(s / CHUNK_M) + 1) * CHUNK_M); out.push([s, e]); s = e; }
    return out;
  };
  for (let k = D.purlinEvery; k < p.seg; k += D.purlinEvery) {
    const q = skin(k, D.skinDrop + D.purlinDrop);
    for (const [xa, xb] of runs(p.x0, p.x1)) { set.at('steel', ck((xa + xb) / 2)).beam([xa, q.y, q.z], [xb, q.y, q.z], 0.14, 0.24); stats.members++; }
  }
  for (const k of [0, p.seg]) {
    const q = skin(k, D.skinDrop + 0.35), zo = k ? -0.25 : 0.25;
    for (const [xa, xb] of runs(p.x0, p.x1)) { set.at('steel', ck((xa + xb) / 2)).beam([xa, q.y, q.z + zo], [xb, q.y, q.z + zo], 0.5, 0.6); stats.members++; }
  }
  // --- the truss rows: a triangular space truss (two top chords under the skin, one bottom chord D inside), Warren webs ---
  for (const x of p.rows) {
    const m = set.at('steel', ck(x));
    const top = (k: number, s: -1 | 1) => { const q = skin(k, D.skinDrop + D.chordDrop); return [x + s * D.half, q.y, q.z] as const; };
    const bot = (k: number) => { const q = archPoint(p, thOf(p, k), D.depth); return [x, q.y - D.skinDrop - D.chordDrop, q.z] as const; };
    for (let k = 0; k < p.seg; k++) {
      for (const s of [-1, 1] as const) m.tube(top(k, s), top(k + 1, s), D.chordR);
      m.tube(bot(k), bot(k + 1), D.chordR * 1.15);
      stats.members += 3;
    }
    for (let k = 0; k <= p.seg; k++) {
      if (k % 2 === 0) {
        // verticals and the cross tie at the even panel points, V diagonals to the odd top nodes
        for (const s of [-1, 1] as const) {
          m.tube(bot(k), top(k, s), D.webR);
          if (k + 1 <= p.seg) m.tube(bot(k), top(k + 1, s), D.webR);
          if (k - 1 >= 0) m.tube(bot(k), top(k - 1, s), D.webR);
          stats.members += 3;
        }
        m.tube(top(k, -1), top(k, 1), D.webR);
        stats.members++;
      }
    }
    // bearings on the building faces: a steel shoe under both truss feet, on the wall head over the top gallery
    for (const k of [0, p.seg]) {
      const q = skin(k), zIn = k ? -1 : 1;
      m.box(x, q.y - 0.8, q.z + zIn * 0.6, 1.3, 0.9, 1.2);
    }
  }
  // --- the gable frames: a heavy arched edge beam just inside each gable plane ---
  for (const x of [p.x0 + D.gableInset, p.x1 - D.gableInset]) {
    const m = set.at('steel', ck(x));
    for (let k = 0; k < p.seg; k++) {
      const a = skin(k, D.skinDrop + 0.3), b = skin(k + 1, D.skinDrop + 0.3);
      m.beam([x, a.y, a.z], [x, b.y, b.z], 0.45, 0.6);
      stats.members++;
    }
  }
  return stats;
}

/**
 * The DRAWN skin's height over world z: the facet (segment k..k+1 of the seg-sided arch) under z, linearly between its boundary points
 * (the facets sag below the ellipse between them; things that meet the soffit end here). -Infinity outside the hall.
 */
export function facetSkinY(p: CanopyPlan, z: number): number {
  if (z < p.z0 || z > p.z1) return -Infinity;
  for (let k = 0; k < p.seg; k++) {
    const a = archPoint(p, thOf(p, k)), b = archPoint(p, thOf(p, k + 1));
    if (z > b.z && k < p.seg - 1) continue;
    const t = b.z - a.z > 1e-9 ? Math.min(1, Math.max(0, (z - a.z) / (b.z - a.z))) : 0;
    return a.y + (b.y - a.y) * t - CANOPY_DIM.skinDrop;
  }
  return -Infinity;
}

/** The skin's height over world z (the glass line): the vault ellipse minus SKIN_DROP. */
export function skinY(p: Pick<CanopyPlan, 'z0' | 'z1' | 'spring' | 'rise'>, z: number): number {
  return vaultY({z0: p.z0, z1: p.z1, springY: p.spring, apexY: p.spring + p.rise}, z) - CANOPY_DIM.skinDrop;
}

export interface GableStats { panes: number; mullions: number; posts: number }

/**
 * The glazed gables above the concrete base (parts 'glass', 'steel', 'bars'): a glass curtain wall from GABLE.baseY to the skin line on
 * mullions and transoms, deep wind posts, a coping along the base. Returns stats.
 */
export function buildGables(p: CanopyPlan, set: TMeshSet): GableStats {
  const G = GABLE;
  const st: GableStats = {panes: 0, mullions: 0, posts: 0};
  const ck = (x: number) => `${Math.floor(x / CHUNK_M)}`;
  for (const [x, dir] of [[p.x0, 1], [p.x1, -1]] as const) {
    const xg = x + dir * G.inset, n = [dir, 0, 0];
    const glass = set.at('glass', ck(xg)), steel = set.at('steel', ck(xg)), bars = set.at('bars', ck(xg));
    const cols = Math.max(2, Math.round((p.z1 - p.z0) / G.mullion));
    const cw = (p.z1 - p.z0) / cols;
    for (let c = 0; c < cols; c++) {
      const za = p.z0 + c * cw, zb = za + cw;
      const ya = skinY(p, za + 0.02), yb = skinY(p, zb - 0.02);
      if (Math.max(ya, yb) <= G.baseY + 0.2) continue;
      const ta = Math.max(G.baseY, ya), tb = Math.max(G.baseY, yb);
      glass.quad([[xg, G.baseY, za], [xg, G.baseY, zb], [xg, tb, zb], [xg, ta, za]], n, [[za, G.baseY], [zb, G.baseY], [zb, tb], [za, ta]]);
      st.panes++;
    }
    // mullions (inside the glass), transoms where under the skin line
    for (let c = 0; c <= cols; c++) {
      const z = p.z0 + c * cw, top = skinY(p, Math.min(p.z1 - 0.01, Math.max(p.z0 + 0.01, z)));
      if (top <= G.baseY + 0.2) continue;
      bars.beam([xg + dir * 0.1, G.baseY, z], [xg + dir * 0.1, top, z], 0.1, 0.2);
      st.mullions++;
    }
    for (let y = G.baseY + G.transom; y < p.spring + p.rise; y += G.transom) {
      // the z span where the skin is above y: |z - zc| <= half * sqrt(1 - ((y - spring) / rise)^2) (all of it under the springing)
      const r = y <= p.spring ? 1 : Math.sqrt(Math.max(0, 1 - ((y + CANOPY_DIM.skinDrop - p.spring) / p.rise) ** 2));
      const za = p.zc - p.half * r + 0.05, zb = p.zc + p.half * r - 0.05;
      if (zb - za < 0.5) continue;
      bars.beam([xg + dir * 0.1, y, za], [xg + dir * 0.1, y, zb], 0.16, 0.12);
    }
    // wind posts: deep plate girders standing inside the glazing, base coping to the skin
    const posts = Math.max(2, Math.round((p.z1 - p.z0) / G.windPost));
    for (let c = 1; c < posts; c++) {
      const z = p.z0 + ((p.z1 - p.z0) * c) / posts, top = skinY(p, z) - 0.3;
      steel.beam([xg + dir * 0.45, G.baseY, z], [xg + dir * 0.45, top, z], 0.75, 0.22);
      st.posts++;
    }
    // the base's coping: a concrete-coloured steel ledge along the top of the base wall (the glazing's sill)
    steel.box(xg + dir * 0.3, G.baseY - 0.15, p.zc, 0.6, 0.3, p.z1 - p.z0);
  }
  return st;
}
