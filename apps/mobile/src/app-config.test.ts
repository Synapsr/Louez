import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  NO_BACKUP_RULES,
  NO_DATA_EXTRACTION_RULES,
  addImageCaptureQuery,
  appLinkData,
  backupRulesFiles,
  buildConfig,
  disableBackups,
  resolveBackendOrigin,
} from "../app.config";

const store = { allowLocalHttp: false };
const dev = { allowLocalHttp: true };

describe("resolveBackendOrigin", () => {
  it("defaults to production", () => {
    assert.deepEqual(resolveBackendOrigin(undefined, store), {
      ok: true,
      origin: "https://app.louez.io",
    });
    assert.deepEqual(resolveBackendOrigin("  ", store), {
      ok: true,
      origin: "https://app.louez.io",
    });
  });

  it("normalizes an https origin", () => {
    assert.deepEqual(resolveBackendOrigin("https://App.Louez.app/", store), {
      ok: true,
      origin: "https://app.louez.app",
    });
    assert.deepEqual(resolveBackendOrigin("https://app.louez.io:443", store), {
      ok: true,
      origin: "https://app.louez.io",
    });
    assert.deepEqual(resolveBackendOrigin("https://staging.louez.io:8443", store), {
      ok: true,
      origin: "https://staging.louez.io:8443",
    });
  });

  it("allows http://localhost in development builds only", () => {
    assert.deepEqual(resolveBackendOrigin("http://localhost:3000", dev), {
      ok: true,
      origin: "http://localhost:3000",
    });
    assert.deepEqual(resolveBackendOrigin("http://127.0.0.1:3000", dev), {
      ok: true,
      origin: "http://127.0.0.1:3000",
    });
    assert.equal(resolveBackendOrigin("http://localhost:3000", store).ok, false);
    assert.equal(resolveBackendOrigin("http://192.168.1.20:3000", dev).ok, false);
    assert.equal(resolveBackendOrigin("http://app.louez.io", dev).ok, false);
  });

  it("refuses anything that is not a bare origin", () => {
    for (const value of [
      "app.louez.io",
      "https://app.louez.io/dashboard",
      "https://app.louez.io?x=1",
      "https://user@app.louez.io",
      "ftp://app.louez.io",
      "https://app..louez.io",
      "https://app.louez.io:99999",
    ]) {
      assert.equal(resolveBackendOrigin(value, dev).ok, false, value);
    }
  });
});

const eas: { build: Record<string, { env?: Record<string, string>; extends?: string }> } =
  JSON.parse(readFileSync(join(import.meta.dirname, "../eas.json"), "utf8"));

/** The environment EAS gives the config of a profile (its own `env` over the ones it extends). */
function profileEnv(name: string): Record<string, string> {
  const profile = eas.build[name];
  if (!profile) throw new Error(`no profile ${name}`);
  return {
    ...(profile.extends ? profileEnv(profile.extends) : {}),
    ...profile.env,
    EAS_BUILD_PROFILE: name,
  };
}

