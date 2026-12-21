/**
 * Prints, for each build profile of eas.json, the dashboard the app will show
 * and the native settings that depend on it, by evaluating app.config.ts the
 * way EAS does (`expo config` with the profile's environment). Fails when a
 * profile does not resolve or breaks a release rule (release-checks.ts).
 * Touches no account and no network.
 *
 *   pnpm config:check
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { ExpoConfig } from "expo/config";

import { checkProfileConfig, isBuildKind } from "./release-checks.ts";

interface EasProfile {
  extends?: string;
  env?: Record<string, string>;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const eas: { build: Record<string, EasProfile> } = JSON.parse(
  readFileSync(join(root, "eas.json"), "utf8"),
);
const expo = join(root, "node_modules/.bin/expo");

const profileOf = (name: string): EasProfile => {
  const profile = eas.build[name];
  if (!profile) throw new Error(`eas.json has no build profile "${name}"`);
  return profile;
};

/** The profile's environment: its own `env` over the ones it extends. */
function profileEnv(name: string): Record<string, string> {
  const profile = profileOf(name);
  return { ...(profile.extends ? profileEnv(profile.extends) : {}), ...profile.env };
}

/** The profile at the root of what `name` extends: its kind of build. */
function baseProfile(name: string): string {
  const { extends: parent } = profileOf(name);
  return parent ? baseProfile(parent) : name;
}

const firstLines = (text: string) => text.trim().split("\n").slice(0, 3).join(" ");

let failed = false;
for (const name of Object.keys(eas.build)) {
  const label = name.padEnd(22);
  const kind = baseProfile(name);
  if (!isBuildKind(kind)) {
    failed = true;
    console.error(`${label} FAILED: extends none of production, preview or development`);
    continue;
  }
  let config: ExpoConfig;
  try {
    const output = execFileSync(expo, ["config", "--type", "public", "--json"], {
      cwd: root,
      env: { ...process.env, ...profileEnv(name), EAS_BUILD_PROFILE: name },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    config = JSON.parse(output.slice(output.indexOf("{")));
  } catch (error) {
    failed = true;
    const stderr = error && typeof error === "object" && "stderr" in error ? error.stderr : null;
    console.error(`${label} FAILED: ${firstLines(String(stderr || error))}`);
    continue;
  }
  const ats = config.ios?.infoPlist?.NSAppTransportSecurity ? "local http allowed" : "https only";
  console.log(
    `${label} ${String(config.extra?.backendOrigin).padEnd(26)} ${ats.padEnd(19)} aps-environment=${String(config.ios?.entitlements?.["aps-environment"])}`,
  );
  const { errors, warnings } = checkProfileConfig({
    kind,
    config,
    easBuild: Boolean(process.env.EAS_BUILD),
  });
  for (const warning of warnings) console.warn(`${"".padEnd(22)} warning: ${warning}`);
  for (const message of errors) console.error(`${"".padEnd(22)} ERROR: ${message}`);
  if (errors.length > 0) failed = true;
}
process.exit(failed ? 1 : 0);
