#!/usr/bin/env node
// ============================================
// pnpm sync
// ============================================
//
// Pulls the latest released version of the storefront template into your
// store, the same way GitHub's "Sync fork" button works for forks:
//
//   1. connects your repository to the template (first run only)
//   2. fetches the template's released versions (git tags like v1.2.0)
//   3. creates an update branch and merges the newest release into it
//   4. tells you how to open the pull request into `production`
//
// Your branding is never touched: releases do not change the values you
// committed in app/brand.config.ts. Conflicts can only appear in shared
// code you edited yourself, and the script lists them if they happen.
//
// Options:
//   --version <tag>  merge this release instead of the newest one
//   --list           show the releases you are behind, without merging
//   --help           show this help
//
// Uses Node built-ins only, so it never depends on your installed packages.

import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const UPSTREAM_URL = "https://github.com/Skutally/skutally-storefront-template";

const color = (code) => (text) => (process.stdout.isTTY ? `\x1b[${code}m${text}\x1b[0m` : text);
const bold = color("1");
const dim = color("2");
const green = color("32");
const red = color("31");
const yellow = color("33");

const say = (line = "") => process.stdout.write(line + "\n");
const ok = (line) => say(`${green("✓")} ${line}`);
const warn = (line) => say(`${yellow("!")} ${line}`);

class SyncError extends Error {}
const fail = (message) => {
  throw new SyncError(message);
};

function git(...args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trimEnd();
}

function gitOk(...args) {
  return spawnSync("git", args, { cwd: ROOT, stdio: "ignore" }).status === 0;
}

/** Make sure the `upstream` remote exists and is fetched, tags included. */
function ensureUpstream() {
  const remotes = git("remote").split("\n");
  if (!remotes.includes("upstream")) git("remote", "add", "upstream", UPSTREAM_URL);
  const fetched = spawnSync("git", ["fetch", "upstream", "--tags", "--quiet"], { cwd: ROOT, stdio: "ignore" });
  if (fetched.status !== 0) {
    fail(`Could not fetch ${git("remote", "get-url", "upstream")}. Check your connection and that the template repository is reachable.`);
  }
}

/**
 * A repository made with "Use this template" starts with no history in common
 * with the template, so git has no shared ancestor to merge updates against.
 *
 * The copy's first commit snapshots the exact tree of some template commit.
 * Finding that commit and recording it as a second parent of a new merge
 * commit (whose tree is HEAD's tree, unchanged) gives both histories the
 * shared ancestor every later update merge builds on, without touching a
 * single file, no matter how far the template or the copy has moved since.
 */
function linkHistories() {
  if (gitOk("merge-base", "HEAD", "upstream/main")) return "already-linked";
  const root = git("rev-list", "--max-parents=0", "HEAD").split("\n").pop();
  const rootTree = git("rev-parse", `${root}^{tree}`);
  const match = git("rev-list", "upstream/main")
    .split("\n")
    .find((commit) => commit && git("rev-parse", `${commit}^{tree}`) === rootTree);
  if (!match) return "failed";
  const merge = git(
    "commit-tree",
    "HEAD^{tree}",
    "-p", "HEAD",
    "-p", match,
    "-m", "Connect to skutally-storefront-template for updates",
  );
  git("reset", "--soft", merge);
  return "linked";
}

/** Released versions you do not have yet, oldest first. */
function newReleases() {
  const tags = git("tag", "--list", "v*", "--sort=version:refname").split("\n").filter(Boolean);
  return tags.filter((tag) => !gitOk("merge-base", "--is-ancestor", tag, "HEAD"));
}

function parseArgs(argv) {
  const options = { version: null, list: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--list") options.list = true;
    else if (arg === "--version") options.version = argv[++i] ?? fail("--version needs a release tag, like v1.2.0.");
    else if (arg.startsWith("--version=")) options.version = arg.slice("--version=".length);
    else fail(`Unknown option ${arg}. Run with --help to see the options.`);
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    const header = readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 23);
    say(header.map((line) => line.replace(/^\/\/ ?/, "")).join("\n"));
    return;
  }

  say(bold("Storefront sync"));

  if (!gitOk("rev-parse", "--is-inside-work-tree")) fail("This folder is not a git repository.");
  if (git("status", "--porcelain", "--untracked-files=no") !== "") {
    fail("You have uncommitted changes. Commit or stash them first, so the update stays separate from your own work.");
  }

  ensureUpstream();
  ok("Fetched the template's releases");

  const link = linkHistories();
  if (link === "linked") ok("Connected your repository to the template");
  if (link === "failed") {
    fail(
      "Your repository's first commit does not match any version of the template, so the histories could not be connected automatically. Run `git merge --allow-unrelated-histories upstream/main`, resolve the conflicts once, and sync will work from then on.",
    );
  }

  const releases = newReleases();
  if (releases.length === 0) {
    ok("You are up to date: no new releases.");
    return;
  }

  say(`  New release${releases.length === 1 ? "" : "s"}: ${releases.join(", ")}`);
  if (options.list) return;

  const target = options.version ?? releases[releases.length - 1];
  if (options.version && !releases.includes(target) && !gitOk("rev-parse", "--verify", "--quiet", `${target}^{commit}`)) {
    fail(`No release named ${target}. New releases: ${releases.join(", ")}.`);
  }

  const source = git("branch", "--show-current");
  const updateBranch = `update/${target}`;
  if (gitOk("rev-parse", "--verify", "--quiet", `refs/heads/${updateBranch}`)) {
    fail(`The branch ${updateBranch} already exists. Finish or delete that update first: git branch -D ${updateBranch}`);
  }
  git("switch", "-c", updateBranch);

  const merged = spawnSync("git", ["merge", "--no-edit", "-m", `Update storefront to ${target}`, target], {
    cwd: ROOT,
    encoding: "utf8",
  });

  if (merged.status !== 0) {
    const conflicts = git("diff", "--name-only", "--diff-filter=U");
    say(`\n${yellow("!")} ${target} touches files you have customized. Resolve these, then commit:`);
    for (const file of conflicts.split("\n").filter(Boolean)) say(`    ${file}`);
    say(dim("\n  After fixing each file: git add <file>, then git commit."));
    say(dim(`  To back out instead: git merge --abort && git switch ${source} && git branch -D ${updateBranch}`));
    process.exitCode = 1;
    return;
  }

  ok(`Merged ${target} into ${updateBranch}`);
  say(`\n${green("Next:")} review and ship it through a pull request in your own repository:`);
  say(`  git push -u origin ${updateBranch}`);
  say(`  then open a pull request from ${bold(updateBranch)} into ${bold(source)} and merge it.`);
  say(dim("  Prefer no PR? git switch " + source + " && git merge " + updateBranch));
}

try {
  main();
} catch (error) {
  if (error instanceof SyncError) say(`\n${red("✗")} ${error.message}`);
  else say(`\n${red("✗")} Unexpected error: ${error?.stack ?? error}`);
  process.exit(1);
}
