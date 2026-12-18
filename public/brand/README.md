# Branding your storefront

This storefront is a white-label template: your store's name, logo, favicon,
colors and banner are yours to set. Three steps.

1. Copy the template. Fork or clone this repository for your store.
2. Edit one config file. Open `app/brand.config.ts` and set your store name,
   your logo path, your favicon path, your brand colors and the banner text.
3. Add your assets. Replace the placeholder files in this folder with your own:
   - `logo.svg` is the logo shown in the header. SVG or PNG both work.
   - `logo-dark.svg` is the dark-mode logo, for a logo that is hard to read on
     a dark header. Optional: set `logoDark` to `null` in `app/brand.config.ts`
     to use the one logo in both modes, and delete this file.
   - `favicon.svg` is the browser tab icon. SVG, PNG, or ICO all work.

That is the whole onboarding. The shipped defaults are deliberate placeholders,
the store renders as "Your Company Name" with a neutral logo and favicon, so a
fresh copy works end to end and visibly asks to be rebranded.

One store per copy of this code. The branding is committed, so running a second
store means a second repository or branch with its own `app/brand.config.ts`.

If you use different filenames or formats, update the paths in
`app/brand.config.ts` to match. Files in this folder are served from the site
root, so `public/brand/logo.svg` is available at `/brand/logo.svg`.

Beyond those config values, the look is part of the code:

- The header swaps between `logo` and `logoDark` with the theme; everywhere
  else, and when `logoDark` is `null`, the one logo is used. The one favicon
  serves both modes; a fork that wants per-mode favicons edits
  `createBrandConfig` in `app/lib/brand/config.ts`.
- Brand colors are `colors` in `app/brand.config.ts`: one primary and one
  secondary color for light mode, and one pair for dark mode.
- The announcement bar above the header is `topBanner` in
  `app/brand.config.ts`. It is plain text; set it to `null` to hide the bar.
- Fonts, corner radius and the default theme mode are part of the shared
  design system, in `THEME_DEFAULTS` in `app/lib/brand/config.ts`.
