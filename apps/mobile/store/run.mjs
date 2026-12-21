#!/usr/bin/env node
/**
 * Every step of the captures in order (README.md): the database, the dev
 * server, the demo stores, the captures, then the dev server stopped again.
 *
 *   node apps/mobile/store/run.mjs [--locale=fr,de] [--platform=ios,android]
 *     [--screen=01-home,03-request] [--no-dark] [--missing] [--keep-server]
 *
 * `--locale` narrows the seeding and the captures; the other options are the
 * capture's. The database container stays up afterwards (infra.mjs down or
 * reset); the dev server is stopped unless `--keep-server`.
 */
import { join } from "node:path";

import { CAPTURES_DIR, STORE_DIR, WEB_DIR } from "./config.mjs";
import { fail, log, run } from "./lib.mjs";

const args = process.argv.slice(2);
const keepServer = args.includes("--keep-server");
const captureArgs = args.filter((arg) => arg !== "--keep-server");
const seedArgs = captureArgs.filter((arg) => arg.startsWith("--locale"));

const step = (label, command, commandArgs, options = {}) => {
  log(`— ${label}`);
  const result = run(command, commandArgs, { ...options, allowFailure: true });
  return result.status === 0;
};
const node = (label, script, ...rest) =>
  step(label, process.execPath, [join(STORE_DIR, script), ...rest]);
// The seeder and the capture load TypeScript sources: tsx, from apps/web.
const tsx = (label, script, ...rest) =>
  step(label, "pnpm", ["exec", "tsx", join(STORE_DIR, script), ...rest], { cwd: WEB_DIR });

if (!node("Database", "infra.mjs", "up")) fail("The database did not start.");
if (!node("Dev server", "server.mjs", "start")) fail("The dev server did not start.");
let ok = false;
try {
  ok =
    tsx("Demo stores", "seed.mjs", ...seedArgs) && tsx("Captures", "capture.mjs", ...captureArgs);
} finally {
  if (!keepServer) node("Dev server stopped", "server.mjs", "stop");
}
if (!ok) fail("A step failed (see above).");
log(`Done: ${CAPTURES_DIR}`);
