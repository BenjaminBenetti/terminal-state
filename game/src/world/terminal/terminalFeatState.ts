// Task studio-station-city-level-20261128-205735-01 (lane FEAT): THE GRAND TERMINAL's DISCOVERIES, persisted per station — the lane store
// TERMINAL_FEAT_LANE in the station's section memory (run/runState.ts laneStore: saved, Continued, Retried, imported and exported with
// the rest of the section memory). Pure (no three.js). Validation: an unknown, absent or malformed record — or any field of it — means
// the generated default: the water clock dry, the crest door SHUT, the clerk's log and the tag unread, nothing harvested.

/** Lane store key (per station section memory). */
export const TERMINAL_FEAT_LANE = 'terminal.feat';
/** Record version. */
export const TERMINAL_FEAT_V = 1;

export interface TerminalFeatState {
  v: typeof TERMINAL_FEAT_V;
  /** The pump cupboard's valve was turned: the water clock runs (its crest shows, the crest door is unlocked from the court). */
  valve: boolean;
  /** The crest door stands open (opened by the water clock's message, or unbolted from the stair side). */
  door: boolean;
  /** The lost-and-found clerk's log was read (the cache locker's code is known: it opens). */
  log: boolean;
  /** The luggage tag was read (story only). */
  tag: boolean;
}

export const defaultTerminalFeat = (): TerminalFeatState => ({v: TERMINAL_FEAT_V, valve: false, door: false, log: false, tag: false});

/** A stored record read back (anything invalid → the default for that field; an unknown version → the whole default). */
export function loadTerminalFeat(raw: unknown): TerminalFeatState {
  const d = defaultTerminalFeat();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  if (r.v !== TERMINAL_FEAT_V) return d;
  const b = (k: keyof TerminalFeatState) => (r[k] === true);
  const valve = b('valve');
  // (the door may be open without the valve: unbolted from the stair side; the valve always opens it)
  return {v: TERMINAL_FEAT_V, valve, door: b('door') || valve, log: b('log'), tag: b('tag')};
}

/** The crest door's rule: open when the record says so (the valve's message, or unbolted from inside). */
export const crestDoorOpen = (s: TerminalFeatState): boolean => s.door || s.valve;
/** The cache locker's rule: it opens only once the clerk's log was read. */
export const cacheUnlocked = (s: TerminalFeatState): boolean => s.log;
