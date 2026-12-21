#!/usr/bin/env node
/**
 * The web dev server of the captures, in the background: platform mode (one
 * dashboard on localhost, each storefront on `<slug>.localhost`), no billing,
 * no e-mail, no analytics, on the captures' own database. Its clock follows
 * the clock file (clock-preload.mjs). Nothing is read from apps/web/.env*.
 *
 *   node apps/mobile/store/server.mjs start   # start it and wait until it answers
 *   node apps/mobile/store/server.mjs stop
 *   node apps/mobile/store/server.mjs status
 */
import { spawn } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  CACHE_DIR,
  CLOCK_FILE,
  DATABASE_URL,
  REPO_DIR,
  STORE_DIR,
  WEB_DIR,
  WEB_ORIGIN,
  WEB_PORT,
  requireFromWeb,
} from "./config.mjs";
import { ensureCacheDir, fail, log, run, setServerClock, sleep, waitForHttp } from "./lib.mjs";

const PID_FILE = join(CACHE_DIR, "web.pid");
const LOG_FILE = join(CACHE_DIR, "web.log");

/** A fixed secret is fine: the database and the server are local and throwaway. */
const AUTH_SECRET = "louez-store-captures-local-secret-0123456789";

export function serverEnv() {
  return {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    LANG: "en_US.UTF-8",
    TZ: "UTC",
    NODE_ENV: "development",
    NEXT_TELEMETRY_DISABLED: "1",
    NODE_OPTIONS: `--import=${join(STORE_DIR, "clock-preload.mjs")} --max-old-space-size=6144`,
    LOUEZ_CLOCK_FILE: CLOCK_FILE,
    LOUEZ_MODE: "platform",
    LOUEZ_BILLING: "off",
    LOUEZ_SEARCH_INDEXING: "off",
    DATABASE_URL,
    AUTH_SECRET,
    AUTH_URL: WEB_ORIGIN,
    AUTH_TRUST_HOST: "true",
    NEXT_PUBLIC_APP_URL: WEB_ORIGIN,
    NEXT_PUBLIC_APP_DOMAIN: `localhost:${WEB_PORT}`,
    NEXT_PUBLIC_DASHBOARD_SUBDOMAIN: "app",
    // Never used: no upload happens during a capture. The photos are remote URLs.
    S3_ENDPOINT: "http://127.0.0.1:9",
    S3_REGION: "us-east-1",
    S3_BUCKET: "louez",
    S3_ACCESS_KEY_ID: "unused",
    S3_SECRET_ACCESS_KEY: "unused",
    S3_PUBLIC_URL: "/files",
  };
}

const readPid = () => {
  if (!existsSync(PID_FILE)) return null;
  const pid = Number(readFileSync(PID_FILE, "utf8"));
  return Number.isInteger(pid) && pid > 0 ? pid : null;
};

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function start() {
  const running = readPid();
  if (running && alive(running)) {
    log(`Dev server already running (pid ${running}), ${WEB_ORIGIN}`);
    await waitForHttp(`${WEB_ORIGIN}/api/health`, { label: "the dev server", timeoutMs: 300_000 });
    return;
  }
  ensureCacheDir();
  setServerClock(null);
  // What `turbo dev` builds first (`dependsOn: ["^build"]`): the only
  // workspace package the web imports from its `dist`.
  log("Building @louez/voice");
  run("pnpm", ["--filter", "@louez/voice", "build"], { cwd: REPO_DIR, capture: true });
  const next = requireFromWeb.resolve("next/dist/bin/next");
  const output = openSync(LOG_FILE, "w");
  const child = spawn(process.execPath, [next, "dev", "--turbopack", "--port", String(WEB_PORT)], {
    cwd: WEB_DIR,
    env: serverEnv(),
    detached: true,
    stdio: ["ignore", output, output],
  });
  closeSync(output);
  writeFileSync(PID_FILE, String(child.pid));
  child.unref();
  log(`Dev server starting (pid ${child.pid}), log: ${LOG_FILE}`);
  await waitForHttp(`${WEB_ORIGIN}/api/health`, { label: "the dev server", timeoutMs: 300_000 });
  log(`Dev server ready: ${WEB_ORIGIN}`);
}

async function stop() {
  const pid = readPid();
  if (!pid || !alive(pid)) {
    log("Dev server not running");
    rmSync(PID_FILE, { force: true });
    return;
  }
  // The whole process group: next dev and its workers.
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    process.kill(pid, "SIGTERM");
  }
  for (let attempt = 0; attempt < 20 && alive(pid); attempt += 1) await sleep(500);
  if (alive(pid)) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      // already gone
    }
  }
  rmSync(PID_FILE, { force: true });
  setServerClock(null);
  log("Dev server stopped");
}

function status() {
  const pid = readPid();
  log(pid && alive(pid) ? `Running (pid ${pid}), ${WEB_ORIGIN}` : "Not running");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const command = process.argv[2] ?? "start";
  if (command === "start") await start();
  else if (command === "stop") await stop();
  else if (command === "status") status();
  else fail(`Unknown command "${command}" (start, stop, status)`);
}
