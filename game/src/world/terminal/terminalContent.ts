// Task studio-station-city-level-20261128-205735-01 (lane FEAT): THE GRAND TERMINAL's WRITTEN CONTENT — pure, seeded, no three.js / DOM.
// Everything is original fiction (the invented Sorakado chain; no real name, line, station, person or brand):
//  - the departure boards' timetable lines for the HARBOUR LINE (HB, teal) and the HILL LINE (HL, vermilion), half working: invented
//    destinations, "SUSPENDED" / "CANCELLED", the clocks' 05:47, one row that always reads "YOUR TRAIN · PLATFORM 1 · STANDING" (the
//    first board), a few seeded STOPPED boards (dark, frozen or garbled);
//  - the Clock Plaza message board: survivors' chalk notes, short and seeded, two of them always the hints toward the water clock's valve
//    and the lost-and-found clerk's log;
//  - the Coin Lockers' door numbers, the unclaimed-luggage cache's locker, the clerk's log and the luggage tag that both name it.

import {hashString, mulberry32} from '../../core/rng';
import {TERMINAL_CLOCK_STOP} from '../../gen/terminal/kinds';

/** The stopped time as the boards print it. */
export const TERMINAL_STOP_TEXT = `${String(TERMINAL_CLOCK_STOP.h).padStart(2, '0')}:${String(TERMINAL_CLOCK_STOP.m).padStart(2, '0')}`;

/** The two fictional lines (codes, colours, invented destinations). */
export const TERMINAL_LINES = {
  HB: {name: 'Harbour Line', color: '#1fa3a0', dest: ['Lantern Pier', 'Saltmarsh Quay', 'Breakwater', 'Gull Point', 'Ferry Basin', 'Tide Gate', 'Net Lofts']},
  HL: {name: 'Hill Line', color: '#e2502b', dest: ['Cedar Rise', 'Tea Terraces', 'Upper Orchard', 'Mist Valley', 'Pine Summit', 'Kiln Hollow', 'Lookout Steps']},
} as const;
export type TerminalLineCode = keyof typeof TERMINAL_LINES;

/** One timetable row (time, line, destination, platform, status; `tone` = the LED colour of the status). */
export interface BoardRow { time: string; line: TerminalLineCode | null; dest: string; plat: string; status: string; tone: 'amber' | 'red' | 'green' }
/** One board face. `mode`: 'live' (lit, rows), 'frozen' (lit, rows stuck, the header clock blinking 05:47), 'garbled', 'dark'. */
export interface BoardFace { mode: 'live' | 'frozen' | 'garbled' | 'dark'; title: string; clock: string; rows: BoardRow[] }

/** The standing row of the player's own train. */
export const YOUR_TRAIN_ROW: BoardRow = {time: '--:--', line: null, dest: 'YOUR TRAIN', plat: '1', status: 'STANDING', tone: 'green'};

const rngOf = (seed: number, tag: string) => mulberry32(hashString(`terminal-feat:${tag}`, seed >>> 0));
const pick = <T>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length) % list.length];
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * Board `board`'s face `face` (0 front, 1 back) of a layout seed. Board 0's front always carries YOUR TRAIN; about one face in four is
 * stopped (frozen / garbled / dark), never board 0's front, always board 1's.
 */
export function departureFace(seed: number, board: number, face: number): BoardFace {
  const r = rngOf(seed, `board:${board}:${face}`);
  const own = board === 0 && face === 0;
  const roll = r();
  // (board 1's front is always one of the stopped ones: every terminal shows at least one)
  const mode: BoardFace['mode'] = own ? 'live' : roll < 0.1 ? 'dark' : roll < 0.18 ? 'garbled' : roll < 0.28 || (board === 1 && face === 0) ? 'frozen' : 'live';
  const line: TerminalLineCode = (board + face) % 2 === 0 ? 'HB' : 'HL';
  const title = own ? 'DEPARTURES · ALL LINES' : `DEPARTURES · ${TERMINAL_LINES[line].name.toUpperCase()}`;
  const rows: BoardRow[] = [];
  if (own) rows.push(YOUR_TRAIN_ROW);
  // departures around the hour the terminal fell silent: the first one AT 05:47, the rest in the following minutes
  let t = TERMINAL_CLOCK_STOP.h * 60 + TERMINAL_CLOCK_STOP.m - Math.floor(r() * 4);
  const plats: Readonly<Record<TerminalLineCode, readonly string[]>> = {HB: ['1', '2'], HL: ['3', '4']};
  while (rows.length < 5) {
    const code: TerminalLineCode = own ? (rows.length % 2 ? 'HB' : 'HL') : line;
    const dest = pick(r, TERMINAL_LINES[code].dest), s = r();
    const status = rows.length === (own ? 1 : 0) ? 'CANCELLED' : s < 0.45 ? 'SUSPENDED' : s < 0.75 ? 'CANCELLED' : s < 0.9 ? 'DELAYED' : 'SEE STAFF';
    rows.push({time: hhmm(t), line: code, dest, plat: pick(r, plats[code]), status, tone: status === 'DELAYED' || status === 'SEE STAFF' ? 'amber' : 'red'});
    t += 3 + Math.floor(r() * 9);
  }
  return {mode, title, clock: TERMINAL_STOP_TEXT, rows};
}

