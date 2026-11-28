// Task studio-surface-run-opus-rebuild-20261116-020827-01 (lane KIT): the Surface Run kit's PROCEDURAL GEOMETRY — pure TypeScript triangle
// buffers (no three.js) per kind and material, shared by the runtime (world/surface/kit.ts: one BufferGeometry per material, instanced per
// kind) and the scale check (tools/asset-pipeline/props/scale-check.mjs renders exactly these triangles beside the zombie).
//
// Geometry only: every surface is one of the EXISTING approved material sets (world/shapeMaterials.ts shape keys, world/purposeTextures.ts
// paints, or a tinted existing surface set in world/surface/kit.ts KIT_MATERIALS) — no new static art. Rounded sandbags are tessellated
// superellipsoid "pillows" (not boxes), the jersey barrier is the New Jersey profile extruded, the fence's chain link is real diagonal wire.
// Prop frame: origin bottom centre, front +Z, metres; every kind stays inside its PropDef box (gen/surface/kinds.ts) except overhangs
// above head height (lamp / signal arms, sign blades), recorded in SURFACE_SCALE.

import type {PartMat} from '../purposeShapes';
import {
  SR_BOOM_BROKEN, SR_BOOM_GATE, SR_BUNK_BED, SR_CONCERTINA, SR_FLAGPOLE, SR_GUARD_BOOTH, SR_HESCO, SR_MAP_TABLE, SR_SIGN, SR_WATCHTOWER, SR_WEAPON_RACK, SR_WINDSOCK,
  srStreetSignStreets, type SurfaceDrawnKind,
} from './kinds';

/** Kit-own materials (tinted existing surface sets, world/surface/kit.ts KIT_MATERIALS) on top of the shape / purpose keys. */
export const KIT_OWN_MATS = ['bagTan', 'bagOlive', 'olive', 'lens', 'wire', 'galv',
  'soil', // (task studio-surface-military-base-20261128-204709-01, lane KIT: the HESCO fill's earth / gravel top — the ballast set, tinted)
] as const;
export type KitOwnMat = (typeof KIT_OWN_MATS)[number];
export type KitMat = PartMat | KitOwnMat;
export const isKitOwnMat = (m: string): m is KitOwnMat => (KIT_OWN_MATS as readonly string[]).includes(m);
/** Flat stand-in colours of the kit-own materials (the scale check's rasteriser; the runtime tints are in world/surface/kit.ts). */
export const KIT_MAT_RGB: Readonly<Record<KitOwnMat, number>> = {bagTan: 0x9f8d66, bagOlive: 0x66684a, olive: 0x5a5f44, lens: 0x3a3632, wire: 0xb2b6b8, galv: 0x9ea3a6, soil: 0x86745a};

/** One material's triangles: positions / normals (xyz per vertex) and indices. */
export interface KitBuf { pos: number[]; nor: number[]; idx: number[] }
export type KitMesh = ReadonlyMap<KitMat, KitBuf>;

type V3 = [number, number, number];
/** Rotation (row-major 3 x 3) + translation. */
interface Xf { r: number[]; t: V3 }

const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
/** Rotation about X, then Z, then Y (radians), then translation. */
function xf(t: V3, rx = 0, ry = 0, rz = 0): Xf {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  const X = [1, 0, 0, 0, cx, -sx, 0, sx, cx], Z = [cz, -sz, 0, sz, cz, 0, 0, 0, 1], Y = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  return {r: mul(Y, mul(Z, X)), t};
}
function mul(a: number[], b: number[]): number[] {
  const o = new Array<number>(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return o;
}
const rot = (r: number[], v: readonly number[]): V3 => [r[0] * v[0] + r[1] * v[1] + r[2] * v[2], r[3] * v[0] + r[4] * v[1] + r[5] * v[2], r[6] * v[0] + r[7] * v[1] + r[8] * v[2]];
/** A frame whose local +X runs from a to b (local Y / Z perpendicular). */
function along(a: V3, b: V3): {x: Xf; len: number} {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d);
  const u: V3 = [d[0] / len, d[1] / len, d[2] / len];
  const ref: V3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let w: V3 = [u[1] * ref[2] - u[2] * ref[1], u[2] * ref[0] - u[0] * ref[2], u[0] * ref[1] - u[1] * ref[0]];
  const wl = Math.hypot(...w); w = [w[0] / wl, w[1] / wl, w[2] / wl];
  const v: V3 = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  // columns u (local X), v (local Y), w (local Z)
  return {x: {r: [u[0], v[0], w[0], u[1], v[1], w[1], u[2], v[2], w[2]], t: a}, len};
}

