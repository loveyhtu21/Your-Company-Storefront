---
description: Set up this storefront for a store, from a fresh fork to a branded store running locally, by guiding the person through `pnpm quickstart`.
---

Help the person set up their own store with `pnpm quickstart` (`scripts/quickstart.mjs`). The script does the work; you prepare them for it, help with the parts a script cannot judge, and explain anything that goes wrong.

## The one rule: secrets never pass through you

The storefront API key, the signing secret and `SESSION_SECRET` are typed **into the script** only, where the typing is hidden and they are written to `.env` and nowhere else. Anything said in this chat is kept in a transcript.

- Never ask for the key or the secret, and never offer to type them in for the person.
- Never read, print, `cat`, `grep` or summarise `.env` or `.dev.vars`. To check a value is set, test for presence only, e.g. `grep -q '^SKUTALLY_API_KEY=.' .env && echo set`.
- If they paste a key or secret into the chat anyway, tell them plainly to regenerate it in the backoffice (Settings → Storefront Settings → Storefronts → the storefront → regenerate), because the pasted one must now be treated as leaked. Do not use it.

## Before running it

Check, and fix with the person where you can:

1. **Tools.** `node -v` must be 24 or later and `pnpm -v` must work (`corepack enable` if not). This must be a git clone of this repository, ideally their own fork or template copy made on GitHub.
2. **A clean tree.** `git status --short` shows no modified tracked files. The script refuses to run otherwise, so commit or stash first.
3. **Their storefront key exists.** Walk them through the backoffice: **Settings → Storefront Settings → Storefronts → New storefront**. Type `Web`, a Storefront URL where shoppers will reach the store, IP allowlist `Off` while setting up. The signing secret is shown **once**, at creation, so they should keep it open or save it in a password manager. The key on **Storefront Settings → General** is account-level and the API refuses it.
4. **Their API address.** The REST root, ending in `/storefront`, for example `https://their-host/storefront`. Never a `/graphql_storefront` address: the script refuses it.
5. **Brand assets.** You can help here:
   - **Logo**: SVG or PNG (also JPG, WebP). Convert other formats, trim empty margins, and for a PNG aim for about 512 px wide. A logo that is dark on a transparent background is hard to see in dark mode, which is the default; the script asks for an optional dark-mode logo right after the light one, so help them make a light variant for it (or a padded background). Pressing Enter there reuses the one logo in both modes.
   - **Favicon**: SVG, PNG or ICO, square, readable at 32 px. Often a simplified mark of the logo.
   - **Colors**: the script does not ask for colors, the store starts on the shipped palette. When the person wants their own, help them AFTER the script ran, by editing `colors` in `app/brand.config.ts`: a primary and a secondary hex code per mode. Primary is buttons, links and highlights. Check contrast before suggesting: light mode needs a darker primary (at least 4.5:1 against white), dark mode a brighter one (at least 4.5:1 against near-black). Give the hex codes and say why.
   - **Banner**: one short line of plain text above the header (a phone number, a shipping offer), or none. HTML shows as typed.

## Running it

The script asks questions and hides typing for secrets, so it needs the person's own terminal:

- **Claude Code**: ask them to open a separate terminal in this folder, run `pnpm quickstart` there, and tell you when it finishes or what it printed if it fails. Do not suggest `! pnpm quickstart`: that runs without a keyboard, so the script stops at its first question.
- **Cursor**: ask them to run `pnpm quickstart` in the integrated terminal.

Options: `--base <ref>` to create `production` from another branch or tag (default `main`), `--no-start` to stop before starting the store.

Do not run it yourself with the answers piped in: that would mean you holding the secrets.

## When it fails

Use what the script printed. The common ones:

| The script says | What it means | What to do |
|---|---|---|
| `invalid_signature` | The signing secret is wrong, or belongs to another key | Copy both from the same storefront. If the secret is lost, regenerate the key |
| `unauthorized` | The key is unknown, archived or regenerated, or it is the account-level one | Use the key from Storefronts → the storefront, not from General |
| `ip_not_allowed` | The storefront's IP allowlist is on Enforce and this computer is not listed | Set it to Off or Report only while setting up |
| `Nothing answers at …` | The API address is wrong | Use the REST root ending in `/storefront` |
| `Could not reach …` | Network, VPN, or a typo in the host | Check the address opens in a browser |
| `.env is not in .gitignore` | Secrets could be committed | Add `.env` to `.gitignore`, then run again |
| `You have uncommitted changes` | The script will not mix them into `production` | Commit or stash, then run again |
| `git could not commit` | Usually commit signing (GPG) is misconfigured | Fix signing, then `git commit`. The files are already staged |

Nothing is written until the credentials check passes, so after a credentials error it is safe to run it again.

## After it succeeds

The store runs at http://localhost:5173 under their name. Check with them that the header shows their logo, both light and dark mode look right (the sun/moon toggle), and the products load. Running `pnpm quickstart` again changes branding or credentials; Enter keeps each current value.

Deploying is not part of the quickstart. Point them to the README **Deploying** section: they set `SKUTALLY_REST_API_URL`, `SKUTALLY_API_KEY`, `SKUTALLY_API_SECRET_KEY` and `SESSION_SECRET` on their Cloudflare Worker themselves.
