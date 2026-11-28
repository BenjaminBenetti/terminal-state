// Task studio-weapon-soundlab-audio-20261110-063407-01: a gun's OWN Sound Lab voice (user: "the guns all use the same default gun
// noises ... please use that!"). The held weapon's id finds its cues by naming convention — `gun` + PascalCase(weapon id) + part, e.g.
// coach_gun -> gunCoachGunShot / gunCoachGunBreakOpen — so there is no second list of guns: a weapon routes to its own cues exactly when the
// bank has clips for them (manifest.gunVariety.generated.ts, built by tools/audio-pipeline/gun-variety-build.mjs), and otherwise keeps its
// sound set's shared cues (audio/sfx.ts WEAPON_SHOT_CUES, the rifle / pistol magazine cues). The baseline pistol / rifle / shotgun have no
// such cues (gunPistolShot is not pistolShot), so they keep theirs unchanged.

import {CLIP_MANIFEST, CUES, type CueId} from './bank';
import {GUN_VARIETY_CUE_GAIN} from './manifest.gunVariety.generated';

/** The parts a gun's own voice may have: its shot, a magazine's out / in, a break action's open / close. */
export type GunVoicePart = 'Shot' | 'MagOut' | 'MagIn' | 'BreakOpen' | 'BreakClose';

/** Mix gains of the gun-voice cues (merged into sfx.ts CUE_GAIN; measured against the baseline families by the build). */
export const GUN_VOICE_GAINS = GUN_VARIETY_CUE_GAIN;

const KNOWN: ReadonlySet<string> = new Set(CUES);

/** The convention's cue id for a weapon id + part (whether or not the bank has it). */
export function gunCueId(weaponId: string, part: GunVoicePart): string {
  return `gun${weaponId.split(/[^A-Za-z0-9]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join('')}${part}`;
}

/**
 * Task studio-turnstile-user-model-20261112-004550-01: parts a gun SHARES from another gun's existing voice (no new audio, no generation).
 * The Turnstile's top break opens and snaps shut with the Coach Gun's break cues (the same break-action reload); its shot is the shotgun
 * set's shared shot (no own Shot: shotCycle 'none', so no pump rack) and its shells the shared insert. A gun's OWN cue for a part wins.
 */
export const GUN_VOICE_SHARES: Readonly<Record<string, Partial<Record<GunVoicePart, string>>>> = {
  turnstile: {BreakOpen: 'coach_gun', BreakClose: 'coach_gun'},
  // Task studio-surface-military-base-20261128-204709-01 (lane ARMS): the Military Base's three guns — existing approved Sound Lab cues only (no
  // generation), each made distinct by the runtime processing below (GUN_VOICE_PROCESS):
  //  - Barrage (LMG): the Stub's two-take 5.56 shot (full auto without a one-take repeat) and the Thresher's heavy box-magazine out / in;
  //  - Breacher (sawed-off semi-auto 12 gauge): the Coach Gun's short-barrel shot (no pump rack: shotCycle 'none'); shells: the shared insert;
  //  - Magistrate (.50 hand cannon): the Longslide's pistol crack and its pistol magazine out / in.
  barrage: {Shot: 'stub', MagOut: 'thresher', MagIn: 'thresher'},
  breacher: {Shot: 'coach_gun'},
  magistrate: {Shot: 'longslide', MagOut: 'longslide', MagIn: 'longslide'},
};

/** Playback processing of one cue (audio/sfx.ts playClip: playback rate = pitch + speed, gain x its CUE_GAIN); absent = 1. */
export interface CueProcess { rate?: number; gain?: number }
/**
 * Task studio-surface-military-base-20261128-204709-01 (lane ARMS): per-gun runtime PROCESSING of the cues a gun plays (its own or shared
 * parts, 'MagDrop' = the spent magazine hitting the floor on an empty reload) — processing of existing approved clips only, never a new
 * sound. `boltRelease` = the cue after an EMPTY reload (the shared charging-handle / slide release, 'rifleCharge') — also what a semi-auto
 * SHELL loader plays instead of the pump's rack. A gun without an entry (every gun before these) plays exactly as before.
 */
export interface GunVoiceProcess extends Partial<Record<GunVoicePart | 'MagDrop', CueProcess>> { boltRelease?: CueProcess }
export const GUN_VOICE_PROCESS: Readonly<Record<string, GunVoiceProcess>> = {
  // a belt-fed 5.56: the carbine's shot lower and heavier; a slower, deeper box change; the heavy box thuds down
  barrage: {Shot: {rate: 0.86, gain: 1.15}, MagOut: {rate: 0.85}, MagIn: {rate: 0.82, gain: 1.05}, MagDrop: {rate: 0.78}, boltRelease: {rate: 0.9, gain: 1.05}},
  // a sawed-off: the coach gun's blast a touch sharper and brighter (short barrel); after a reload from empty the bolt slams home (no pump)
  breacher: {Shot: {rate: 1.08, gain: 1.05}, boltRelease: {rate: 1.12, gain: 0.85}},
  // a .50 hand cannon: the target pistol's crack pitched well down and much louder; a heavier magazine and slide
  magistrate: {Shot: {rate: 0.8, gain: 1.35}, MagOut: {rate: 0.88}, MagIn: {rate: 0.85}, MagDrop: {rate: 1.05, gain: 0.7}, boltRelease: {rate: 1.12, gain: 0.85}},
};

/** The runtime processing of `weaponId`'s cues (null: none — the gun plays as before). */
export function gunVoiceProcess(weaponId: string | null | undefined): GunVoiceProcess | null {
  return weaponId && Object.prototype.hasOwnProperty.call(GUN_VOICE_PROCESS, weaponId) ? GUN_VOICE_PROCESS[weaponId] : null;
}

/** The cue of `weaponId`'s own clips for `part` (null: the bank has none). */
function ownCue(weaponId: string, part: GunVoicePart): CueId | null {
  const id = gunCueId(weaponId, part);
  return KNOWN.has(id) && (CLIP_MANIFEST[id]?.length ?? 0) > 0 ? (id as CueId) : null;
}

/**
 * The weapon's own cue for `part` — or the one it shares from another gun (GUN_VOICE_SHARES) — or null (no id, or neither has clips for
 * it: the caller keeps the shared cue).
 */
export function gunCue(weaponId: string | null | undefined, part: GunVoicePart): CueId | null {
  if (!weaponId) return null;
  const from = GUN_VOICE_SHARES[weaponId]?.[part];
  return ownCue(weaponId, part) ?? (from ? ownCue(from, part) : null);
}
