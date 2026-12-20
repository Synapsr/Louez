import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import type { ExpoConfig } from "expo/config";

import { buildConfig } from "../app.config.ts";
import { type BuildKind, checkProfileConfig } from "./release-checks.ts";

const eas: { build: Record<string, { env?: Record<string, string>; extends?: string }> } =
  JSON.parse(readFileSync(join(import.meta.dirname, "../eas.json"), "utf8"));

function profileEnv(name: string): Record<string, string> {
  const profile = eas.build[name];
  if (!profile) throw new Error(`no profile ${name}`);
  return {
    ...(profile.extends ? profileEnv(profile.extends) : {}),
    ...profile.env,
    EAS_BUILD_PROFILE: name,
  };
}

const PROJECT = { EAS_PROJECT_ID: "00000000-0000-0000-0000-000000000000" };

const check = (kind: BuildKind, config: ExpoConfig, easBuild = false) =>
  checkProfileConfig({ kind, config, easBuild });

describe("checkProfileConfig", () => {
  it("passes every profile of eas.json", () => {
    for (const kind of ["production", "preview", "development"] as const) {
      assert.deepEqual(
        check(kind, buildConfig({ ...profileEnv(kind), ...PROJECT }), true),
        { errors: [], warnings: [] },
        kind,
      );
    }
  });

  it("refuses a build that shows another dashboard than its kind", () => {
    const config = buildConfig({
      ...profileEnv("production"),
      ...PROJECT,
      EXPO_PUBLIC_LOUEZ_URL: "https://app.louez.app",
    });
    assert.match(check("production", config).errors.join("\n"), /shows https:\/\/app\.louez\.app/);
  });

  it("refuses inspectable WebViews in production", () => {
    const config = buildConfig({ ...profileEnv("production"), ...PROJECT });
    config.extra = { ...config.extra, webViewDebugging: true };
    assert.match(check("production", config).errors.join("\n"), /inspected/);
  });

  it("refuses development APNs in a release build", () => {
    for (const kind of ["production", "preview"] as const) {
      const config = buildConfig({ ...profileEnv(kind), ...PROJECT });
      config.ios = { ...config.ios, entitlements: { "aps-environment": "development" } };
      assert.match(check(kind, config).errors.join("\n"), /development APNs/, kind);
    }
  });

  it("refuses a build without the associated domains or the verified link filter", () => {
    const config = buildConfig({ ...profileEnv("preview"), ...PROJECT });
    config.ios = {
      ...config.ios,
      associatedDomains: ["applinks:app.louez.io", "webcredentials:app.louez.io"],
    };
    assert.match(check("preview", config).errors.join("\n"), /applinks:app\.louez\.app/);
    const noLinks = buildConfig({ ...profileEnv("production"), ...PROJECT });
    noLinks.android = {
      ...noLinks.android,
      intentFilters: [
        {
          action: "VIEW",
          autoVerify: true,
          data: [{ scheme: "https", host: "app.louez.io", pathPrefix: "/dashboard" }],
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
    };
    assert.match(check("production", noLinks).errors.join("\n"), /intent filter/);
  });

  it("warns about a missing EAS project id locally, and fails on EAS", () => {
    const config = buildConfig(profileEnv("production"));
    assert.deepEqual(check("production", config).errors, []);
    assert.equal(check("production", config).warnings.length, 1);
    assert.equal(check("production", config, true).errors.length, 1);
  });
});
