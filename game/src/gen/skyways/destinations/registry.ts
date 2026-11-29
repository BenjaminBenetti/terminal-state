// Task studio-skyways-destinations-20261106-170011-01: the MERGED registry of every Skyways DESTINATION prop kind (the three lanes'
// kinds files), spread into the shared tables by one tagged line each (gen/props.ts, damage/materials.ts, damage/physicsAudit.ts,
// world/openablesSpec.ts). Pure data.

import type {PropDef} from '../../props';
import type {DamageClass} from '../../../damage/materials';
import type {DestKindSpec, DestOpen, DestPhys} from './kindTypes';
import {LANDMARKS_KINDS, LANDMARKS_SPECS, type LandmarksKind} from './kindsLandmarks';
import {SHOPS_A_KINDS, SHOPS_A_SPECS, type ShopsAKind} from './kindsShopsA';
import {SHOPS_B_KINDS, SHOPS_B_SPECS, type ShopsBKind} from './kindsShopsB';
// task studio-alpha-skyways-shops-20261107-054512-01: + the ten major stores' own kinds (gen/skyways/stores/kinds/<family>.ts)
import {SKYWAYS_STORE_KINDS, SKYWAYS_STORE_SPECS, type SkywaysStoreKind} from '../stores/kinds/index';
import {GARDEN_KINDS, GARDEN_SPECS, type GardenKind} from './kindsGardens'; // task studio-skyways-rework-20261107-054512-01 (lane ARCH): gallery / court planters
import {SKYWAYS_EVENT_KINDS, SKYWAYS_EVENT_SPECS, type SkywaysEventKind} from '../events/kinds'; // task studio-skywalk-events-20261115-193624-01: the version-7 events' kinds
import {TERMINAL_KINDS, TERMINAL_KIND_SPECS, type TerminalKind} from '../../terminal/kinds'; // task studio-station-city-level-20261128-205735-01: the Grand Terminal's code-drawn hero props

export type SkywaysDestKind = LandmarksKind | ShopsAKind | ShopsBKind | GardenKind | SkywaysStoreKind | SkywaysEventKind | TerminalKind; // (+ GardenKind: lane ARCH; + the version-7 events; + the Grand Terminal's kinds)
export const SKYWAYS_DEST_KINDS: readonly SkywaysDestKind[] = [...LANDMARKS_KINDS, ...SHOPS_A_KINDS, ...SHOPS_B_KINDS, ...GARDEN_KINDS, ...SKYWAYS_STORE_KINDS, ...SKYWAYS_EVENT_KINDS, ...TERMINAL_KINDS]; // (+ lane ARCH; + the events; + the Grand Terminal)
const KIND_SET: ReadonlySet<string> = new Set(SKYWAYS_DEST_KINDS);
export const isSkywaysDestKind = (k: string): k is SkywaysDestKind => KIND_SET.has(k);
export const SKYWAYS_DEST_SPECS: Readonly<Record<SkywaysDestKind, DestKindSpec>> = {...LANDMARKS_SPECS, ...SHOPS_A_SPECS, ...SHOPS_B_SPECS, ...GARDEN_SPECS, ...SKYWAYS_STORE_SPECS, ...SKYWAYS_EVENT_SPECS, ...TERMINAL_KIND_SPECS}; // (+ lane ARCH; + the events; + the Grand Terminal)
const SPEC = SKYWAYS_DEST_SPECS as Readonly<Record<string, DestKindSpec>>;

const map = <T>(f: (s: DestKindSpec) => T): Record<SkywaysDestKind, T> => Object.fromEntries(SKYWAYS_DEST_KINDS.map(k => [k, f(SPEC[k])])) as Record<SkywaysDestKind, T>;
export const SKYWAYS_DEST_PROP_DEFS: Readonly<Record<SkywaysDestKind, PropDef>> = map(s => s.def);
export const SKYWAYS_DEST_PHYS: Readonly<Record<SkywaysDestKind, DestPhys>> = map(s => s.phys);
export const SKYWAYS_DEST_DAMAGE_CLASS: Readonly<Record<SkywaysDestKind, DamageClass>> = map(s => s.damage);
export const SKYWAYS_DEST_OPEN_AUDIT: readonly ({kind: SkywaysDestKind} & DestOpen)[] = SKYWAYS_DEST_KINDS.map(k => ({kind: k, ...SPEC[k].open}));
