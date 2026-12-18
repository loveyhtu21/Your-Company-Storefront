#!/usr/bin/env node
// ============================================
// pnpm quickstart
// ============================================
//
// Takes a fresh fork of this repository to a branded store running locally:
//
//   1. checks the tools (Node 24, pnpm, a git clone of this repository)
//   2. creates the `production` branch your store lives on
//   3. asks for your brand: name, the Cloudflare Worker to deploy to, logo,
//      favicon, banner. Colors keep the shipped palette; app/brand.config.ts
//      changes them any time
//   4. asks for your API credentials, with hidden typing
//   5. checks the credentials with one signed call to the API, before
//      anything is written, so a wrong key is fixed on the spot
//   6. writes app/brand.config.ts, public/brand/, wrangler.jsonc and .env
//      (mode 600)
//   7. commits the branding (never .env) after showing what changes
//   8. installs and starts the store
//
// Secrets are typed into this script and written to .env only. They are
// never printed, never committed, and never need to be pasted anywhere else,
// including an AI chat. That is why this is a script and not a prompt.
//
// Options:
//   --base <ref>   branch or tag to create `production` from
//                  (default: main, from upstream, then origin)
//   --no-start     stop after the commit, without installing or starting
//   --help         show this help
//
// Uses Node built-ins only, so it runs before `pnpm install`.

import { execFileSync, spawnSync } from "node:child_process";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const BRAND_CONFIG = join(ROOT, "app/brand.config.ts");
const BRAND_DIR = join(ROOT, "public/brand");
const WRANGLER_CONFIG = join(ROOT, "wrangler.jsonc");
const ENV_FILE = join(ROOT, ".env");
const ENV_EXAMPLE = join(ROOT, ".env.example");

const DEFAULT_BASE = "main";
const TEMPLATE_URL = "https://github.com/Skutally/skutally-storefront-template";
// The Worker name the template ships with. A store must not deploy under it:
// wrangler publishes by name, so it would replace whatever already answers to
// it, including another store.
const TEMPLATE_WORKER_NAME = "skutally-storefront";
const DEFAULT_API_URL = "https://api.skutally.com/storefront";
const DEFAULT_API_VERSION = "v1";

const LOGO_TYPES = [".svg", ".png", ".jpg", ".jpeg", ".webp"];
const FAVICON_TYPES = [".svg", ".png", ".ico"];

// ============================================
// Output
// ============================================

const color = (code) => (text) => (process.stdout.isTTY ? `\x1b[${code}m${text}\x1b[0m` : text);
const bold = color("1");
const dim = color("2");
const green = color("32");
const red = color("31");
const yellow = color("33");

const say = (line = "") => process.stdout.write(line + "\n");
const ok = (line) => say(`${green("✓")} ${line}`);
const warn = (line) => say(`${yellow("!")} ${line}`);
const step = (n, title) => say(`\n${bold(`${n}. ${title}`)}`);

class QuickstartError extends Error {}
const fail = (message) => {
  throw new QuickstartError(message);
};

// ============================================
// Input
// ============================================
// One readline over stdin for the whole run. Lines are queued, so answers
// piped in all at once are not lost between questions. Hidden questions
// mute the echo, so a secret never appears on screen.

const input = createInterface({ input: process.stdin, terminal: process.stdin.isTTY });
input.setPrompt("");
let muted = false;
input._writeToOutput = (text) => {
  if (!muted) process.stdout.write(text);
  else if (/[\r\n]/.test(text)) process.stdout.write("\n");
};

const queued = [];
const waiting = [];
let inputClosed = false;
input.on("line", (line) => (waiting.length ? waiting.shift()(line) : queued.push(line)));
input.on("close", () => {
  inputClosed = true;
  while (waiting.length) waiting.shift()(null);
});
input.on("SIGINT", () => {
  say("\nStopped. Nothing after the last ✓ was done.");
  process.exit(130);
});

async function readAnswer() {
  if (queued.length) return queued.shift();
  if (inputClosed) return null;
  return new Promise((resolve) => waiting.push(resolve));
}

