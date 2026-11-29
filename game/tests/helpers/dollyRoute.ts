// Task studio-surface-military-base-meshy-auth-recovery-20261128-235333-01 (lane CRATE, step 2): a LOADED DOLLY's route on a real level
// with the RUNTIME's own move rule — world/fuelCartPhysics.ts moveCart (core/physics.ts collision against the Levels + PropIndex with the
// body's clear height, then the floor rule: the footprint's centre + rim on floor within a step / drop) — searched by A* over lattice
// nodes anchored at the start (STEP apart, 8 neighbours). An edge is one FULL, unslid moveCart step (a refused or slid step is no edge),
// so every route found is a sequence of moves the controller makes as given. Used by tests/ammo-crate-base.test.ts (the base crates'
// routes out to the truck's loading point) and tests/ammo-crate-rollout.test.ts (the path the grabbed crate is walked along).
import {moveCart, type CartBody, type CartWorld} from '../../src/world/fuelCartPhysics';

export const DOLLY_ROUTE = {step: 0.25, maxNodes: 600_000} as const;
const DIRS: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** A dolly body as the cart controller sees it (footprint radius, clear height, mass). */
export const dollyBody = (r: number, h: number, kg: number, x = 0, y = 0, z = 0, level = 0): CartBody =>
  ({x, y, z, yaw: 0, vx: 0, vz: 0, level, units: 0, kg, r, h});

/** A binary min-heap of keys by f. */
class Heap {
  private readonly f: number[] = [];
  private readonly k: number[] = [];
  get size(): number { return this.k.length; }
  push(f: number, k: number): void {
    const F = this.f, K = this.k;
    let i = K.length;
    F.push(f); K.push(k);
    while (i > 0) { const p = (i - 1) >> 1; if (F[p] <= F[i]) break; [F[p], F[i]] = [F[i], F[p]]; [K[p], K[i]] = [K[i], K[p]]; i = p; }
  }
  pop(): number {
    const F = this.f, K = this.k, top = K[0], lf = F.pop()!, lk = K.pop()!;
    if (K.length) {
      F[0] = lf; K[0] = lk;
      let i = 0;
      for (;;) {
        const a = 2 * i + 1, b = a + 1;
        let m = i;
        if (a < K.length && F[a] < F[m]) m = a;
        if (b < K.length && F[b] < F[m]) m = b;
        if (m === i) break;
        [F[m], F[i]] = [F[i], F[m]]; [K[m], K[i]] = [K[i], K[m]]; i = m;
      }
    }
    return top;
  }
}

export interface DollyRoute { len: number; nodes: number; path: {x: number; z: number}[] }

/**
 * The dolly's route from `from` (its centre, floor height, storey) to within `near` m of `to`, or null (none inside the node bound).
 * `body` gives the footprint / clear height / mass (dollyBody).
 */
export function dollyRoute(w: CartWorld, body: CartBody, from: {x: number; y: number; z: number; level: number}, to: {x: number; z: number}, near: number): DollyRoute | null {
  const STEP = DOLLY_ROUTE.step, H = (x: number, z: number) => Math.max(0, Math.hypot(x - to.x, z - to.z) - near);
  const OFF = 4096, key = (ix: number, iz: number) => (ix + OFF) * 8192 + (iz + OFF);
  const g = new Map<number, number>(), st = new Map<number, {y: number; level: number}>(), prev = new Map<number, number>(), heap = new Heap();
  const k0 = key(0, 0);
  g.set(k0, 0);
  st.set(k0, {y: from.y, level: from.level});
  heap.push(H(from.x, from.z), k0);
  const b = {...body}, done = new Set<number>();
  const xz = (k: number) => ({x: from.x + (Math.floor(k / 8192) - OFF) * STEP, z: from.z + ((k % 8192) - OFF) * STEP});
  while (heap.size) {
    const k = heap.pop();
    if (done.has(k)) continue;
    done.add(k);
    if (done.size > DOLLY_ROUTE.maxNodes) return null;
    const ix = Math.floor(k / 8192) - OFF, iz = (k % 8192) - OFF, x = from.x + ix * STEP, z = from.z + iz * STEP, s = st.get(k)!, gk = g.get(k)!;
    if (Math.hypot(x - to.x, z - to.z) <= near) {
      const path: {x: number; z: number}[] = [];
      for (let q: number | undefined = k; q !== undefined; q = prev.get(q)) path.push(xz(q));
      return {len: gk, nodes: done.size, path: path.reverse()};
    }
    for (const [dx, dz] of DIRS) {
      const nk = key(ix + dx, iz + dz);
      if (done.has(nk)) continue;
      Object.assign(b, {x, z, y: s.y, level: s.level});
      const tx = from.x + (ix + dx) * STEP, tz = from.z + (iz + dz) * STEP;
      if (!moveCart(b, w, dx * STEP, dz * STEP) || Math.abs(b.x - tx) > 1e-4 || Math.abs(b.z - tz) > 1e-4) continue;
      const ng = gk + STEP * Math.hypot(dx, dz);
      if (ng >= (g.get(nk) ?? Infinity)) continue;
      g.set(nk, ng);
      st.set(nk, {y: b.y, level: b.level});
      prev.set(nk, k);
      heap.push(ng + H(tx, tz), nk);
    }
  }
  return null;
}