describe("build profiles", () => {
  it("point each profile at its dashboard", () => {
    const origin = (name: string) => buildConfig(profileEnv(name)).extra?.backendOrigin;
    assert.equal(origin("production"), "https://app.louez.io");
    assert.equal(origin("preview"), "https://app.louez.app");
    assert.equal(origin("testflight"), "https://app.louez.app");
    assert.equal(origin("development"), "http://localhost:3000");
  });

  it("never let a store or preview build load plain http", () => {
    for (const name of ["production", "preview", "testflight", "a-new-profile"]) {
      assert.throws(() =>
        buildConfig({ ...profileEnv(name), EXPO_PUBLIC_LOUEZ_URL: "http://localhost:3000" }),
      );
    }
  });

  it("allow local http in development builds only, with its ATS exception", () => {
    const dev = buildConfig(profileEnv("development"));
    assert.deepEqual(dev.ios?.infoPlist?.NSAppTransportSecurity, { NSAllowsLocalNetworking: true });
    const store = buildConfig(profileEnv("production"));
    assert.equal(store.ios?.infoPlist?.NSAppTransportSecurity, undefined);
    assert.equal(store.ios?.entitlements?.["aps-environment"], "production");
    assert.equal(dev.ios?.entitlements?.["aps-environment"], "development");
  });

  it("sign release builds for production APNs, whatever APS_ENVIRONMENT says", () => {
    for (const name of ["production", "preview", "testflight"]) {
      const config = buildConfig({ ...profileEnv(name), APS_ENVIRONMENT: "development" });
      assert.equal(config.ios?.entitlements?.["aps-environment"], "production", name);
    }
    const local = buildConfig({
      EXPO_PUBLIC_LOUEZ_URL: "https://app.louez.app",
      APS_ENVIRONMENT: "development",
    });
    assert.equal(local.ios?.entitlements?.["aps-environment"], "development");
  });

  it("keep the store identity", () => {
    const config = buildConfig(profileEnv("production"));
    assert.equal(config.ios?.bundleIdentifier, "io.louez.app");
    assert.equal(config.android?.package, "io.louez.app");
    assert.equal(config.scheme, "louez");
    assert.equal(config.ios?.supportsTablet, false);
    assert.equal(config.orientation, "portrait");
    assert.ok(config.ios?.associatedDomains?.includes("applinks:app.louez.io"));
    assert.ok(config.ios?.associatedDomains?.includes("webcredentials:app.louez.io"));
    assert.deepEqual(config.android?.intentFilters?.[0]?.data, appLinkData("app.louez.io"));
    // "Take a photo" goes through the camera app: declared without being
    // granted, the permission keeps the WebView from opening it.
    assert.equal(config.android?.permissions?.includes("android.permission.CAMERA"), false);
    assert.ok(config.android?.blockedPermissions?.includes("android.permission.CAMERA"));
    assert.ok(
      config.android?.blockedPermissions?.includes("android.permission.ACCESS_FINE_LOCATION"),
    );
    assert.ok(config.android?.blockedPermissions?.includes("android.permission.RECORD_AUDIO"));
    assert.ok(config.android?.blockedPermissions?.includes("android.permission.USE_BIOMETRIC"));
  });

  it("keep nothing behind Face ID and back nothing up", () => {
    const config = buildConfig(profileEnv("production"));
    assert.equal(config.android?.allowBackup, false);
    assert.deepEqual(
      config.plugins?.find((plugin) => Array.isArray(plugin) && plugin[0] === "expo-secure-store"),
      ["expo-secure-store", { faceIDPermission: false, configureAndroidBackup: false }],
    );
  });
});

describe("Android manifest", () => {
  const manifest = () => ({
    manifest: {
      $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
      queries: [
        {
          intent: [
            {
              action: [{ $: { "android:name": "android.intent.action.VIEW" } }],
              data: [{ $: { "android:scheme": "https" } }],
            },
          ],
        },
      ],
    },
  });
  const count = (value: unknown, text: string) => JSON.stringify(value).split(text).length - 1;

  it("lets the app find the camera app (Android 11+), once", () => {
    const once = addImageCaptureQuery(manifest());
    assert.equal(count(once, "android.media.action.IMAGE_CAPTURE"), 1);
    assert.equal(once.manifest.queries.length, 1);
    const twice = addImageCaptureQuery(once);
    assert.equal(count(twice, "android.media.action.IMAGE_CAPTURE"), 1);
  });

  it("turns backups off and points both rule sets at files that exclude everything", () => {
    const value = disableBackups({
      manifest: {
        $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
        queries: [],
        application: [{ $: { "android:name": ".MainApplication", "android:allowBackup": "true" } }],
      },
    });
    assert.deepEqual(value.manifest.application?.[0]?.$, {
      "android:name": ".MainApplication",
      "android:allowBackup": "false",
      "android:fullBackupContent": `@xml/${NO_BACKUP_RULES}`,
      "android:dataExtractionRules": `@xml/${NO_DATA_EXTRACTION_RULES}`,
    });

    const files = backupRulesFiles();
    const full = files[`${NO_BACKUP_RULES}.xml`] ?? "";
    const extraction = files[`${NO_DATA_EXTRACTION_RULES}.xml`] ?? "";
    for (const domain of ["root", "file", "database", "sharedpref", "external"]) {
      assert.ok(full.includes(`<exclude domain="${domain}" path="." />`), domain);
    }
    assert.equal(count(extraction, "<include"), 0);
    for (const section of ["cloud-backup", "device-transfer"]) {
      const body = extraction.split(`<${section}>`)[1]?.split(`</${section}>`)[0] ?? "";
      for (const domain of ["root", "file", "database", "sharedpref", "device_root"]) {
        assert.ok(body.includes(`<exclude domain="${domain}" path="." />`), `${section} ${domain}`);
      }
    }
  });
});

describe("appLinkData", () => {
  it("opens the app's link pages exactly and their sub-pages, never a longer path", () => {
    assert.deepEqual(appLinkData("app.louez.io"), [
      { scheme: "https", host: "app.louez.io", path: "/dashboard" },
      { scheme: "https", host: "app.louez.io", pathPrefix: "/dashboard/" },
      { scheme: "https", host: "app.louez.io", path: "/account/delete/confirm" },
      { scheme: "https", host: "app.louez.io", pathPrefix: "/account/delete/confirm/" },
    ]);
  });
});