/** Ask a question. `fallback` is used when the answer is empty. */
async function ask(question, { fallback = "", hidden = false } = {}) {
  const hint = fallback && !hidden ? dim(` [${fallback}]`) : "";
  process.stdout.write(`  ${question}${hint}: `);
  muted = hidden && process.stdin.isTTY;
  const answer = await readAnswer();
  muted = false;
  // A terminal echoes the Enter key; piped input does not, so end the line here.
  if (!process.stdin.isTTY) process.stdout.write("\n");
  if (answer === null) fail("Input ended before every question was answered.");
  return answer.trim() || fallback;
}

/** Ask until `check` returns null (valid) instead of an error message. */
async function askValid(question, check, options) {
  for (;;) {
    const answer = await ask(question, options);
    const problem = check(answer);
    if (!problem) return answer;
    say(`    ${red(problem)}`);
  }
}

async function confirm(question, fallback = "y") {
  const answer = await askValid(
    `${question} (y/n)`,
    (a) => (/^(y|yes|n|no)$/i.test(a) ? null : "Answer y or n."),
    { fallback },
  );
  return /^y/i.test(answer);
}

// ============================================
// Shell helpers
// ============================================

function git(...args) {
  // trimEnd, not trim: `git status --porcelain` lines can start with a space.
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trimEnd();
}

function gitOk(...args) {
  return spawnSync("git", args, { cwd: ROOT, stdio: "ignore" }).status === 0;
}

