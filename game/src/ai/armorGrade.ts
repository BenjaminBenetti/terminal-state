// Task studio-surface-military-base-20261128-204709-01 (lane ARMOR): THE ARMORED ZOMBIE'S DRAB — a deterministic colour grade of the worn
// gear derivatives' OWN base colour maps (office-gear-helmet: a yellow hard hat; office-gear-armor-vest: a navy vest with grey pouches) so
// the base's soldiers read military: olive drab helmet, olive / khaki plate carrier. Processing of the approved generated maps, not
// authoring (no generation, no repaint, no reprojection; the mesh, its UVs, the metallic-roughness and normal maps are not touched) — the
// lead's allowance for this task: "an asset-level colour grade (olive/khaki, like the armour-palette OKLab grade) is acceptable processing".
// It runs once per piece when the worn template is built (ai/armoredGear.ts: a 512 x 512 map, a few ms), on a CLONED material: the gear
// items themselves (icons, pickups, the player's worn gear) keep their own look. The shipped files are unchanged.
//
// The grade (per texel, OKLab; the statistics transfer of tools/asset-pipeline/props/lib/armor-palette.mjs's steel branch):
//  - lightness: the map's median lands on the piece's target; the texel's own structure (scuffs, pouches, straps, seams) is kept around
//    it (x `contrast`). The darkest texels (seams, recesses) keep their depth: the shift fades in over `shadow`.
//  - colour: the map's mean (a, b) lands on the target's; a share (`variation`) of the texel's own offset from that mean is kept, so the
//    worn paint is never one flat colour (the hard hat's grey chips stay greyer than its shell). Near black stays near neutral.
//  - alpha is kept.

/** One piece's drab: the OKLab centre and the share of the map's own structure kept. */
export interface DrabTarget {
  readonly L: number;
  readonly a: number;
  readonly b: number;
  readonly contrast: number;
  readonly variation: number;
}

/** The grade's identity and numbers (QA records it with the worn piece's source). */
export const ARMOR_DRAB = Object.freeze({
  id: 'armored-zombie-drab-20261128',
  version: 1,
  space: 'OKLab',
  /** Olive drab (the centre: sRGB 86, 89, 49): the hard hat's yellow shell becomes a painted combat-helmet olive; its chips stay grey-olive. */
  helmet: Object.freeze({L: 0.45, a: -0.022, b: 0.055, contrast: 0.6, variation: 0.3}) as DrabTarget,
  /** Ranger green / khaki (the centre: sRGB 96, 96, 64): the navy vest becomes an olive carrier; its lighter pouches read khaki. */
  plate: Object.freeze({L: 0.48, a: -0.014, b: 0.045, contrast: 0.9, variation: 0.3}) as DrabTarget,
  /** The lightness shift fades in over this range of the texel's own lightness (seams stay dark). */
  shadow: Object.freeze([0.04, 0.16] as const),
  /** Below this own lightness the colour fades toward neutral (no tinted black). */
  neutral: 0.12,
});

const SRGB_TO_LINEAR = Float64Array.from({length: 256}, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const toSrgb8 = (v: number): number => { const c = v <= 0 ? 0 : v >= 1 ? 1 : v; return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)); };
const smoothstep = (e0: number, e1: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** sRGB 8-bit -> OKLab, written at out[o..o+2]. */
export function toOklab(r: number, g: number, b: number, out: Float64Array | number[], o = 0): void {
  const R = SRGB_TO_LINEAR[r], G = SRGB_TO_LINEAR[g], B = SRGB_TO_LINEAR[b];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  out[o] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  out[o + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  out[o + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
}

/** OKLab -> sRGB 8-bit (clamped per channel), written at out[o..o+2]. */
export function fromOklab(L: number, a: number, b: number, out: Uint8ClampedArray | number[], o = 0): void {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  out[o] = toSrgb8(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  out[o + 1] = toSrgb8(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  out[o + 2] = toSrgb8(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
}

/** The map's own statistics over its visible texels: the median lightness and the mean (a, b). */
export function mapStats(rgba: ArrayLike<number>): {medL: number; a: number; b: number; n: number} {
  const hist = new Uint32Array(1024), lab = new Float64Array(3);
  let n = 0, sa = 0, sb = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue;
    toOklab(rgba[i], rgba[i + 1], rgba[i + 2], lab);
    hist[Math.min(1023, Math.max(0, Math.round(lab[0] * 1023)))]++;
    sa += lab[1]; sb += lab[2]; n++;
  }
  let medL = 0.5;
  if (n) for (let k = 0, c = 0; k < 1024; k++) { c += hist[k]; if (c * 2 >= n) { medL = k / 1023; break; } }
  return {medL, a: n ? sa / n : 0, b: n ? sb / n : 0, n};
}

/** The graded copy of an RGBA8 map (`rgba` untouched). Deterministic: the same map and target give the same bytes. */
export function gradeRgba(rgba: ArrayLike<number>, t: DrabTarget): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(rgba.length), st = mapStats(rgba), lab = new Float64Array(3);
  const [s0, s1] = ARMOR_DRAB.shadow;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    out[i + 3] = rgba[i + 3];
    toOklab(rgba[i], rgba[i + 1], rgba[i + 2], lab);
    const L = lab[0], lift = smoothstep(s0, s1, L);
    const L2 = L + (t.L + (L - st.medL) * t.contrast - L) * lift;
    const tint = smoothstep(0, ARMOR_DRAB.neutral, L2);
    const a2 = (t.a + (lab[1] - st.a) * t.variation) * tint, b2 = (t.b + (lab[2] - st.b) * t.variation) * tint;
    fromOklab(Math.max(0, L2), a2, b2, out, i);
  }
  return out;
}
