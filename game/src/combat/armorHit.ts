// Task studio-surface-military-base-20261128-204709-01 (lane ARMOR): ONE armour step for every bullet path — the player's hitscan rounds and
// shotgun pellets (game.ts fire), a melee blow (game.ts meleeContact) and the train's roof sentry (world/sentryTurret.ts fire). The rule
// (what gets through, what a piece stops, when it breaks): ai/armoredZombie.ts resolveArmorHit; the pieces: ai/armoredGear.ts.
//
// Feedback of a hit a standing piece took (`deflected`): metal sparks at the hit point (the existing impact fx, 'metal': sparks, no decal)
// and the metal ring (sfx impact 'metal'; `ring: false` for the 2nd..nth pellet of one shot on the same enemy), and NONE of the flesh
// feedback — the caller skips the wound / blood / flesh pieces (DamageSystem.hitZombie) and the flesh hit confirm for it. A BREAK: the louder
// clang (sfx armorClang) and the piece leaves the body as a rigid chunk (physics/chunks.ts, bounded). An enemy without armour: null (the
// caller's path is exactly as before). Part-less damage (fire, explosions, acid, the burst, the train's armour) never comes here.

import * as THREE from 'three';
import {resolveArmorHit, type ArmorHit, type ArmorPart, type ArmorSource} from '../ai/armoredZombie';
import {breakArmorPiece, type ArmorChunkSink, type ArmorWear} from '../ai/armoredGear';

/** What the step needs from its host (Game / the sentry's host; every member optional: Node fakes may omit them). */
export interface ArmorHitHost {
  fx?: {impact?(pos: THREE.Vector3, normal: THREE.Vector3, surface: never, opts?: object): void} | null;
  sfx?: unknown;
  chunks?: ArmorChunkSink | null;
}

interface ArmorSfx {
  impact?(x: number, y: number, z: number, surface: 'metal' | 'sheet'): void;
  armorClang?(x: number, y: number, z: number): void;
}

const N = new THREE.Vector3();

/**
 * Resolve one head / torso / limb hit of `amount` (after falloff and the part multiplier) on enemy `z` at `point` (shot direction `dir`)
 * through its armour, with its feedback. Null when the enemy has no armour (nothing happens: the caller's own path).
 */
export function enemyArmorHit(host: ArmorHitHost, z: {armor?: ArmorWear | null}, part: ArmorPart, amount: number, src: ArmorSource,
  point: THREE.Vector3, dir: THREE.Vector3, o: {ring?: boolean} = {}): ArmorHit | null {
  const wear = z.armor;
  if (!wear) return null;
  const r = resolveArmorHit(wear.state, part, amount, src);
  if (!r.deflected) return r;
  wear.counts.deflected++;
  const sfx = host.sfx as ArmorSfx | null | undefined;
  N.copy(dir).negate();
  host.fx?.impact?.(point, N, 'metal' as never, {decal: false, chips: 2, dust: 0.4});
  if (r.plateBroke || r.helmetBroke) {
    breakArmorPiece(wear, r.plateBroke ? 'plate' : 'helmet', dir, host.chunks ?? null);
    if (sfx?.armorClang) sfx.armorClang(point.x, point.y, point.z); else sfx?.impact?.(point.x, point.y, point.z, 'sheet');
  } else if (o.ring !== false) sfx?.impact?.(point.x, point.y, point.z, 'metal');
  return r;
}