/** Accumulates triangles per material. */
class MeshB {
  readonly out = new Map<KitMat, KitBuf>();
  private buf(m: KitMat): KitBuf { let b = this.out.get(m); if (!b) this.out.set(m, (b = {pos: [], nor: [], idx: []})); return b; }
  /** Raw local vertices / normals / triangles through `x`. */
  add(m: KitMat, x: Xf, pos: readonly V3[], nor: readonly V3[], tris: readonly number[]): void {
    const b = this.buf(m), base = b.pos.length / 3;
    for (let i = 0; i < pos.length; i++) {
      const p = rot(x.r, pos[i]), n = rot(x.r, nor[i]);
      b.pos.push(r6(p[0] + x.t[0]), r6(p[1] + x.t[1]), r6(p[2] + x.t[2]));
      b.nor.push(r6(n[0]), r6(n[1]), r6(n[2]));
    }
    for (const i of tris) b.idx.push(base + i);
  }
  /** Box (sizes s, centre at x's origin). `faces` false: the 4 sides only (along local X: wires). */
  box(m: KitMat, s: readonly number[], x: Xf, caps = true): void {
    const [hx, hy, hz] = [s[0] / 2, s[1] / 2, s[2] / 2], P: V3[] = [], N: V3[] = [], T: number[] = [];
    const face = (n: V3, c: V3[]) => { const k = P.length; P.push(...c); for (let i = 0; i < 4; i++) N.push(n); T.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    face([0, 1, 0], [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]]);
    face([0, -1, 0], [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]]);
    face([0, 0, 1], [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]]);
    face([0, 0, -1], [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]]);
    if (caps) {
      face([1, 0, 0], [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]]);
      face([-1, 0, 0], [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]]);
    }
    this.add(m, x, P, N, T);
  }
  /** Frustum along local +Y from 0 to h (radius r0 at the base, r1 at the top), `seg` sides, optional caps. */
  cyl(m: KitMat, r0: number, r1: number, h: number, x: Xf, seg = 12, caps: 0 | 1 | 2 | 3 = 3): void {
    const P: V3[] = [], N: V3[] = [], T: number[] = [], slope = (r0 - r1) / h, nl = Math.hypot(1, slope);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      P.push([c * r0, 0, s * r0], [c * r1, h, s * r1]);
      N.push([c / nl, slope / nl, s / nl], [c / nl, slope / nl, s / nl]);
    }
    for (let i = 0; i < seg; i++) { const k = i * 2; T.push(k, k + 1, k + 3, k, k + 3, k + 2); }
    const cap = (y: number, r: number, up: boolean) => {
      if (r <= 1e-5) return;
      const c0 = P.length;
      P.push([0, y, 0]); N.push([0, up ? 1 : -1, 0]);
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; P.push([Math.cos(a) * r, y, Math.sin(a) * r]); N.push([0, up ? 1 : -1, 0]); }
      for (let i = 0; i < seg; i++) up ? T.push(c0, c0 + 2 + i, c0 + 1 + i) : T.push(c0, c0 + 1 + i, c0 + 2 + i);
    };
    if (caps & 1) cap(0, r0, false);
    if (caps & 2) cap(h, r1, true);
    this.add(m, x, P, N, T);
  }
  /** Round tube from a to b. */
  tube(m: KitMat, a: V3, b: V3, r: number, seg = 8, caps: 0 | 3 = 0): void {
    const {x, len} = along(a, b);
    // the frustum runs along local +Y: turn it onto the segment's local +X (rotate local -90 deg about Z first)
    const zr = xf([0, 0, 0], 0, 0, -Math.PI / 2);
    this.cyl(m, r, r, len, {r: mul(x.r, zr.r), t: x.t}, seg, caps);
  }
  /** Thin square wire from a to b (4 sides, no caps). */
  wire(m: KitMat, a: V3, b: V3, t: number): void {
    const {x, len} = along(a, b);
    this.box(m, [len, t, t], {r: x.r, t: [x.t[0] + x.r[0] * len / 2, x.t[1] + x.r[3] * len / 2, x.t[2] + x.r[6] * len / 2]}, false);
  }
  /**
   * (task studio-surface-military-base-20261128-204709-01, lane KIT) A capped rectangular bar from a to b: `ty` across its local Y (the
   * side nearest world up for a non-vertical bar), `tz` across its local Z.
   */
  bar(m: KitMat, a: V3, b: V3, ty: number, tz = ty): void {
    const {x, len} = along(a, b);
    this.box(m, [len, ty, tz], {r: x.r, t: [x.t[0] + x.r[0] * len / 2, x.t[1] + x.r[3] * len / 2, x.t[2] + x.r[6] * len / 2]}, true);
  }
  /**
   * (lane KIT, Military Base) Convex (z, y) profiles — CLOCKWISE like extrudeX, all with the same vertex count — at increasing local x
   * stations, lofted into flat-shaded quads (normal = the quad's diagonal cross product: sound when one end collapses), fan caps at both
   * ends. Tapered fuselages / hoods.
   */
  loftX(m: KitMat, st: readonly {x: number; prof: readonly (readonly [number, number])[]}[], x: Xf, caps = true): void {
    const P: V3[] = [], N: V3[] = [], T: number[] = [], n = st[0].prof.length;
    for (let s = 0; s + 1 < st.length; s++) {
      const A = st[s], B = st[s + 1];
      for (let i = 0; i < n; i++) {
        const a = A.prof[i], b = A.prof[(i + 1) % n], c = B.prof[(i + 1) % n], d = B.prof[i];
        const p0: V3 = [A.x, a[1], a[0]], p1: V3 = [B.x, d[1], d[0]], p2: V3 = [B.x, c[1], c[0]], p3: V3 = [A.x, b[1], b[0]];
        const e: V3 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]], f: V3 = [p1[0] - p3[0], p1[1] - p3[1], p1[2] - p3[2]];
        const nn: V3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...nn) || 1;
        const k = P.length;
        P.push(p0, p1, p2, p3);
        for (let j = 0; j < 4; j++) N.push([nn[0] / l, nn[1] / l, nn[2] / l]);
        T.push(k, k + 2, k + 1, k, k + 3, k + 2);
      }
    }
    if (caps) for (const [S, s] of [[st[0], -1], [st[st.length - 1], 1]] as const) {
      const k = P.length;
      for (const [z, y] of S.prof) { P.push([S.x, y, z]); N.push([s, 0, 0]); }
      for (let i = 1; i + 1 < n; i++) s > 0 ? T.push(k, k + i, k + i + 1) : T.push(k, k + i + 1, k + i);
    }
    this.add(m, x, P, N, T);
  }
  /**
   * (lane KIT, Military Base) A box (size s, base on its local y = 0, centred in x / z) whose four SIDES bulge out by up to `bulge` (a
   * filled bag pressing on its cage) and whose top (material `top`, or none: open) mounds by half that; the base is flat. Smooth normals.
   */
  bulgeBox(m: KitMat, top: KitMat | null, s: readonly [number, number, number], x: Xf, bulge: number, nu = 6, nv = 5): void {
    const [hx, sy, hz] = [s[0] / 2, s[1], s[2] / 2];
    const face = (mat: KitMat, c: V3, U: V3, V: V3, nrm: V3, b0: number, mu: number, mv: number) => {
      const P: V3[] = [], T: number[] = [];
      for (let j = 0; j <= mv; j++) for (let i = 0; i <= mu; i++) {
        const u = i / mu, v = j / mv, dz = b0 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
        P.push([c[0] + U[0] * u + V[0] * v + nrm[0] * dz, c[1] + U[1] * u + V[1] * v + nrm[1] * dz, c[2] + U[2] * u + V[2] * v + nrm[2] * dz]);
      }
      for (let j = 0; j < mv; j++) for (let i = 0; i < mu; i++) {
        const a = j * (mu + 1) + i, b = a + 1, cc = a + mu + 2, d = a + mu + 1;
        T.push(a, b, cc, a, cc, d);
      }
      this.add(mat, x, P, smoothNormals(P, T), T);
    };
    face(m, [-hx, 0, hz], [2 * hx, 0, 0], [0, sy, 0], [0, 0, 1], bulge, nu, nv);
    face(m, [hx, 0, -hz], [-2 * hx, 0, 0], [0, sy, 0], [0, 0, -1], bulge, nu, nv);
    face(m, [hx, 0, hz], [0, 0, -2 * hz], [0, sy, 0], [1, 0, 0], bulge, nu, nv);
    face(m, [-hx, 0, -hz], [0, 0, 2 * hz], [0, sy, 0], [-1, 0, 0], bulge, nu, nv);
    if (top) face(top, [-hx, sy, -hz], [0, 0, 2 * hz], [2 * hx, 0, 0], [0, 1, 0], bulge / 2, nu, nu);
  }
  /**
   * A filled bag: a superellipsoid "pillow" L (local X) x H x W (local Z), boxy in plan and rounded in section, its ends pinched
   * where the bag is folded / tied; smooth normals from the faces.
   */
  pillow(m: KitMat, L: number, H: number, W: number, x: Xf, su = 10, sv = 6): void {
    const P: V3[] = [], T: number[] = [], eh = 0.42, ev = 0.62;
    const sp = (c: number, e: number) => Math.sign(c) * Math.abs(c) ** e;
    for (let j = 0; j <= sv; j++) {
      const v = -Math.PI / 2 + (j / sv) * Math.PI, cv = Math.cos(v), svv = Math.sin(v);
      for (let i = 0; i < su; i++) {
        const u = (i / su) * Math.PI * 2;
        let px = sp(cv, eh) * sp(Math.cos(u), eh), py = sp(svv, ev), pz = sp(cv, eh) * sp(Math.sin(u), eh);
        const pinch = 1 - 0.28 * Math.abs(px) ** 6; // folded ends
        py *= pinch; pz *= pinch;
        if (py < 0) py *= 0.82; // settled flat-ish underside
        P.push([px * L / 2, py * H / 2, pz * W / 2]);
      }
    }
    for (let j = 0; j < sv; j++) for (let i = 0; i < su; i++) {
      const a = j * su + i, b = j * su + (i + 1) % su, c = (j + 1) * su + (i + 1) % su, d = (j + 1) * su + i;
      T.push(a, c, b, a, d, c);
    }
    this.add(m, x, P, smoothNormals(P, T), T);
  }
  /** A convex (z, y) profile, CLOCKWISE with z to the right and y up, extruded along local X from x0 to x1, with end caps. */
  extrudeX(m: KitMat, prof: readonly (readonly [number, number])[], x0: number, x1: number, x: Xf): void {
    const P: V3[] = [], N: V3[] = [], T: number[] = [], n = prof.length;
    for (let i = 0; i < n; i++) {
      const [za, ya] = prof[i], [zb, yb] = prof[(i + 1) % n];
      // outward normal of the edge a -> b: its left-hand normal in (z, y) (the polygon runs clockwise), = the quad's winding normal
      const ez = zb - za, ey = yb - ya, l = Math.hypot(ez, ey), nn: V3 = [0, ez / l, -ey / l];
      const k = P.length;
      P.push([x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb]);
      N.push(nn, nn, nn, nn);
      T.push(k, k + 2, k + 1, k, k + 3, k + 2);
    }
    for (const [xe, s] of [[x0, -1], [x1, 1]] as const) {
      const k = P.length;
      for (const [z, y] of prof) { P.push([xe, y, z]); N.push([s, 0, 0]); }
      for (let i = 1; i + 1 < n; i++) s > 0 ? T.push(k, k + i, k + i + 1) : T.push(k, k + i + 1, k + i);
    }
    this.add(m, x, P, N, T);
  }
}

