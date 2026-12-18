/**
 * The hover treatment shared by every interactive chrome element in the header:
 * nav links, nav buttons, the account menu trigger and the theme toggle.
 *
 * Deliberately NOT shadcn's ghost Button hover, which is asymmetric: it fills
 * with `bg-accent` at full opacity in light mode but only `accent/50` in dark.
 * Brand theming maps --accent to the tenant's primary (lib/brand/css-variables),
 * so at full opacity the account trigger became a solid brand-coloured block in
 * light mode while dark mode got a subtle wash — the same element reading as two
 * different components depending on theme.
 *
 * accent/50 in both modes gives the same subtle brand tint either way, and
 * plain `foreground` text stays legible over it in both (accent-foreground is
 * wrong here: it is sized for a full-opacity fill and disappears on a 50% wash
 * over a light background). Menu items are a separate case — they keep the
 * full bg-accent + accent-foreground pairing, which is correct for a
 * highlighted row.
 *
 * Keep it as one string rather than per-call-site classes: the whole point is
 * that these elements cannot drift apart again.
 */
export const HEADER_HOVER = "hover:bg-accent/50 hover:text-foreground";
