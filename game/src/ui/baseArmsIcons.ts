// Task studio-surface-military-base-20261128-204709-01 (lane ARMS): inline SVG HUD glyphs of the Military Base's base-only items
// (items/baseArmsItems.ts), the same 64x32 silhouette style as ui/icons.ts / ui/weaponVarietyIcons.ts (guns side-on, stock / grip at the left,
// muzzle to the right; an ammo glyph = cartridges + its caliber label like the three caliber icons) — the HUD fallback while the rendered 3D
// icon (ui/itemIcons.ts, from the delivered model) is unavailable. UI iconography: silhouettes only, no surface art.
import type {BaseArmsIconKey} from '../items/baseArmsItems';

const S = (body: string) => `<svg viewBox="0 0 64 32" fill="currentColor" aria-hidden="true">${body}</svg>`;
const DARK = '#15171a';

export const BASE_ARMS_ICONS: Record<BaseArmsIconKey, string> = {
  // belt-fed LMG: a skeleton butt stock, the receiver under its feed cover and carry handle, the box magazine hanging ahead of the pistol
  // grip, a perforated heat shield over the heavy barrel, a bipod folded under it, a flash hider at the muzzle
  barrage: S(`<path d="M2 11h11l2 1v6l-2 1H7l-5 4z"/><rect x="5" y="14" width="6" height="2" fill="${DARK}" opacity="0.45"/><rect x="15" y="10" width="21" height="8" rx="1"/><rect x="18" y="7.5" width="14" height="2.5" rx="0.6"/><path d="M22 7.5c0-3 7-3 7 0" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M19 18h5l-2 8h-5z"/><rect x="26" y="18" width="10" height="9" rx="1"/><rect x="26" y="21" width="10" height="2" fill="${DARK}" opacity="0.45"/><rect x="36" y="11" width="13" height="5" rx="0.6"/><circle cx="39" cy="13.5" r="0.8" fill="${DARK}" opacity="0.5"/><circle cx="42.5" cy="13.5" r="0.8" fill="${DARK}" opacity="0.5"/><circle cx="46" cy="13.5" r="0.8" fill="${DARK}" opacity="0.5"/><rect x="49" y="12.3" width="10" height="2.6"/><rect x="59" y="11.6" width="3.4" height="4"/><rect x="56" y="9.6" width="1.6" height="2.7"/><rect x="41" y="16.4" width="15" height="1.5" rx="0.6" opacity="0.8"/>`),
  // sawed-off semi-auto combat shotgun: a pistol grip and no stock, a deep receiver with a ghost-ring sight, a short box magazine ahead
  // of the trigger guard, the short barrel over a cut-down handguard, a toothed breaching muzzle
  breacher: S(`<path d="M5 15h9l-3 11H3z"/><rect x="10" y="10" width="23" height="8" rx="1"/><rect x="25" y="7.5" width="5" height="2.5" rx="0.6"/><rect x="26.6" y="8.3" width="1.8" height="1.2" fill="${DARK}" opacity="0.55"/><path d="M15 18h7v1.5c0 3-2 4.5-4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M24 18h7.5l-0.8 5.5h-6.2z"/><rect x="33" y="10.5" width="22" height="3.4"/><rect x="33" y="14.4" width="11" height="3" rx="1" opacity="0.8"/><path d="M55 10l4.5 0.8v1l-1.5 0.6 1.5 0.6v1l-4.5 0.4z"/><rect x="52.5" y="8.8" width="1.4" height="1.7"/><rect x="14" y="12" width="8" height="2" fill="${DARK}" opacity="0.4"/>`),
  // .50 hand cannon: a long, tall slide with a full-length top rib and a triangular-section barrel, an ejection port, grip at the back
  magistrate: S(`<rect x="11" y="8" width="43" height="8.5" rx="0.8"/><rect x="54" y="9" width="4.5" height="6.5"/><rect x="12" y="6.4" width="3.2" height="1.6"/><rect x="50.5" y="6.4" width="2" height="1.6"/><rect x="11" y="7.5" width="43" height="1"/><rect x="30" y="9.5" width="9" height="3" fill="${DARK}" opacity="0.55"/><path d="M14 10v5M16 10v5M18 10v5" stroke="${DARK}" stroke-width="0.9" opacity="0.5"/><path d="M14 16.5h27v3H31l-2 2h-3l-2.6 9h-9.4l3.2-12h-3.2z"/><path d="M24 19.5h4.5l-1 4h-4.5z" fill="${DARK}" opacity="0.5"/>`),
  // .50 AE box: three fat cartridges and the caliber label (the caliber icons' style)
  ammo50ae: S(`<g><rect x="2" y="12" width="8" height="14" rx="1"/><path d="M2 12l4-6.5 4 6.5z"/><rect x="12" y="12" width="8" height="14" rx="1"/><path d="M12 12l4-6.5 4 6.5z"/><rect x="22" y="12" width="8" height="14" rx="1"/><path d="M22 12l4-6.5 4 6.5z"/><rect x="2" y="23" width="28" height="1.4" fill="${DARK}" opacity="0.4"/></g><text x="62" y="21" font-size="10" font-weight="700" font-family="Arial, sans-serif" text-anchor="end">.50AE</text>`),
};
