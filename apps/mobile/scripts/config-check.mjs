#!/usr/bin/env node
/**
 * Prints, for each build profile of eas.json, the dashboard the app will show
 * and the native settings that depend on it, by evaluating app.config.ts the
 * way EAS does (`expo config` with the profile's environment). Fails when a
 * profile does not resolve. Touches no account and no network.
 *
 *   pnpm config:check
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const eas = JSON.parse(readFileSync(join(root, "eas.json"), "utf8"));
const expo = join(root, "node_modules/.bin/expo");

function profileEnv(name) {
  const profile = eas.build[name];
  return { ...(profile.extends ? profileEnv(profile.extends) : {}), ...profile.env };
}

let failed = false;
for (const name of Object.keys(eas.build)) {
  const env = { ...process.env, ...profileEnv(name), EAS_BUILD_PROFILE: name };
  try {
    const output = execFileSync(expo, ["config", "--type", "public", "--json"], {
      cwd: root,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const config = JSON.parse(output.slice(output.indexOf("{")));
    const ats = config.ios?.infoPlist?.NSAppTransportSecurity ? "local http allowed" : "https only";
    console.log(
      `${name.padEnd(22)} ${config.extra.backendOrigin.padEnd(26)} ${ats.padEnd(19)} aps-environment=${config.ios.entitlements["aps-environment"]}`,
    );
  } catch (error) {
    failed = true;
    const message = String(error.stderr || error.message)
      .trim()
      .split("\n")
      .slice(0, 3)
      .join(" ");
    console.error(`${name.padEnd(22)} FAILED: ${message}`);
  }
}
process.exit(failed ? 1 : 0);
