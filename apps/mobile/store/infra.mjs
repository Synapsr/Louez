#!/usr/bin/env node
/**
 * The local database of the captures: a MySQL 8.4 container of its own
 * (never an existing one), migrated with the repository's migrations.
 *
 *   node apps/mobile/store/infra.mjs up      # start (or create) and migrate
 *   node apps/mobile/store/infra.mjs down    # stop it, keep its data
 *   node apps/mobile/store/infra.mjs reset   # remove it and its data
 */
import {
  DATABASE_URL,
  DB_CONTAINER,
  DB_PACKAGE_DIR,
  DB_PORT,
  DB_VOLUME,
  requireFromWeb,
} from "./config.mjs";
import { fail, log, run, sleep } from "./lib.mjs";

const docker = (args, options) => run("docker", args, options);

const containerState = () => {
  const result = docker(["inspect", "-f", "{{.State.Status}}", DB_CONTAINER], {
    capture: true,
    allowFailure: true,
  });
  return result.status === 0 ? result.stdout.trim() : null;
};

/**
 * Ready once MySQL answers over TCP: while the image initialises its data,
 * a temporary server without networking already answers a socket ping.
 */
async function waitHealthy() {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    const result = docker(
      [
        "exec",
        DB_CONTAINER,
        "mysqladmin",
        "ping",
        "--protocol=tcp",
        "-h",
        "127.0.0.1",
        "-ulouez",
        "-plouez",
        "--silent",
      ],
      { capture: true, allowFailure: true },
    );
    if (result.status === 0) return;
    await sleep(2000);
  }
  fail(`${DB_CONTAINER} is not healthy after 3 minutes (docker logs ${DB_CONTAINER})`);
}

function migrate() {
  log("Running the database migrations");
  const tsx = requireFromWeb.resolve("tsx/cli");
  run(process.execPath, [tsx, "src/migrate.ts"], {
    cwd: DB_PACKAGE_DIR,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL },
  });
}

async function up() {
  const state = containerState();
  if (state === null) {
    log(`Creating ${DB_CONTAINER} on 127.0.0.1:${DB_PORT}`);
    docker([
      "run",
      "-d",
      "--name",
      DB_CONTAINER,
      "-p",
      `127.0.0.1:${DB_PORT}:3306`,
      "-e",
      "MYSQL_ROOT_PASSWORD=louez-root",
      "-e",
      "MYSQL_DATABASE=louez",
      "-e",
      "MYSQL_USER=louez",
      "-e",
      "MYSQL_PASSWORD=louez",
      "-v",
      `${DB_VOLUME}:/var/lib/mysql`,
      "--health-cmd",
      "mysqladmin ping -h localhost",
      "--health-interval",
      "3s",
      "mysql:8.4",
    ]);
  } else if (state !== "running") {
    log(`Starting ${DB_CONTAINER}`);
    docker(["start", DB_CONTAINER]);
  }
  await waitHealthy();
  migrate();
  log(`Database ready: ${DATABASE_URL}`);
}

function down() {
  if (containerState() === "running") docker(["stop", DB_CONTAINER]);
  log(`${DB_CONTAINER} stopped`);
}

function reset() {
  if (containerState() !== null) docker(["rm", "-f", DB_CONTAINER]);
  docker(["volume", "rm", "-f", DB_VOLUME], { allowFailure: true });
  log(`${DB_CONTAINER} and its data removed`);
}

const command = process.argv[2] ?? "up";
if (command === "up") await up();
else if (command === "down") down();
else if (command === "reset") reset();
else fail(`Unknown command "${command}" (up, down, reset)`);