function commandVersion(command) {
  const result = spawnSync(command, ["--version"], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : null;
}

// ============================================
// 1. Preflight
// ============================================

function preflight() {
  step(1, "Check your computer");

  const major = Number(process.versions.node.split(".")[0]);
  if (major < 24) fail(`Node 24 or later is required, this is Node ${process.versions.node}. Install Node 24+ and run again.`);
  ok(`Node ${process.versions.node}`);

  const pnpm = commandVersion("pnpm");
  if (!pnpm) fail("pnpm is not installed. Run `corepack enable`, or see https://pnpm.io/installation, then run again.");
  ok(`pnpm ${pnpm}`);

  if (!gitOk("rev-parse", "--is-inside-work-tree")) {
    fail("This folder is not a git clone. Fork or clone this repository first, then run `pnpm quickstart` inside it.");
  }
  if (!existsSync(BRAND_CONFIG)) fail("app/brand.config.ts is missing. Run this from a clone of this repository.");
  ok("git clone of the storefront template");
}

// ============================================
// 2. The production branch
// ============================================

function hasUncommittedChanges() {
  return git("status", "--porcelain", "--untracked-files=no") !== "";
}

function resolveBase(base) {
  for (const ref of [`upstream/${base}`, `origin/${base}`, base]) {
    if (gitOk("rev-parse", "--verify", "--quiet", `${ref}^{commit}`)) return ref;
  }
  return null;
}

async function productionBranch(base) {
  step(2, "Your store's branch");
  const current = git("branch", "--show-current");

  if (current === "production") {
    ok("Already on `production`");
    linkToTemplate();
    return;
  }
  if (hasUncommittedChanges()) {
    fail("You have uncommitted changes. Commit or stash them, then run again, so they are not mixed into your store's branch.");
  }
  if (gitOk("rev-parse", "--verify", "--quiet", "refs/heads/production")) {
    git("switch", "production");
    ok("Switched to your existing `production` branch");
    linkToTemplate();
    return;
  }

  const ref = resolveBase(base);
  if (!ref) {
    warn(`No \`${base}\` branch found locally or on a remote. Creating \`production\` from \`${current}\` instead.`);
    git("switch", "-c", "production");
  } else {
    git("switch", "-c", "production", ref);
  }
  ok(`Created \`production\` from \`${ref ?? current}\`. Your store's changes live here; \`${current}\` stays clean for updates.`);
  linkToTemplate();
}

/**
 * Connect this repository to the template, so `pnpm sync` can pull released
 * updates later. A copy made with "Use this template" shares no git history
 * with the template, so git has no ancestor to merge updates against. The
 * copy's first commit snapshots the exact tree of some template commit;
 * recording that commit as a second parent of a new merge commit (whose tree
 * is HEAD's, unchanged) creates the shared ancestor without touching a file.
 * A fork already shares history, so for a fork this only adds the remote.
 *
 * Best effort: being offline must not block the setup. `pnpm sync` repeats
 * the attempt, with the same logic, and explains more when it fails there.
 */
function linkToTemplate() {
  if (!git("remote").split("\n").includes("upstream")) git("remote", "add", "upstream", TEMPLATE_URL);
  const fetched = spawnSync("git", ["fetch", "upstream", "--tags", "--quiet"], { cwd: ROOT, stdio: "ignore" });
  if (fetched.status !== 0) {
    warn("Could not reach the template repository to set up updates. `pnpm sync` will retry later.");
    return;
  }
  if (gitOk("merge-base", "HEAD", "upstream/main")) {
    ok("Connected to the template, so `pnpm sync` can pull released updates");
    return;
  }
  const root = git("rev-list", "--max-parents=0", "HEAD").split("\n").pop();
  const rootTree = git("rev-parse", `${root}^{tree}`);
  const match = git("rev-list", "upstream/main")
    .split("\n")
    .find((commit) => commit && git("rev-parse", `${commit}^{tree}`) === rootTree);
  if (!match) {
    warn("Could not connect to the template for updates automatically. Run `pnpm sync` later for instructions.");
    return;
  }
  const merge = git(
    "commit-tree",
    "HEAD^{tree}",
    "-p", "HEAD",
    "-p", match,
    "-m", "Connect to skutally-storefront-template for updates",
  );
  git("reset", "--soft", merge);
  ok("Connected to the template, so `pnpm sync` can pull released updates");
}

// ============================================
// 3. Brand
// ============================================

async function currentBrand() {
  // Node 24 runs TypeScript files whose only TS is type annotations, which is
  // all brand.config.ts holds.
  const mod = await import(`${new URL(`file://${BRAND_CONFIG}`).href}?t=${Date.now()}`);
  return mod.brand;
}

function checkFile(types) {
  return (answer) => {
    if (!answer) return null;
    const path = resolve(process.cwd(), answer.replace(/^~(?=\/)/, process.env.HOME ?? "~"));
    if (!existsSync(path)) return `No file at ${path}.`;
    if (!types.includes(extname(path).toLowerCase())) return `Use one of: ${types.join(", ")}.`;
    return null;
  };
}

async function askBrand(current) {
  step(3, "Your brand");
  say(dim("  Press Enter to keep the value in [brackets]."));

  const name = await askValid(
    "Store name",
    (a) => (a && a !== "Your Company Name" ? null : "Enter your store's name."),
    { fallback: current.name === "Your Company Name" ? "" : current.name },
  );

  // Wrangler deploys by the name in wrangler.jsonc, not by repository, so a
  // store that keeps the shipped name publishes over whatever Worker already
  // answers to it. Asked here, next to the store name it is derived from, so a
  // fork cannot reach its first deploy still carrying the template's name.
  const workerName = await askValid(
    "Cloudflare Worker name",
    checkWorkerName,
    { fallback: suggestedWorkerName(name, currentWorkerName()) },
  );

  const logo = await askValid(`Logo file (${LOGO_TYPES.join(", ")}), Enter to keep ${current.logo}`, checkFile(LOGO_TYPES));

  // A new light logo makes the shipped dark placeholder stale, so an empty
  // answer then means "use the light logo in both modes", not "keep".
  const logoChanged = logo !== "";
  say(dim("  A separate dark-mode logo is only needed when the light one is hard to read on a dark header."));
  const darkQuestion = logoChanged
    ? `Dark-mode logo file (${LOGO_TYPES.join(", ")}), Enter to use the light logo in both modes`
    : `Dark-mode logo file (${LOGO_TYPES.join(", ")}), Enter to keep ${current.logoDark ?? "none"}, none to use the light logo`;
  const darkAnswer = await askValid(darkQuestion, (a) => (/^none$/i.test(a) ? null : checkFile(LOGO_TYPES)(a)));
  // Resolves to: a file to copy, "" (keep the current value), or null (no dark logo).
  const logoDark = /^none$/i.test(darkAnswer) || (logoChanged && !darkAnswer) ? null : darkAnswer;

  const favicon = await askValid(
    `Favicon file (${FAVICON_TYPES.join(", ")}), Enter to keep ${current.favicon}`,
    checkFile(FAVICON_TYPES),
  );

  // Colors are not asked: the store starts on the shipped palette, which is
  // picked to read well in both modes, and the README's "Customizing your
  // brand" section shows how to change them in app/brand.config.ts. Whatever
  // the file holds is kept, so a store that set its own colors keeps them.
  const colors = current.colors;
  say(dim("  Colors stay as they are. Change them any time in app/brand.config.ts, see the README."));

  const bannerAnswer = await ask("Banner text above the header (type none to hide it)", {
    fallback: current.topBanner ?? "none",
  });
  const topBanner = /^none$/i.test(bannerAnswer) ? null : bannerAnswer;

  return { name, workerName, logo, logoDark, favicon, colors, topBanner };
}

/** The Worker name wrangler.jsonc carries today, or null if it cannot be read. */
function currentWorkerName() {
  if (!existsSync(WRANGLER_CONFIG)) return null;
  return readFileSync(WRANGLER_CONFIG, "utf8").match(/"name"\s*:\s*"([^"]*)"/)?.[1] ?? null;
}

/** Cloudflare accepts lowercase letters, digits and dashes, starting and ending on one. */
function checkWorkerName(answer) {
  if (!answer) return "Enter a name for the Worker this store deploys to.";
  if (answer.length > 63) return "Use 63 characters or fewer.";
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(answer)) {
    return "Use lowercase letters, digits and dashes, starting and ending with a letter or digit.";
  }
  if (answer === TEMPLATE_WORKER_NAME) {
    return `That is the template's own Worker name. Pick another, or your first deploy replaces whatever already answers to "${TEMPLATE_WORKER_NAME}".`;
  }
  return null;
}

