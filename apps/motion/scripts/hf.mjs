// Runs the pinned HyperFrames CLI in this folder, telemetry off.
//   node scripts/hf.mjs preview | check | render -c compositions/… | snapshot …
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { config } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));

const result = spawnSync(
  "npx",
  ["--yes", `hyperframes@${config.hyperframes}`, ...process.argv.slice(2)],
  {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" },
  },
);
process.exit(result.status ?? 1);
