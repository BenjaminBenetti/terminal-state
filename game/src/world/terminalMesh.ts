// Task studio-station-city-level-20261128-205735-01 (lane ARCH): THE GRAND TERMINAL's geometry accumulator — merged triangles (positions,
// normals, UVs, optional vertex colours) per material and chunk (never one Mesh per member: world/mallArch.ts Mesher pattern), with the
// primitives the canopy / gables / balustrades / exterior use. Pure three.js geometry; no materials.

import * as THREE from 'three';

type P3 = readonly [number, number, number] | readonly number[];

/** Merged triangles (counter-clockwise toward the given normal). */
export class TMesh {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  /** Vertex colour of the next vertices (null: no colour attribute). */
  color: readonly [number, number, number] | null = null;
  get empty(): boolean { return !this.idx.length; }
  get triangles(): number { return this.idx.length / 3; }
  private v(p: P3, n: P3, u: number, w: number): number {
    const b = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(u, w);
    if (this.color) this.col.push(this.color[0], this.color[1], this.color[2]);
    return b;
  }
  /** Quad p0..p3 (any winding: fixed to face `n`), uv per corner. */
  quad(p: readonly P3[], n: P3, uv: readonly (readonly number[])[]): void {
    const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2];
    const bx = p[2][0] - p[0][0], by = p[2][1] - p[0][1], bz = p[2][2] - p[0][2];
    const d = (ay * bz - az * by) * n[0] + (az * bx - ax * bz) * n[1] + (ax * by - ay * bx) * n[2];
    const order = d < 0 ? [0, 3, 2, 1] : [0, 1, 2, 3];
    const b = this.pos.length / 3;
    for (const i of order) this.v(p[i], n, uv[i][0], uv[i][1]);
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  /** Both faces of a quad (glass panels). */
  quad2(p: readonly P3[], n: P3, uv: readonly (readonly number[])[]): void {
    this.quad(p, n, uv);
    this.quad(p, [-n[0], -n[1], -n[2]], uv);
  }
  /** Quad with its own flat normal from the corners (p0 p1 p2 order gives the facing). */
  flat(p: readonly P3[], uv: readonly (readonly number[])[]): void {
    const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2];
    const bx = p[2][0] - p[0][0], by = p[2][1] - p[0][1], bz = p[2][2] - p[0][2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    this.quad(p, [nx, ny, nz], uv);
  }
  /** Triangle p0 p1 p2 with its own flat normal (counter-clockwise = front); `both`: the back face too. */
  tri(p0: P3, p1: P3, p2: P3, both = false): void {
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    const b = this.pos.length / 3;
    this.v(p0, [nx, ny, nz], 0, 0); this.v(p1, [nx, ny, nz], 1, 0); this.v(p2, [nx, ny, nz], 0.5, 1);
    this.idx.push(b, b + 1, b + 2);
    if (both) {
      const c = this.pos.length / 3;
      this.v(p0, [-nx, -ny, -nz], 0, 0); this.v(p2, [-nx, -ny, -nz], 0.5, 1); this.v(p1, [-nx, -ny, -nz], 1, 0);
      this.idx.push(c, c + 1, c + 2);
    }
  }
  /** Axis-aligned box (all six faces). */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): void {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    const U = [[0, 0], [1, 0], [1, 1], [0, 1]];
    this.quad([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], U);
    this.quad([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0], U);
    this.quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], U);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], U);
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], U);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], U);
  }
  /** Box between two points (cross-section t x t2, `up` hint for its orientation): four sides + caps. */
  beam(a: P3, b: P3, t: number, t2 = t): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = d.length();
    if (len < 1e-4) return;
    d.divideScalar(len);
    const ref = Math.abs(d.y) < 0.95 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const s = new THREE.Vector3().crossVectors(d, ref).normalize(), u = new THREE.Vector3().crossVectors(s, d).normalize();
    const hs = t / 2, hu = t2 / 2;
    const corner = (p: P3, i: number): number[] => {
      const ss = i === 0 || i === 3 ? -hs : hs, uu = i < 2 ? -hu : hu;
      return [p[0] + s.x * ss + u.x * uu, p[1] + s.y * ss + u.y * uu, p[2] + s.z * ss + u.z * uu];
    };
    const A = [0, 1, 2, 3].map(i => corner(a, i)), B = [0, 1, 2, 3].map(i => corner(b, i));
    const normals = [u.clone().negate(), s.clone(), u.clone(), s.clone().negate()];
    // sides between corner k and k+1 (0-1: -u, 1-2: +s, 2-3: +u, 3-0: -s)
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4, nn = normals[k];
      this.quad([A[k], A[k1], B[k1], B[k]], [nn.x, nn.y, nn.z], [[0, 0], [1, 0], [1, len], [0, len]]);
    }
    this.quad(A, [-d.x, -d.y, -d.z], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    this.quad(B, [d.x, d.y, d.z], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  /** Open prism (a tube of `sides` facets, radius r) from a to b: no caps (ends meet at nodes). */
  tube(a: P3, b: P3, r: number, sides = 6): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = d.length();
    if (len < 1e-4) return;
    d.divideScalar(len);
    const ref = Math.abs(d.y) < 0.95 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const s = new THREE.Vector3().crossVectors(d, ref).normalize(), u = new THREE.Vector3().crossVectors(s, d).normalize();
    const base = this.pos.length / 3;
    for (let k = 0; k <= sides; k++) {
      const th = (k / sides) * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
      const nx = s.x * c + u.x * sn, ny = s.y * c + u.y * sn, nz = s.z * c + u.z * sn;
      this.v([a[0] + nx * r, a[1] + ny * r, a[2] + nz * r], [nx, ny, nz], k / sides, 0);
      this.v([b[0] + nx * r, b[1] + ny * r, b[2] + nz * r], [nx, ny, nz], k / sides, len);
    }
    for (let k = 0; k < sides; k++) {
      const i0 = base + 2 * k, i1 = i0 + 1, i2 = i0 + 2, i3 = i0 + 3;
      this.idx.push(i0, i1, i2, i1, i3, i2);
    }
  }
  /** The merged mesh (null when empty); `tag.levels` / `tag.level` for the level culler. */
  mesh(mat: THREE.Material, name: string, tag: {level?: number; levels?: readonly number[]}): THREE.Mesh | null {
    if (this.empty) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col.length === this.pos.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    if (tag.levels && tag.levels.length) m.userData.levels = [...tag.levels];
    else if (tag.level !== undefined) m.userData.level = tag.level;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    return m;
  }
}

/** Accumulators keyed by (part, chunk): one TMesh each. */
export class TMeshSet {
  readonly map = new Map<string, {part: string; chunk: string; m: TMesh}>();
  at(part: string, chunk: string): TMesh {
    const k = `${part}@${chunk}`;
    let e = this.map.get(k);
    if (!e) this.map.set(k, (e = {part, chunk, m: new TMesh()}));
    return e.m;
  }
}