/** A name from the folder the store was cloned into, falling back to its brand. */
function suggestedWorkerName(storeName, existing) {
  if (existing && existing !== TEMPLATE_WORKER_NAME) return existing;
  const slug = (value) =>
    (value || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 63)
      .replace(/-+$/, "");
  return slug(basename(ROOT)) || slug(`${storeName}-storefront`) || "";
}

/** Point wrangler.jsonc at this store's own Worker. */
function writeWorkerName(workerName) {
  if (!existsSync(WRANGLER_CONFIG)) return false;
  const source = readFileSync(WRANGLER_CONFIG, "utf8");
  const pattern = /("name"\s*:\s*")[^"]*(")/;
  if (!pattern.test(source)) {
    warn('Could not find "name" in wrangler.jsonc, so the Worker name was left alone. Set it by hand before deploying.');
    return false;
  }
  const updated = source.replace(pattern, `$1${workerName}$2`);
  if (updated === source) return false;
  writeFileSync(WRANGLER_CONFIG, updated);
  return true;
}

// ============================================
// 4. Credentials
// ============================================

function readEnv(path) {
  const values = {};
  if (!existsSync(path)) return values;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return values;
}

const isPlaceholder = (value) => !value || /^your_/.test(value);

function checkApiUrl(answer) {
  let url;
  try {
    url = new URL(answer);
  } catch {
    return "Enter a full address, like https://your-store-host/storefront.";
  }
  if (!/^https?:$/.test(url.protocol)) return "The address must start with https://.";
  if (/graphql/i.test(url.pathname)) {
    return "That is the old GraphQL address. Use the REST root, which ends in /storefront.";
  }
  if (url.protocol === "http:" && !/^(localhost|127\.0\.0\.1)$/.test(url.hostname)) {
    return "Use https:// for anything other than localhost.";
  }
  return null;
}

async function askCredentials(existing) {
  step(4, "Your API credentials");
  say(dim("  From the backoffice: Settings → Storefront Settings → Storefronts → New storefront."));
  say(dim("  Use that storefront's key and signing secret, not the pair on Storefront Settings → General,"));
  say(dim("  which the API refuses. Typing is hidden for the key and the secret."));

  const url = await askValid("API address", checkApiUrl, {
    fallback: isPlaceholder(existing.SKUTALLY_REST_API_URL) ? DEFAULT_API_URL : existing.SKUTALLY_REST_API_URL,
  });
  const apiKey = await askSecret("Storefront API key", existing.SKUTALLY_API_KEY);
  const apiSecret = await askSecret("Storefront signing secret", existing.SKUTALLY_API_SECRET_KEY);
  return { url, apiKey, apiSecret };
}

async function askSecret(label, existing) {
  const keep = !isPlaceholder(existing);
  const question = keep ? `${label} (Enter to keep the one in .env)` : label;
  return askValid(question, (a) => (a ? null : `Enter the ${label.toLowerCase()}.`), {
    hidden: true,
    fallback: keep ? existing : "",
  });
}

// ============================================
// 6. Write the files
// ============================================

function copyAsset(source, kind, currentPath) {
  if (!source) return currentPath;
  const from = resolve(process.cwd(), source.replace(/^~(?=\/)/, process.env.HOME ?? "~"));
  const fileName = `${kind}${extname(from).toLowerCase()}`;
  const to = join(BRAND_DIR, fileName);
  if (resolve(from) !== resolve(to)) copyFileSync(from, to);

  // Drop the previous file of this kind when the extension changed, so the
  // old placeholder does not linger next to the new one.
  if (currentPath?.startsWith("/brand/")) {
    const previous = join(ROOT, "public", currentPath);
    if (basename(previous) !== fileName && existsSync(previous)) rmSync(previous);
  }
  return `/brand/${fileName}`;
}

/** Remove the on-disk dark logo when the brand no longer references one. */
function dropDarkLogo(currentPath) {
  if (currentPath?.startsWith("/brand/")) {
    const previous = join(ROOT, "public", currentPath);
    if (existsSync(previous)) rmSync(previous);
  }
}

function brandBlock(brand) {
  const s = (value) => JSON.stringify(value);
  const pair = (p) => `{ primary: ${s(p.primary)}, secondary: ${s(p.secondary)} }`;
  return [
    "export const brand: BrandDefinition = {",
    `  name: ${s(brand.name)},`,
    `  logo: ${s(brand.logo)},`,
    `  logoDark: ${brand.logoDark === null ? "null" : s(brand.logoDark)},`,
    `  favicon: ${s(brand.favicon)},`,
    "  colors: {",
    `    light: ${pair(brand.colors.light)},`,
    `    dark: ${pair(brand.colors.dark)},`,
    "  },",
    `  topBanner: ${brand.topBanner === null ? "null" : s(brand.topBanner)},`,
    "};",
  ].join("\n");
}

function writeBrandConfig(brand) {
  const source = readFileSync(BRAND_CONFIG, "utf8");
  const pattern = /(?:\/\/ TODO\(manual\)[^\n]*\n(?:\/\/[^\n]*\n)*)?export const brand: BrandDefinition = \{[\s\S]*?\n\};/;
  if (!pattern.test(source)) fail("Could not find `export const brand` in app/brand.config.ts. Was it edited by hand?");
  writeFileSync(BRAND_CONFIG, source.replace(pattern, brandBlock(brand)));
}

function envIsIgnored() {
  return gitOk("check-ignore", "--quiet", ".env");
}

function writeEnv(values) {
  const template = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : readFileSync(ENV_EXAMPLE, "utf8");
  const pending = new Map(Object.entries(values));
  const lines = template.split("\n").map((line) => {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (!match || !pending.has(match[1])) return line;
    const value = pending.get(match[1]);
    pending.delete(match[1]);
    return `${match[1]}=${value}`;
  });
  for (const [key, value] of pending) lines.push(`${key}=${value}`);

  writeFileSync(ENV_FILE, lines.join("\n"), { mode: 0o600 });
  chmodSync(ENV_FILE, 0o600);
}

async function writeFiles(brandAnswers, current, credentials, existingEnv) {
  step(6, "Write your files");
  // Checked before anything is written, so a refusal leaves no half-done setup.
  if (!envIsIgnored()) fail(".env is not in .gitignore, so it could be committed. Add `.env` to .gitignore and run again.");

  if (brandAnswers.logoDark === null) dropDarkLogo(current.logoDark ?? null);
  const brand = {
    ...brandAnswers,
    logo: copyAsset(brandAnswers.logo, "logo", current.logo),
    logoDark:
      brandAnswers.logoDark === null
        ? null
        : copyAsset(brandAnswers.logoDark, "logo-dark", current.logoDark ?? null),
    favicon: copyAsset(brandAnswers.favicon, "favicon", current.favicon),
  };
  writeBrandConfig(brand);
  ok("app/brand.config.ts and public/brand/");

  if (writeWorkerName(brandAnswers.workerName)) {
    ok(`wrangler.jsonc, so \`pnpm deploy\` publishes to the Worker "${brandAnswers.workerName}"`);
  }

  const sessionSecret =
    existingEnv.SESSION_SECRET && !isPlaceholder(existingEnv.SESSION_SECRET) && existingEnv.SESSION_SECRET.length >= 32
      ? existingEnv.SESSION_SECRET
      : randomBytes(32).toString("base64");

  writeEnv({
    SKUTALLY_REST_API_URL: credentials.url,
    SKUTALLY_REST_API_VERSION: existingEnv.SKUTALLY_REST_API_VERSION || DEFAULT_API_VERSION,
    SKUTALLY_API_KEY: credentials.apiKey,
    SKUTALLY_API_SECRET_KEY: credentials.apiSecret,
    SESSION_SECRET: sessionSecret,
  });
  ok(".env, readable only by you, and ignored by git");
}

// ============================================
// 5. Verify
// ============================================
// The same signature as app/lib/rest/client.server.ts. A GET with no query
// and no body signs `timestamp.nonce.GET.path..sha256("")`.

async function verify({ url, apiKey, apiSecret }, version) {
  const root = url.replace(/\/+$/, "").replace(/\/v\d+$/, "");
  const target = new URL(`${root}/${version}/storefront`);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = randomUUID();
  const bodyHash = createHash("sha256").update("").digest("hex");
  const signature = createHmac("sha256", apiSecret)
    .update([timestamp, nonce, "GET", target.pathname, "", bodyHash].join("."))
    .digest("hex");

  let response;
  try {
    response = await fetch(target, {
      headers: {
        Accept: "application/json",
        "X-API-KEY": apiKey,
        "X-Skutally-Timestamp": timestamp,
        "X-Skutally-Nonce": nonce,
        "X-Skutally-Signature": signature,
      },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    return { ok: false, reason: `Could not reach ${target.host} (${error.cause?.code ?? error.message}). Check the address and your connection.` };
  }

  const body = await response.json().catch(() => null);
  if (response.ok) return { ok: true, locations: body?.data?.locations?.length ?? 0 };

  const code = body?.error?.code;
  const reasons = {
    invalid_signature: "The signing secret is wrong, or does not belong to this key.",
    ip_not_allowed:
      "This storefront's IP allowlist is on Enforce and this computer is not on it. Switch it to Off or Report only while you set up.",
    unauthorized:
      "The key is unknown, archived or regenerated, or it is the account-level key from Storefront Settings → General. Use the storefront's own key.",
  };
  if (reasons[code]) return { ok: false, reason: `${code}: ${reasons[code]}` };
  if (response.status === 404) {
    return { ok: false, reason: `Nothing answers at ${target.origin}${target.pathname}. The API address is wrong: it should be the REST root, ending in /storefront.` };
  }
  return { ok: false, reason: `The API answered ${response.status}${code ? ` ${code}` : ""}${body?.error?.message ? `: ${body.error.message}` : ""}.` };
}

// ============================================
// 7. Commit
// ============================================

async function commitBranding(storeName) {
  step(7, "Save your branding");
  const paths = ["app/brand.config.ts", "public/brand", "wrangler.jsonc"];
  const changed = git("status", "--porcelain", "--", ...paths);
  if (!changed) {
    ok("Nothing changed in your branding, nothing to commit");
    return;
  }

  say("  These files will be committed to `production`:");
  for (const line of changed.split("\n")) say(`    ${line}`);
  say(dim("  .env is never part of this commit."));
  if (!(await confirm("Commit them?"))) {
    warn("Not committed. Commit them yourself when ready: git add app/brand.config.ts public/brand wrangler.jsonc");
    return;
  }

  git("reset", "--quiet");
  git("add", "--all", "--", ...paths);
  const staged = git("diff", "--cached", "--name-only").split("\n").filter(Boolean);
  if (staged.some((file) => file === ".env" || file.startsWith(".env") || file.endsWith(".dev.vars"))) {
    git("reset", "--quiet");
    fail("A secrets file was staged, so nothing was committed. Check your .gitignore.");
  }

  const result = spawnSync("git", ["commit", "--quiet", "-m", `Brand the storefront as ${storeName}`], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    warn("git could not commit:");
    for (const line of (result.stderr || "").trim().split("\n")) say(`    ${line}`);
    warn("Your files are staged. Fix the problem above, then run: git commit");
    return;
  }
  ok(`Committed: ${git("log", "-1", "--format=%h %s")}`);
}

// ============================================
// 8. Start
// ============================================

function start() {
  step(8, "Start your store");
  const install = spawnSync("pnpm", ["install"], { cwd: ROOT, stdio: "inherit" });
  if (install.status !== 0) fail("`pnpm install` failed. Fix the error above, then run `pnpm dev`.");
  say(`\n${green("Your store is starting at http://localhost:5173")} ${dim("(Ctrl+C to stop)")}\n`);
  input.close();
  const dev = spawnSync("pnpm", ["dev"], { cwd: ROOT, stdio: "inherit" });
  process.exit(dev.status ?? 0);
}

// ============================================
// Main
// ============================================

function parseArgs(argv) {
  const options = { base: DEFAULT_BASE, start: true, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--no-start") options.start = false;
    else if (arg === "--base") options.base = argv[++i] ?? fail("--base needs a branch or tag name.");
    else if (arg.startsWith("--base=")) options.base = arg.slice("--base=".length);
    else fail(`Unknown option ${arg}. Run with --help to see the options.`);
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    const header = readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 29);
    say(header.map((line) => line.replace(/^\/\/ ?/, "")).join("\n"));
    input.close();
    return;
  }

  say(bold("Skutally storefront quickstart"));
  say(dim("Sets up your store on this computer. Nothing is deployed."));

  preflight();
  await productionBranch(options.base);

  const current = await currentBrand();
  const brandAnswers = await askBrand(current);

  const existingEnv = readEnv(ENV_FILE);
  const version = existingEnv.SKUTALLY_REST_API_VERSION || DEFAULT_API_VERSION;
  let credentials = await askCredentials(existingEnv);

  // Check before writing .env, and let a wrong key be fixed on the spot.
  step(5, "Check the credentials");
  for (let attempt = 1; ; attempt++) {
    const result = await verify(credentials, version);
    if (result.ok) {
      ok(`Connected. The API answered with ${result.locations} store location${result.locations === 1 ? "" : "s"}.`);
      break;
    }
    say(`  ${red("✗")} ${result.reason}`);
    if (attempt >= 3 || !(await confirm("Enter the credentials again?"))) {
      fail("The credentials did not work, so nothing was written. Fix them in the backoffice and run `pnpm quickstart` again.");
    }
    credentials = await askCredentials({ ...existingEnv, SKUTALLY_REST_API_URL: credentials.url });
  }

  await writeFiles(brandAnswers, current, credentials, existingEnv);
  await commitBranding(brandAnswers.name);

  if (!options.start) {
    say(`\n${green("Done.")} Run ${bold("pnpm install && pnpm dev")} to start your store.`);
    input.close();
    return;
  }
  start();
}

main().catch((error) => {
  if (error instanceof QuickstartError) {
    say(`\n${red("✗")} ${error.message}`);
  } else {
    say(`\n${red("✗")} Unexpected error: ${error?.stack ?? error}`);
  }
  input.close();
  process.exit(1);
});
