// Task studio-station-city-level-20261128-205735-01: THE GRAND TERMINAL's names. The level is a fictional "terminal city" of the
// SORAKADO chain (an invented name: no real station, operator or brand) — the brand stands on the big signage; the station's own name
// is the campaign node's (campaign/stationName.ts adoptStationName replaces `layout.name` and every sign that carries it).

import type {Rng} from '../../core/rng';
import type {ShopUse} from '../stationTypes';

/** The static label of the level for menus without a seed (levels/registry.ts LEVELS.terminal.name). */
export const TERMINAL_GENERIC_NAME = 'Grand Terminal';
/** The terminal chain's brand (canopy banners, wayfinding headers, the Clock Plaza). */
export const TERMINAL_BRAND = 'Sorakado';

/** Seeded display name of a terminal outside a campaign (QA / dev runs): the chain's flagship name. */
export function terminalNameOf(levelSeed: number): string {
  void levelSeed;
  return `${TERMINAL_BRAND} Terminal`;
}

/** The terminal's own tenants by store use (invented names in the spirit of a Japanese station's food streets and arcades). */
export const TERMINAL_SHOP_NAMES: Readonly<Record<ShopUse, readonly string[]>> = {
  noodles: ['Kiri Soba', 'Tsuru Udon', 'Hachi Ramen', 'Asagiri Noodle House', 'Fumi Soba-ya'],
  sushi: ['Umi Sushi', 'Shio Sushi Bar', 'Nami Maki'],
  coffee: ['Kissa Hoshi', 'Platform Kissa', 'Mado Coffee'],
  bakery: ['Komugi Bakery', 'Pan no Ki', 'Yoake Bakery'],
  juice: ['Mikan Juice Stand', 'Aozora Juice'],
  donut: ['Maru Donuts', 'Wa Donuts'],
  deli: ['Okazu Deli', 'Bento Deli Sora'],
  burger: ['Sora Burger', 'Teppan Burger'],
  pizza: ['Napoli Kado', 'Kama Pizza'],
  shawarma: ['Kebab Corner', 'Yatai Grill'],
  hotdog: ['Platform Dogs', 'Eki Dogs'],
  convenience: ['Kado Mart', 'Hikari Mini', 'Sorakado Mini'],
  newsstand: ['Eki News', 'Books & Papers', 'Kiosk Sora'],
  pharmacy: ['Kusuri Pharmacy', 'Sora Drug'],
  florist: ['Hana Florist', 'Kigi & Hana'],
  phone: ['Denwa Repair', 'Phone Fix Sora'],
  keys: ['Kagi Keys & Shoes'],
  tech: ['Denki Corner', 'Pixel Kado'],
};

/** A unique tenant name for a unit of `use` (`used` collects the names already let on this map). */
export function terminalShopName(use: ShopUse, used: Set<string>, rng: Rng): string {
  const pool = TERMINAL_SHOP_NAMES[use];
  const free = pool.filter(n => !used.has(n));
  const name = free.length ? rng.pick(free) : `${rng.pick(pool)} ${used.size % 7 + 2}`;
  used.add(name);
  return name;
}