/** Area-weighted vertex normals of an indexed triangle list. */
function smoothNormals(P: readonly V3[], T: readonly number[]): V3[] {
  const N: V3[] = P.map(() => [0, 0, 0]);
  for (let i = 0; i < T.length; i += 3) {
    const a = P[T[i]], b = P[T[i + 1]], c = P[T[i + 2]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const k of [T[i], T[i + 1], T[i + 2]]) { N[k][0] += n[0]; N[k][1] += n[1]; N[k][2] += n[2]; }
  }
  return N.map(n => { const l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l] as V3; });
}

/** Deterministic hash in [0, 1). */
const hash = (i: number, k: number) => { let h = (i * 374761393 + k * 668265263) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => xf([x, y, z], rx, ry, rz);

// ---------------------------------------------------------------------------------------------------------------------------
// The kinds

/** Sandbag wall 1.6 x 0.9 x 0.6: six staggered rows of two-deep bags, the courses stepping in 1.5 cm per row (a battered face). */
function sandbagWall(b: MeshB): void {
  const rows = 6, H = 0.16, pitch = 0.148, W = 0.29, half = 0.792; // (half: the end bags + their 1 cm jitter stay inside the 1.6 m box)
  let n = 0;
  for (let r = 0; r < rows; r++) {
    const y = 0.82 * H / 2 + r * pitch, inset = r * 0.012; // (the bottom course's flattened undersides on the ground)
    // whole bags 0.54 long; odd courses offset by half a bag with half-length end bags
    const xs: [number, number][] = r % 2 === 0 ? [[-0.53, 0.54], [0, 0.54], [0.53, 0.54]] : [[-0.665, 0.27], [-0.265, 0.54], [0.265, 0.54], [0.665, 0.27]];
    for (const zs of [-1, 1]) for (const [cx, L] of xs) {
      const j = hash(n++, r);
      const jit = (j - 0.5) * 0.02, len = Math.min(L * (0.97 + 0.03 * j), 2 * (half - Math.abs(cx + jit)));
      const z = zs * (W / 2 + 0.006 - inset * 0.5) - zs * inset * 0.5;
      const hb = H * (0.94 + 0.06 * hash(n, 7));
      b.pillow(j < 0.3 ? 'bagOlive' : 'bagTan', len, hb, W - inset * 0.6, at(cx + jit, y - 0.41 * (H - hb), z, (j - 0.5) * 0.08), 8, 5);
    }
  }
}

/** Jersey barrier: the New Jersey profile (0.6 base, 75 mm reveal, 55-degree then 84-degree faces, 0.15 top) extruded 2 m. */
function jerseyBarrier(b: MeshB): void {
  const half: [number, number][] = [[0.3, 0], [0.3, 0.075], [0.125, 0.33], [0.075, 0.81]];
  const prof: [number, number][] = [...half, ...half.slice().reverse().map(([z, y]) => [-z, y] as [number, number])];
  // `prof` runs up the +z face, over the top and down the -z face: counter-clockwise (z right, y up) — extrudeX takes it clockwise
  b.extrudeX('concrete', prof.slice().reverse(), -1, 1, at(0, 0, 0));
}

function trafficCone(b: MeshB): void {
  b.box('black', [0.36, 0.03, 0.36], at(0, 0.015, 0));
  const y0 = 0.03, H = 0.67, r0 = 0.135, r1 = 0.022, rAt = (y: number) => r0 + (r1 - r0) * ((y - y0) / H);
  b.cyl('paintOrange', r0, r1, H, at(0, y0, 0), 18, 2);
  for (const [a, c] of [[0.33, 0.43], [0.5, 0.56]] as const) b.cyl('paintWhite', rAt(a) + 0.002, rAt(c) + 0.002, c - a, at(0, a, 0), 18, 0);
}

function fireHydrant(b: MeshB): void {
  b.cyl('paintRed', 0.14, 0.14, 0.035, at(0, 0, 0), 14);
  b.cyl('paintRed', 0.105, 0.098, 0.52, at(0, 0.035, 0), 14);
  b.cyl('paintRed', 0.125, 0.125, 0.04, at(0, 0.53, 0), 14);
  b.cyl('paintRed', 0.115, 0.062, 0.13, at(0, 0.57, 0), 14, 0);
  b.cyl('paintRed', 0.062, 0.034, 0.04, at(0, 0.7, 0), 12, 0);
  b.cyl('steelDark', 0.026, 0.026, 0.05, at(0, 0.735, 0), 5); // pentagon operating nut
  for (const s of [-1, 1]) { // hose outlets with their caps (along X)
    b.cyl('paintRed', 0.04, 0.04, 0.085, at(s * 0.09, 0.43, 0, 0, 0, -s * Math.PI / 2), 12, 0);
    b.cyl('steelDark', 0.048, 0.048, 0.03, at(s * 0.17, 0.43, 0, 0, 0, -s * Math.PI / 2), 12);
  }
  b.cyl('paintRed', 0.06, 0.06, 0.06, at(0, 0.38, 0.09, 0, Math.PI / 2), 14, 0); // pumper nozzle (+Z)
  b.cyl('steelDark', 0.068, 0.068, 0.035, at(0, 0.38, 0.155, 0, Math.PI / 2), 14);
}

function streetLamp(b: MeshB): void {
  b.box('galv', [0.4, 0.04, 0.4], at(0, 0.02, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl('steelDark', 0.016, 0.016, 0.05, at(sx * 0.15, 0.04, sz * 0.15), 6, 2); // anchor nuts
  b.cyl('galv', 0.16, 0.11, 0.5, at(0, 0.04, 0), 8, 2);
  b.cyl('galv', 0.1, 0.062, 6.86, at(0, 0.54, 0), 12, 0);
  b.cyl('galv', 0.066, 0.05, 0.05, at(0, 7.4, 0), 12, 2);
  // the arm (+Z, rising), a brace, the cobra head with its dead lens
  b.tube('galv', [0, 7.2, 0], [0, 7.36, 1.75], 0.04, 8, 3);
  b.tube('galv', [0, 6.75, 0.05], [0, 7.26, 0.9], 0.022, 6);
  b.pillow('grille', 0.74, 0.16, 0.34, at(0, 7.38, 1.98, Math.PI / 2), 12, 6);
  b.box('lens', [0.24, 0.03, 0.5], at(0, 7.305, 2.0));
}

function trafficSignal(b: MeshB): void {
  b.box('galv', [0.5, 0.04, 0.5], at(0, 0.02, 0));
  b.cyl('galv', 0.19, 0.14, 0.45, at(0, 0.04, 0), 8, 2);
  b.cyl('galv', 0.13, 0.09, 4.96, at(0, 0.49, 0), 12, 0);
  b.cyl('galv', 0.095, 0.07, 0.05, at(0, 5.45, 0), 12, 2);
  b.tube('galv', [0, 5.25, 0], [0, 5.3, 1.65], 0.05, 8, 3); // mast arm over the carriageway (+Z)
  // a three-lens head facing +X: housing, backplate, lenses with their hoods
  const head = (hx: number, top: number, hz: number) => {
    b.box('black', [0.25, 0.95, 0.33], at(hx, top - 0.475, hz));
    b.box('black', [0.02, 1.12, 0.52], at(hx - 0.135, top - 0.475, hz));
    for (let i = 0; i < 3; i++) {
      const y = top - 0.17 - i * 0.305;
      b.cyl('lens', 0.1, 0.1, 0.016, at(hx + 0.125, y, hz, 0, 0, -Math.PI / 2), 14, 2);
      b.box('black', [0.13, 0.012, 0.25], at(hx + 0.19, y + 0.12, hz));
    }
  };
  head(0, 5.22, 1.55);
  b.box('black', [0.08, 0.06, 0.06], at(0, 5.24, 1.55)); // hanger
  head(0.27, 3.6, 0);
  b.box('galv', [0.16, 0.08, 0.08], at(0.12, 3.3, 0)); // pole bracket
}

function streetSign(b: MeshB, blades: 1 | 2): void {
  const {h, poleR, bladeL, bladeH, bladeT, bladeAY, bladeBY} = SR_SIGN;
  b.cyl('galv', 0.05, 0.05, 0.15, at(0, 0, 0), 10, 2);
  b.cyl('galv', poleR, poleR, h - 0.03, at(0, 0, 0), 10, 0);
  b.cyl('galv', poleR + 0.006, poleR + 0.006, 0.03, at(0, h - 0.03, 0), 10, 2);
  b.box('paintGreen', [bladeL, bladeH, bladeT], at(0, bladeAY, poleR + bladeT / 2 + 0.004));
  b.box('galv', [0.05, bladeH + 0.02, 0.01], at(0, bladeAY, poleR + 0.002));
  if (blades === 2) {
    b.box('paintGreen', [bladeT, bladeH, bladeL], at(poleR + bladeT / 2 + 0.004, bladeBY, 0));
    b.box('galv', [0.01, bladeH + 0.02, 0.05], at(poleR + 0.002, bladeBY, 0));
  }
}
/** Where the blades' text faces are (prop frame): blade A on +-Z of its plate, blade B on +-X (world/surface/kit.ts draws them). */
export function srStreetSignFaces(variant: number): {blade: 'a' | 'b'; c: V3; normal: 'z' | 'x'}[] {
  const {poleR, bladeT, bladeAY, bladeBY} = SR_SIGN, off = poleR + bladeT / 2 + 0.004;
  const {b} = srStreetSignStreets(variant);
  return [{blade: 'a', c: [0, bladeAY, off], normal: 'z'}, ...(b >= 0 ? [{blade: 'b' as const, c: [off, bladeBY, 0] as V3, normal: 'x' as const}] : [])];
}

/** Temporary chain-link fence panel 3.0 x 2.2: two concrete feet, a galvanised tube frame, diagonal chain-link wire. */
function chainFence(b: MeshB): void {
  for (const s of [-1, 1]) b.box('concrete', [0.6, 0.13, 0.2], at(s * 1.2, 0.065, 0));
  const px = 1.45, y0 = 0.16, y1 = 2.18;
  for (const s of [-1, 1]) b.tube('galv', [s * px, 0.05, 0], [s * px, 2.2, 0], 0.019, 8, 3);
  for (const y of [y0, y1]) b.tube('galv', [-px, y, 0], [px, y, 0], 0.016, 8);
  b.tube('galv', [-px, 1.15, 0], [px, 1.15, 0], 0.012, 6);
  // diamond mesh: lines x - y = c and x + y = c, 0.1 m apart along X, clipped to the frame's inside
  const X0 = -px + 0.02, X1 = px - 0.02, Y0 = y0 + 0.01, Y1 = y1 - 0.01, s = 0.1, t = 0.005;
  for (const dir of [1, -1]) {
    for (let c = (dir > 0 ? X0 - Y1 : X0 + Y0) + s / 2; c < (dir > 0 ? X1 - Y0 : X1 + Y1); c += s) {
      // points on x = c + dir * y inside the rectangle
      let ya = Y0, yb = Y1;
      const xAt = (y: number) => c + dir * y;
      const yFor = (xv: number) => (xv - c) * dir;
      const lo = Math.min(yFor(X0), yFor(X1)), hi = Math.max(yFor(X0), yFor(X1));
      ya = Math.max(ya, lo); yb = Math.min(yb, hi);
      if (yb - ya < 0.02) continue;
      b.wire('wire', [xAt(ya), ya, 0], [xAt(yb), yb, 0], t);
    }
  }
}

function bollard(b: MeshB): void {
  b.cyl('paintYellow', 0.11, 0.11, 0.95, at(0, 0, 0), 14, 0);
  b.cyl('paintYellow', 0.11, 0.05, 0.05, at(0, 0.95, 0), 14, 2);
  b.cyl('paintWhite', 0.113, 0.113, 0.06, at(0, 0.78, 0), 14, 0);
}

/** Planning table: a 28 mm plywood top on two welded steel A-trestles with an olive steel apron and a stretcher; bare top for the map. */
function mapTable(b: MeshB): void {
  const {w, d, h, topT} = SR_MAP_TABLE;
  b.box('wood', [w, topT, d], at(0, h - topT / 2, 0));
  const ay = h - topT - 0.03;
  for (const s of [-1, 1]) b.box('olive', [w - 0.04, 0.06, 0.03], at(0, ay, s * (d / 2 - 0.035)));
  for (const s of [-1, 1]) b.box('olive', [0.03, 0.06, d - 0.1], at(s * (w / 2 - 0.035), ay, 0));
  for (const tx of [-0.72, 0.72]) {
    b.box('olive', [0.06, 0.05, d - 0.12], at(tx, h - topT - 0.085, 0)); // top cross bar
    b.box('olive', [0.06, 0.035, d - 0.06], at(tx, 0.0175, 0)); // foot bar
    for (const sz of [-1, 1]) b.wire('olive', [tx, 0.03, sz * 0.5], [tx, h - topT - 0.1, sz * 0.4], 0.045);
    b.wire('olive', [tx, 0.15, -0.47], [tx, h - topT - 0.12, 0.38], 0.03); // diagonal brace
  }
  b.box('olive', [1.44, 0.04, 0.04], at(0, 0.32, 0)); // stretcher
}

/** Field radio set: an olive case on rubber feet, a black front panel with knobs and a dial, top handles, the stowed whip, the handset. */
function fieldRadio(b: MeshB): void {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('black', [0.04, 0.012, 0.04], at(sx * 0.16, 0.006, sz * 0.1));
  b.box('olive', [0.38, 0.24, 0.25], at(0, 0.132, 0));
  b.box('black', [0.34, 0.19, 0.008], at(0, 0.135, 0.129));
  b.box('lens', [0.12, 0.05, 0.004], at(-0.07, 0.19, 0.135));
  for (const [x, y, r] of [[0.06, 0.19, 0.02], [0.12, 0.19, 0.016], [-0.1, 0.09, 0.018], [0, 0.09, 0.018], [0.1, 0.09, 0.024]] as const) b.cyl('black', r, r * 0.9, 0.016, at(x, y, 0.133, 0, Math.PI / 2), 10, 2);
  for (const sx of [-1, 1]) { // carrying handles
    b.box('black', [0.025, 0.03, 0.025], at(sx * 0.13, 0.267, -0.08));
    b.box('black', [0.025, 0.03, 0.025], at(sx * 0.13, 0.267, 0.08));
    b.box('black', [0.025, 0.02, 0.185], at(sx * 0.13, 0.29, 0));
  }
  b.tube('black', [-0.17, 0.262, -0.115], [0.17, 0.262, -0.115], 0.006, 6, 3); // stowed whip antenna
  b.box('black', [0.034, 0.17, 0.055], at(-0.207, 0.15, 0.02)); // handset in its side clip
}

/** Folding camp cot 1.9 x 0.7: olive canvas on aluminium side rails and end bars, three U-leg frames with floor bars, rubber caps. */
function cot(b: MeshB): void {
  const bed = 0.43, hx = 0.94, hz = 0.33;
  b.box('vinyl', [1.84, 0.012, 0.62], at(0, bed - 0.004, 0));
  for (const s of [-1, 1]) b.tube('galv', [-hx, bed, s * hz], [hx, bed, s * hz], 0.017, 8, 3);
  for (const s of [-1, 1]) b.tube('galv', [s * (hx - 0.02), bed - 0.01, -hz], [s * (hx - 0.02), bed - 0.01, hz], 0.014, 8);
  for (const lx of [-0.78, 0, 0.78]) {
    for (const s of [-1, 1]) b.tube('galv', [lx, 0.02, s * 0.31], [lx, bed - 0.015, s * (hz - 0.005)], 0.012, 6);
    b.tube('galv', [lx, 0.016, -0.31], [lx, 0.016, 0.31], 0.012, 6);
    for (const s of [-1, 1]) b.box('black', [0.04, 0.03, 0.05], at(lx, 0.015, s * 0.32));
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// (task studio-surface-military-base-20261128-204709-01, lane KIT) the Military Base kinds

/** HESCO bastion 2.1 x 1.05 x 1.4: two geotextile-lined fill blocks (bulging sides, mounded gravel tops) in a welded-mesh cage, coil pins. */
function hesco(b: MeshB): void {
  const {w, d, h, cell, pitch} = SR_HESCO, hw = w / 2, hd = d / 2, t = 0.006, e = 0.012;
  for (const cx of [-cell / 2, cell / 2]) {
    b.bulgeBox('bagTan', 'soil', [cell - 0.06, h - 0.09, d - 0.06], at(cx, 0, 0), 0.016, 6, 5);
    // the geotextile lip folded over the cage rim
    for (const s of [-1, 1]) b.box('bagTan', [cell - 0.04, 0.05, 0.02], at(cx, h - 0.07, s * (hd - 0.03)));
  }
  // the welded mesh: verticals + horizontals on the four outer faces, just proud of the fill
  const nx = Math.round((w - 2 * e) / pitch), nz = Math.round((d - 2 * e) / pitch), ny = Math.round((h - 0.03) / pitch);
  for (const s of [-1, 1]) {
    const z = s * (hd - e);
    for (let i = 0; i <= nx; i++) { const x = -hw + e + (i * (w - 2 * e)) / nx; b.wire('wire', [x, 0, z], [x, h - 0.004, z], t); }
    for (let j = 0; j <= ny; j++) { const y = 0.03 + (j * (h - 0.034 - 0.03)) / ny; b.wire('wire', [-hw + e, y, z], [hw - e, y, z], t); }
    const x = s * (hw - e);
    for (let i = 0; i <= nz; i++) { const zz = -hd + e + (i * (d - 2 * e)) / nz; b.wire('wire', [x, 0, zz], [x, h - 0.004, zz], t); }
    for (let j = 0; j <= ny; j++) { const y = 0.03 + (j * (h - 0.034 - 0.03)) / ny; b.wire('wire', [x, y, -hd + e], [x, y, hd - e], t); }
  }
  // the coil-joint pins at the cell corners
  for (const x of [-hw + e, 0, hw - e]) for (const s of [-1, 1]) b.cyl('galv', 0.009, 0.009, h - 0.004, at(x, 0, s * (hd - e)), 6, 2);
}

/** Concertina coil 3.0 x 0.9 x 0.9: razor-wire loops alternately leaning (the clipped coil's diamonds), barbs, two pickets. */
function concertina(b: MeshB): void {
  const {w, r, loops} = SR_CONCERTINA, cy = r + 0.02, tilt = 0.42, seg = 16, t = 0.0045;
  const span = w / 2 - 0.02 - r * Math.sin(tilt * 1.15);
  for (let i = 0; i < loops; i++) {
    const x0 = -span + (2 * span * i) / (loops - 1), tl = (i % 2 ? 1 : -1) * tilt * (0.85 + 0.3 * hash(i, 3)), rr = r * (0.95 + 0.05 * hash(i, 5));
    const ph = hash(i, 9) * Math.PI * 2;
    const pt = (k: number): V3 => { const a = ph + (k / seg) * Math.PI * 2, yy = Math.sin(a) * rr, zz = Math.cos(a) * rr; return [x0 + yy * Math.sin(tl), cy + yy * Math.cos(tl), zz]; };
    for (let k = 0; k < seg; k++) {
      const p = pt(k), q = pt(k + 1);
      b.wire('wire', p, q, t);
      if (k % 2 === 0) { // a razor barb across the wire (toward the coil's axis and out)
        const m: V3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], dy = m[1] - cy, dz = m[2], l = Math.hypot(dy, dz) || 1;
        b.wire('wire', [m[0], m[1] - (dy / l) * 0.018, m[2] - (dz / l) * 0.018], [m[0] + 0.01, m[1] + (dy / l) * 0.012, m[2] + (dz / l) * 0.012], 0.007);
      }
    }
  }
  for (const x of [-1.25, 1.25]) { b.box('steelDark', [0.045, 0.88, 0.012], at(x, 0.44, 0)); b.box('steelDark', [0.012, 0.88, 0.045], at(x - 0.017, 0.44, 0.017)); }
}

/** Steel-leg watchtower 3.2 x 3.2 x 8.0: footing pads, splayed square legs with X bracing, the platform, a sandbag rail, roof, ladder. */
function watchtower(b: MeshB): void {
  const {legBase: lb, legTop: lt, legW, deckY, deckTop, roofY} = SR_WATCHTOWER;
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const, y0 = 0.12;
  const legAt = (y: number) => lb + (lt - lb) * ((y - y0) / (deckY - y0));
  for (const [sx, sz] of C) {
    b.box('concrete', [0.44, y0, 0.44], at(sx * lb, y0 / 2, sz * lb));
    b.box('steelDark', [0.3, 0.02, 0.3], at(sx * lb, y0 + 0.01, sz * lb));
    b.bar('steelDark', [sx * lb, y0, sz * lb], [sx * lt, deckY, sz * lt], legW);
  }
  // X bracing and girts on the four faces (between consecutive corners)
  const lv = [y0 + 0.15, 2.6, deckY - 0.08];
  for (let f = 0; f < 4; f++) {
    const [ax, az] = C[f], [bx, bz] = C[(f + 1) % 4];
    const P = (sx: number, sz: number, y: number): V3 => { const l = legAt(y) - legW / 2 - 0.02; return [sx * l, y, sz * l]; };
    for (let k = 0; k + 1 < lv.length; k++) {
      b.bar('steelDark', P(ax, az, lv[k]), P(bx, bz, lv[k + 1]), 0.05, 0.05);
      b.bar('steelDark', P(bx, bz, lv[k]), P(ax, az, lv[k + 1]), 0.05, 0.05);
    }
    for (const y of lv.slice(1)) b.bar('steelDark', P(ax, az, y), P(bx, bz, y), 0.07, 0.07);
  }
  // the platform: deck beams + the plank deck (to deckTop)
  for (const s of [-1, 1]) b.box('steelDark', [2.9, 0.12, 0.12], at(0, deckY - 0.06 + 0.02, s * (lt - 0.02)));
  b.box('wood', [2.96, deckTop - deckY, 2.96], at(0, (deckY + deckTop) / 2, 0));
  // the sandbag rail: four courses round the deck edge (a gap at the back for the ladder)
  const H = 0.15, pitch = 0.148, W = 0.26, L = 0.5, E = 1.48, off = E - W / 2;
  /** A course from a to b: whole bags, odd courses starting with a half bag (bond). */
  const course = (a: number, c: number, sh: number): [number, number][] => {
    const out: [number, number][] = [];
    let s = a;
    if (sh > 0) { out.push([a + sh / 2, sh]); s = a + sh; }
    while (s < c - 0.05) { const e = Math.min(c, s + L); out.push([(s + e) / 2, e - s]); s = e; }
    return out;
  };
  let n = 0;
  for (let r = 0; r < 4; r++) {
    const y = deckTop + 0.82 * H / 2 + r * pitch, sh = r % 2 ? L / 2 : 0;
    for (const s of [-1, 1]) {
      for (const [x, l] of course(-E, E, sh)) { // front (+Z) / back (-Z) rows
        if (s < 0 && Math.abs(x) < 0.4) continue; // the ladder gap
        const j = hash(n++, r + 11);
        b.pillow(j < 0.3 ? 'bagOlive' : 'bagTan', l * 0.96, H * (0.94 + 0.06 * j), W, at(x, y, s * off, (j - 0.5) * 0.04), 8, 4);
      }
      for (const [z, l] of course(-(E - W), E - W, sh)) { // side rows (between the front / back rows)
        const j = hash(n++, r + 23);
        b.pillow(j < 0.3 ? 'bagOlive' : 'bagTan', l * 0.96, H * (0.94 + 0.06 * j), W, at(s * off, y, z, Math.PI / 2 + (j - 0.5) * 0.04), 8, 4);
      }
    }
  }
  // corner posts to the roof, a top rail, the corrugated roof (4 degrees mono-pitch) on two beams
  const tilt = 0.07, roofC = roofY + 0.21, under = (z: number) => roofC + Math.sin(tilt) * z - 0.025 / Math.cos(tilt);
  for (const [sx, sz] of C) b.bar('steelDark', [sx * 1.38, deckTop, sz * 1.38], [sx * 1.38, under(sz * 1.38) - 0.08, sz * 1.38], 0.07);
  for (const s of [-1, 1]) b.bar('steelDark', [-1.42, under(s * 1.38) - 0.04, s * 1.38], [1.42, under(s * 1.38) - 0.04, s * 1.38], 0.08, 0.08);
  b.box('shutter', [3.2, 0.05, 3.18], at(0, roofC, 0, 0, -tilt)); // (rising toward +Z: the posts / beams meet its underside)
  // the ladder up the back face to the rail gap
  for (const s of [-1, 1]) b.bar('steelDark', [s * 0.24, 0, -1.5], [s * 0.24, deckTop + 0.95, -1.5], 0.05, 0.03);
  for (let y = 0.3; y < deckTop + 0.1; y += 0.3) b.tube('steelDark', [-0.24, y, -1.5], [0.24, y, -1.5], 0.014, 6);
}

/** Boom gate post 0.6 x 0.6 x 1.25: concrete pad, olive housing, the pivot hub, the counterweighted red / white arm raised or snapped. */
function boomGate(b: MeshB, variant: number): void {
  const G = SR_BOOM_GATE, broken = (variant & 1) === SR_BOOM_BROKEN;
  b.box('concrete', [0.6, 0.1, 0.6], at(0, 0.05, 0));
  b.box('olive', [0.34, 0.9, 0.3], at(0, 0.55, 0));
  b.box('olive', [0.4, 0.04, 0.36], at(0, 1.02, 0));
  b.box('paintYellow', [0.345, 0.08, 0.305], at(0, 0.88, 0));
  b.cyl('steelDark', 0.075, 0.075, 0.13, at(0, G.pivotY, 0.15, 0, Math.PI / 2), 12); // the pivot hub (axis along Z)
  b.box('steelDark', [0.12, 0.14, 0.04], at(0, 1.07, 0.16));
  const a = ((broken ? G.brokenDeg : G.raisedDeg) * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a), z = G.armZ;
  const pt = (s: number): V3 => [ux * s, G.pivotY + uy * s, z];
  // the tail + counterweight (opposite the arm)
  b.bar('steelDark', pt(0), pt(-G.tail), 0.08, 0.06);
  b.bar('steelDark', pt(-G.tail + 0.13), pt(-G.tail - 0.02), 0.22, 0.1);
  const L = broken ? G.brokenL : G.armL, seg = 0.5;
  for (let s = 0.06, i = 0; s < L - 1e-6; s += seg, i++) b.bar(i % 2 ? 'paintWhite' : 'paintRed', pt(s), pt(Math.min(L, s + seg)), 0.09, 0.07);
  if (broken) { // the splintered end: two bent slivers of the arm's skin
    b.bar('paintWhite', pt(L - 0.02), [ux * (L + 0.16) - uy * 0.03, G.pivotY + uy * (L + 0.16) + ux * 0.03, z + 0.02], 0.03, 0.02);
    b.bar('paintWhite', pt(L - 0.02), [ux * (L + 0.1) + uy * 0.035, G.pivotY + uy * (L + 0.1) - ux * 0.035, z - 0.02], 0.025, 0.02);
  } else b.box('black', [0.04, 0.12, 0.09], at(...pt(L + 0.02), 0, 0, a - Math.PI / 2)); // the arm's end cap
}

/** Sentry booth 2.2 x 2.2 x 2.8: concrete plinth, olive steel walls with a window band on four sides, the front door, flat roof. */
function guardBooth(b: MeshB): void {
  const {plinth, sill, head, roofY, h} = SR_GUARD_BOOTH, o = 1.02, t = 0.06;
  b.box('concrete', [2.1, plinth, 2.1], at(0, plinth / 2, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('olive', [0.1, roofY - plinth, 0.1], at(sx * 1.0, (plinth + roofY) / 2, sz * 1.0));
  const wall = (s: number, alongX: boolean, x0: number, x1: number, y0: number, y1: number, m: KitMat = 'olive', th = t) => {
    const c = (x0 + x1) / 2, l = x1 - x0;
    b.box(m, alongX ? [l, y1 - y0, th] : [th, y1 - y0, l], at(alongX ? c : s * o, (y0 + y1) / 2, alongX ? s * o : c));
  };
  for (const s of [-1, 1]) for (const ax of [true, false]) {
    const front = ax && s > 0; // the front (+Z) carries the door on its +X half
    const segs: [number, number][] = front ? [[-0.95, 0.12]] : [[-0.95, 0.95]];
    for (const [x0, x1] of segs) {
      wall(s, ax, x0, x1, plinth, sill);
      wall(s, ax, x0, x1, head, roofY);
      wall(s, ax, x0, x1, sill, head, 'lens', 0.02); // the window band (dark, dead glass)
      for (const xm of [x0 + 0.03, (x0 + x1) / 2, x1 - 0.03]) wall(s, ax, xm - 0.025, xm + 0.025, sill, head, 'galv', 0.07); // mullions
      wall(s, ax, x0, x1, sill - 0.03, sill, 'galv', 0.1); // the sill
    }
  }
  // the door (front +Z, x 0.14 .. 0.95): a leaf with its small window, frame and handle
  b.box('olive', [0.79, 1.98, 0.05], at(0.545, plinth + 0.99, o + 0.005));
  b.box('lens', [0.42, 0.5, 0.02], at(0.545, plinth + 1.5, o + 0.035));
  b.box('galv', [0.05, 0.05, 0.05], at(0.22, plinth + 1.0, o + 0.05));
  b.box('galv', [0.85, 0.06, 0.07], at(0.545, plinth + 2.01, o));
  wall(1, true, 0.12, 0.95, plinth + 2.04, roofY);
  // roof slab with a drip edge, a dead lamp over the door
  b.box('steelDark', [2.2, h - roofY - 0.02, 2.2], at(0, (roofY + h - 0.02) / 2, 0));
  b.box('steelDark', [2.16, 0.02, 2.16], at(0, h - 0.01, 0));
  b.box('lens', [0.2, 0.1, 0.12], at(0.545, roofY - 0.08, o + 0.02));
}

/** Flagpole 0.5 x 0.5 x 10: concrete footing, tapered pole, finial, halyard + cleat, the tattered olive flag flying toward +X. */
function flagpole(b: MeshB): void {
  const {h, base, flagY0, flagY1, flagL} = SR_FLAGPOLE;
  b.box('concrete', [0.5, base, 0.5], at(0, base / 2, 0));
  b.cyl('galv', 0.085, 0.072, 0.22, at(0, base, 0), 12, 2);
  const top = h - 0.16;
  b.cyl('galv', 0.062, 0.036, top - base, at(0, base, 0), 12, 0);
  b.cyl('galv', 0.05, 0.05, 0.05, at(0, top, 0), 12, 2); // the truck
  b.cyl('galv', 0.012, 0.045, 0.05, at(0, top + 0.05, 0), 10, 0); // the finial: a double cone
  b.cyl('galv', 0.045, 0, 0.06, at(0, top + 0.1, 0), 10, 0);
  b.box('steelDark', [0.03, 0.14, 0.05], at(0.06, 1.2, 0)); // the cleat
  b.wire('black', [0.075, 1.2, 0.012], [0.05, top, 0.012], 0.006); // the halyard
  // the flag: six torn horizontal bands (their fly ends ragged), waving in Z, drooping a little toward the fly
  const bands = 6, bh = (flagY1 - flagY0) / bands, x0 = 0.055, seg = 0.15;
  for (let i = 0; i < bands; i++) {
    const L = flagL * (i === bands - 1 ? 0.95 : 0.55 + 0.4 * hash(i, 31)), yc = flagY1 - (i + 0.5) * bh;
    const zAt = (x: number) => 0.11 * Math.sin(2.3 * x + 0.6) * Math.min(1, x / 0.4), yAt = (x: number) => yc - 0.1 * (x / flagL) ** 1.6;
    for (let x = x0; x < x0 + L - 1e-6; x += seg) {
      const xe = Math.min(x0 + L, x + seg), shrink = 1 - 0.35 * Math.max(0, (xe - x0 - L + 0.3) / 0.3) * hash(i, Math.round(x * 100));
      b.bar('vinyl', [x, yAt(x), zAt(x)], [xe, yAt(xe), zAt(xe)], (bh - 0.012) * shrink, 0.008);
    }
  }
}

/** Armory weapon rack 1.6 x 0.5 x 1.7: steel end frames, a mesh back, three rubber-matted shelves with front lips, a top cap. */
function weaponRack(b: MeshB): void {
  const {w, d, h, shelves} = SR_WEAPON_RACK, hx = w / 2 - 0.025, hz = d / 2 - 0.025;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) b.box('steelDark', [0.05, h - 0.03, 0.05], at(sx * hx, (h - 0.03) / 2, sz * hz));
    for (const y of [0.06, h - 0.1]) b.box('steelDark', [0.04, 0.04, d - 0.1], at(sx * hx, y, 0));
    b.bar('steelDark', [sx * hx, 0.1, -hz + 0.04], [sx * hx, h - 0.14, hz - 0.04], 0.025, 0.025); // end brace
  }
  b.box('grille', [w - 0.1, h - 0.16, 0.012], at(0, (h - 0.03) / 2 + 0.05, -hz)); // the mesh back panel
  for (const s of shelves) {
    b.box('steelDark', [w - 0.06, 0.025, d - 0.06], at(0, s.y - 0.006 - 0.0125, 0));
    b.box('black', [s.x1 - s.x0, 0.006, s.z1 - s.z0], at(0, s.y - 0.003, (s.z0 + s.z1) / 2));
    b.box('steelDark', [w - 0.06, 0.035, 0.018], at(0, s.y + 0.0175 - 0.006, hz + 0.004)); // the front lip
  }
  b.box('steelDark', [w, 0.03, d], at(0, h - 0.015, 0)); // top cap
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('black', [0.05, 0.012, 0.05], at(sx * hx, 0.006, sz * hz)); // rubber feet
}

/** Steel double bunk 2.0 x 0.95 x 1.75: corner posts, two sprung decks with fixed pads, the upper guard rail, end bars as a ladder (+X). */
function bunkBed(b: MeshB): void {
  const {w, d, h, lowerTop, upperTop} = SR_BUNK_BED, hx = w / 2 - 0.025, hz = d / 2 - 0.025, pad = 0.075;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box('olive', [0.045, h - 0.02, 0.045], at(sx * hx, (h - 0.02) / 2 + 0.01, sz * hz));
    b.box('black', [0.05, 0.02, 0.05], at(sx * hx, 0.01, sz * hz)); // foot caps
    b.box('black', [0.05, 0.02, 0.05], at(sx * hx, h - 0.01, sz * hz)); // top caps
  }
  for (const top of [lowerTop, upperTop]) {
    const fy = top - pad - 0.03; // deck frame rail centre
    for (const s of [-1, 1]) b.box('olive', [w - 0.09, 0.05, 0.03], at(0, fy, s * hz));
    for (const s of [-1, 1]) b.box('olive', [0.03, 0.05, d - 0.09], at(s * hx, fy, 0));
    for (let i = 0; i < 7; i++) b.box('galv', [0.02, 0.008, d - 0.1], at(-hx + 0.12 + (i * (2 * hx - 0.24)) / 6, fy + 0.02, 0)); // springs / straps
    b.box('vinyl', [w - 0.13, pad, d - 0.13], at(0, top - pad / 2, 0));
  }
  const rail = upperTop + 0.24;
  b.box('olive', [w - 0.09, 0.035, 0.03], at(0, rail, -hz)); // back guard rail (full)
  b.box('olive', [1.05, 0.035, 0.03], at(-hx + 0.55, rail, hz)); // front guard rail (head half)
  b.box('olive', [0.03, rail - upperTop + 0.04, 0.03], at(-hx + 1.07, (rail + upperTop - 0.04) / 2, hz));
  for (const s of [-1, 1]) for (const y of [0.7, rail]) b.box('olive', [0.03, 0.035, d - 0.09], at(s * hx, y, 0)); // head / foot bars
  for (const y of [lowerTop + 0.27, lowerTop + 0.55]) b.box('olive', [0.03, 0.03, d - 0.09], at(hx, y, 0)); // the foot-end ladder rungs
}

/** Helipad windsock 0.5 x 0.5 x 6.0: concrete footing, a steel mast, the swivel hoop and the orange / white sock streaming toward +X. */
function windsock(b: MeshB): void {
  const {h, sockY, sockL, mouthR} = SR_WINDSOCK, base = 0.3, x0 = 0.14, n = 12;
  b.box('concrete', [0.5, base, 0.5], at(0, base / 2, 0));
  b.cyl('galv', 0.07, 0.06, 0.18, at(0, base, 0), 10, 2);
  b.cyl('galv', 0.05, 0.04, h - base - 0.04, at(0, base, 0), 10, 0);
  b.cyl('galv', 0.05, 0.05, 0.04, at(0, h - 0.04, 0), 10, 2);
  // the swivel: two arms to the mouth hoop
  for (const s of [-1, 1]) b.wire('galv', [0, sockY + s * 0.12, 0], [x0, sockY + s * mouthR, 0], 0.02);
  for (let k = 0; k < 16; k++) {
    const a0 = (k / 16) * Math.PI * 2, a1 = ((k + 1) / 16) * Math.PI * 2;
    b.wire('galv', [x0, sockY + Math.sin(a0) * mouthR, Math.cos(a0) * mouthR], [x0, sockY + Math.sin(a1) * mouthR, Math.cos(a1) * mouthR], 0.014);
  }
  // the sock: five bands, each lofted outside (clockwise rings) and inside (reversed) so it reads hollow from the mouth
  const ring = (r: number, yc: number, inner: boolean): [number, number][] => {
    const out: [number, number][] = [];
    for (let k = 0; k < n; k++) { const t = Math.PI / 2 - (k / n) * Math.PI * 2; out.push([r * Math.cos(t), yc + r * Math.sin(t)]); }
    return inner ? out.reverse() : out;
  };
  const st = (u: number, inner: boolean) => ({x: x0 + u * sockL, prof: ring((mouthR - 0.17 * u) * (inner ? 0.97 : 1), sockY - 0.38 * u ** 1.6, inner)});
  for (let i = 0; i < 5; i++) for (const inner of [false, true]) {
    const u0 = i / 5, u1 = (i + 1) / 5;
    b.loftX(i % 2 ? 'paintWhite' : 'paintOrange', [st(u0, inner), st((u0 + u1) / 2, inner), st(u1, inner)], at(0, 0, 0), false);
  }
}

const BUILD: Readonly<Record<SurfaceDrawnKind, (b: MeshB, variant: number) => void>> = {
  srSandbagWall: sandbagWall, srJerseyBarrier: jerseyBarrier, srTrafficCone: trafficCone, srFireHydrant: fireHydrant, srStreetLamp: streetLamp,
  srTrafficSignal: trafficSignal, srStreetSign: (b, v) => streetSign(b, srStreetSignStreets(v).b >= 0 ? 2 : 1), srChainFence: chainFence, srBollard: bollard,
  srMapTable: mapTable, srFieldRadio: fieldRadio, srCot: cot,
  // (task studio-surface-military-base-20261128-204709-01, lane KIT) the Military Base kinds
  srHesco: hesco, srConcertina: concertina, srWatchtower: watchtower, srBoomGate: boomGate, srGuardBooth: guardBooth, srFlagpole: flagpole,
  srWeaponRack: weaponRack, srBunkBed: bunkBed, srWindsock: windsock,
};

/** The geometry batch a placement variant draws with (only the street sign has two: one or two blades). */
export function surfaceKitVariantKey(kind: SurfaceDrawnKind, variant: number): string {
  if (kind === 'srBoomGate') return (variant & 1) === SR_BOOM_BROKEN ? 'broken' : 'v0'; // (lane KIT, Military Base: raised / broken arm)
  return kind === 'srStreetSign' ? (srStreetSignStreets(variant).b >= 0 ? 'b2' : 'b1') : 'v0';
}

const cache = new Map<string, KitMesh>();
/** The kind's triangles per material for a placement variant (cached per variant key). */
export function surfaceKitMesh(kind: SurfaceDrawnKind, variant = 0): KitMesh {
  const key = `${kind}|${surfaceKitVariantKey(kind, variant)}`;
  let m = cache.get(key);
  if (!m) {
    const b = new MeshB();
    BUILD[kind](b, variant);
    cache.set(key, (m = b.out));
  }
  return m;
}

/** Triangle count of a kit mesh (all materials). */
export const kitTriangles = (m: KitMesh): number => [...m.values()].reduce((s, q) => s + q.idx.length / 3, 0);