// ---------------------------------------------------------------------------------------------
// The Clock Plaza message board

/** The hints that are always on the board (the water clock's valve, the clerk's log). */
export const MESSAGE_HINTS = [
  'Hill Court clock ran dry. Pump room valve is in the cupboard off the court. Turn it, watch the dial.',
  'Lost & Found clerk wrote every bag down. Read the log before you go prying at lockers.',
] as const;
/** Seeded extras (survivors' notes; fiction). */
export const MESSAGE_NOTES = [
  'Meet at the brass clock. 5:47. Waited two days.',
  'Bell Court lever still works. Pull it and go the other way.',
  'Beds on the roof farm are still growing. Long stair, north side.',
  'Platform 1 train is ours. Do not lock it from inside.',
  'Water at the garden basin is clean. Boil it anyway.',
  'Gate Bridge south end is bad after dark.',
  'If you find the grey holdall, it is not yours. Leave the tag.',
  'Gone to the hills. Hill Line tracks, walk west. - R.',
] as const;
/** The chalk notes of a layout's message board: the two hints and three seeded extras, shuffled. */
export function messageNotes(seed: number): string[] {
  const r = rngOf(seed, 'notes');
  const pool = MESSAGE_NOTES.slice();
  const extras: string[] = [];
  while (extras.length < 3 && pool.length) extras.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
  const all = [...MESSAGE_HINTS, ...extras];
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return all;
}

// ---------------------------------------------------------------------------------------------
// The Coin Lockers, the clerk's log and the luggage tag

/** Door numbers of `n` lockers (in the lockers' stable order): a seeded block of the hundreds, consecutive. */
export function lockerNumbers(seed: number, n: number): number[] {
  const base = 100 * (2 + Math.floor(rngOf(seed, 'locker-base')() * 6)) + 1;
  return Array.from({length: n}, (_, k) => base + k);
}
/** Which of `n` lockers is the unclaimed-luggage cache (index; -1 = none). */
export function cacheLockerIndex(seed: number, n: number): number {
  if (n <= 0) return -1;
  return Math.floor(rngOf(seed, 'cache-locker')() * n) % n;
}
/** The cache locker's three-digit code (printed in the clerk's log). */
export function cacheCode(seed: number): string {
  const r = rngOf(seed, 'cache-code');
  return [0, 1, 2].map(() => 1 + Math.floor(r() * 9)).join('');
}
/** The claim ticket on the tag and in the log. */
export const claimTicket = (seed: number): string => String(1000 + Math.floor(rngOf(seed, 'ticket')() * 8999)).padStart(4, '0');

export interface ReadText { title: string; body: string; sign?: string; paper: 'log' | 'tag' }
/** The lost-and-found clerk's log: names the cache locker, its code and the claim ticket. */
export function clerkLog(seed: number, locker: number): ReadText {
  return {
    paper: 'log', title: 'LOST & FOUND · UNCLAIMED ITEMS',
    body: `Ticket ${claimTicket(seed)} · grey holdall, heavy, name tag torn.\nOwner never came back for it. Moved to coin locker ${locker} so the office could close.\n`
      + `Locker code ${cacheCode(seed)} (staff override). Do not hand over without the ticket.\n\nEvery other bag on the shelves: logged, nothing of value.`,
    sign: 'duty clerk, south office',
  };
}
/** The luggage tag: the same ticket and locker, no code. */
export function luggageTag(seed: number, locker: number): ReadText {
  return {paper: 'tag', title: `SORAKADO LOST & FOUND · No. ${claimTicket(seed)}`, body: `Grey holdall. Stored: coin locker ${locker}.\nCollect at the South Concourse office.`};
}
