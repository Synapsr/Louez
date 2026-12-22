/** Small helpers shared by the pipeline's steps. */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { CACHE_DIR, CLOCK_FILE } from "./config.mjs";

export const log = (message) => console.log(`[store] ${message}`);

export function fail(message) {
  console.error(`[store] ${message}`);
  process.exit(1);
}

/** Runs a command, inheriting the terminal; exits on failure unless `allowFailure`. */
export function run(command, args, options = {}) {
  const { allowFailure = false, capture = false, ...spawnOptions } = options;
  const result = spawnSync(command, args, {
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    encoding: "utf8",
    ...spawnOptions,
  });
  if (result.status !== 0 && !allowFailure) {
    fail(`${command} ${args.join(" ")} failed${capture ? `:\n${result.stderr}` : ""}`);
  }
  return result;
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until `url` answers (any status below 500). */
export async function waitForHttp(url, { timeoutMs = 120_000, label = url } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url, { redirect: "manual" });
      if (response.status < 500) return;
    } catch {
      // not up yet
    }
    await sleep(1000);
  }
  fail(`${label} did not answer within ${Math.round(timeoutMs / 1000)} s`);
}

export function ensureCacheDir() {
  mkdirSync(CACHE_DIR, { recursive: true });
}

/** Moves the dev server's clock (clock-preload.mjs) to `target`; null for the real time. */
export function setServerClock(target) {
  ensureCacheDir();
  const body = target ? { target: target.getTime(), setAt: Date.now() } : {};
  writeFileSync(CLOCK_FILE, JSON.stringify(body));
}

/** `--locale=fr,de --platform=ios` → { locale: ["fr","de"], platform: ["ios"] } (comma lists). */
export function parseListArgs(options) {
  const { values, positionals } = parseArgs({ options, allowPositionals: true, strict: true });
  const lists = {};
  for (const [key, value] of Object.entries(values)) {
    lists[key] =
      typeof value === "string"
        ? value
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean)
        : value;
  }
  return { values: lists, positionals };
}

/** Keeps the requested items of `all`, in `all`'s order; fails on an unknown one. */
export function pickFrom(all, requested, what) {
  if (!requested || requested.length === 0) return [...all];
  for (const item of requested) {
    if (!all.includes(item)) fail(`Unknown ${what} "${item}". Known: ${all.join(", ")}`);
  }
  return all.filter((item) => requested.includes(item));
}
