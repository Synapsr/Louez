import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { ConfigContext, ExpoConfig } from "expo/config";
import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
  withDangerousMod,
} from "expo/config-plugins";

import { LOUEZ_APP_SCHEME, NATIVE_LINK_PATHS } from "./src/bridge/protocol.ts";

/**
 * Louez native app (App Store and Google Play: `io.louez.app`).
 *
 * Build profiles (eas.json) set EXPO_PUBLIC_LOUEZ_URL:
 * - development: dev client against a local `next dev` (http://localhost:3000);
 * - preview: internal builds against preprod (https://app.louez.app);
 * - testflight: preview signed for the stores (TestFlight, Play internal testing);
 * - production: the stores, against https://app.louez.io.
 * `pnpm config:check` prints what each profile resolves to.
 */

// ---------------------------------------------------------------------------
// Backend: the dashboard the app shows. This file is loaded by Node on the
// build machines: of the app's sources it imports only the protocol, which
// imports nothing.
// ---------------------------------------------------------------------------

export const PRODUCTION_URL = "https://app.louez.io";
export const PREVIEW_URL = "https://app.louez.app";
export const DEVELOPMENT_URL = "http://localhost:3000";

/** Local runs (no EAS profile) and the dev client profiles of eas.json. */
const DEVELOPMENT_PROFILES: ReadonlySet<string> = new Set([
  "local",
  "development",
  "development-simulator",
]);

/** Hosts a development build may reach over plain http (a local `next dev`, through `adb reverse` on Android). */
const LOCAL_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1"]);

const ORIGIN_PATTERN = /^(https?):\/\/([a-z0-9.-]+)(?::(\d{1,5}))?\/*$/i;

/**
 * The origin to load (`https://app.louez.io`), or an error. https only,
 * except `http://localhost` (or 127.0.0.1) when `allowLocalHttp`: development
 * builds, never preview or store builds. No path, query, user or fragment:
 * the origin is what the bridge trusts.
 */
export function resolveBackendOrigin(
  raw: string | undefined,
  options: { allowLocalHttp: boolean },
): { ok: true; origin: string } | { ok: false; error: string } {
  const value = (raw ?? "").trim() || PRODUCTION_URL;
  const match = ORIGIN_PATTERN.exec(value);
  if (!match)
    return {
      ok: false,
      error: `EXPO_PUBLIC_LOUEZ_URL must be an origin like ${PRODUCTION_URL} (got "${value}")`,
    };
  const scheme = (match[1] ?? "").toLowerCase();
  const host = (match[2] ?? "").toLowerCase();
  const port = match[3];
  if (host.startsWith(".") || host.endsWith(".") || host.includes("..")) {
    return { ok: false, error: `EXPO_PUBLIC_LOUEZ_URL has an invalid host (got "${value}")` };
  }
  if (port !== undefined && (Number(port) < 1 || Number(port) > 65535)) {
    return { ok: false, error: `EXPO_PUBLIC_LOUEZ_URL has an invalid port (got "${value}")` };
  }
  const defaultPort =
    (scheme === "https" && port === "443") || (scheme === "http" && port === "80");
  const origin = `${scheme}://${host}${port && !defaultPort ? `:${port}` : ""}`;
  if (scheme === "https") return { ok: true, origin };
  if (options.allowLocalHttp && LOCAL_HOSTS.has(host)) return { ok: true, origin };
  return {
    ok: false,
    error: options.allowLocalHttp
      ? `EXPO_PUBLIC_LOUEZ_URL must use https, or http://localhost in a development build (got "${value}")`
      : `EXPO_PUBLIC_LOUEZ_URL must use https in this build (got "${value}")`,
  };
}

/** Launcher badge permissions expo-notifications pulls in (ShortcutBadger); Android shows notification dots instead. */
const LAUNCHER_BADGE_PERMISSIONS = [
  "com.android.launcher.permission.READ_SETTINGS",
  "com.android.launcher.permission.WRITE_SETTINGS",
  "com.android.launcher.permission.INSTALL_SHORTCUT",
  "com.android.launcher.permission.UNINSTALL_SHORTCUT",
  "com.sec.android.provider.badge.permission.READ",
  "com.sec.android.provider.badge.permission.WRITE",
  "com.htc.launcher.permission.READ_SETTINGS",
  "com.htc.launcher.permission.UPDATE_SHORTCUT",
  "com.sonyericsson.home.permission.BROADCAST_BADGE",
  "com.sonyericsson.home.permission.PROVIDER_INSERT_BADGE",
  "com.sonymobile.home.permission.PROVIDER_INSERT_BADGE",
  "com.anddoes.launcher.permission.UPDATE_COUNT",
  "com.majeur.launcher.permission.UPDATE_BADGE",
  "com.huawei.android.launcher.permission.CHANGE_BADGE",
  "com.huawei.android.launcher.permission.READ_SETTINGS",
  "com.huawei.android.launcher.permission.WRITE_SETTINGS",
  "android.permission.READ_APP_BADGE",
  "com.oppo.launcher.permission.READ_SETTINGS",
  "com.oppo.launcher.permission.WRITE_SETTINGS",
  "me.everything.badger.permission.BADGE_COUNT_READ",
  "me.everything.badger.permission.BADGE_COUNT_WRITE",
];

const CAMERA_USAGE =
  "Louez uses the camera to take photos of your equipment during check-in and return inspections.";
const PHOTO_LIBRARY_USAGE =
  "Louez uses your photo library to add photos to your products and inspections.";
const PHOTO_LIBRARY_ADD_USAGE =
  "Louez saves the files you choose (contracts, invoices, photos) to your photo library.";

// ---------------------------------------------------------------------------
// Android manifest
// ---------------------------------------------------------------------------

type AndroidManifest = AndroidConfig.Manifest.AndroidManifest;

const IMAGE_CAPTURE_ACTION = "android.media.action.IMAGE_CAPTURE";

/**
 * "Take a photo" (a file input with `capture`) hands the picture to the
 * phone's camera app. From Android 11 the app only finds the camera apps it
 * declares looking for: without this query nothing opens.
 */
export function addImageCaptureQuery(manifest: AndroidManifest): AndroidManifest {
  const queries = manifest.manifest.queries ?? [];
  const declared = queries.some((query) =>
    query.intent?.some((intent) =>
      intent.action?.some((action) => action.$["android:name"] === IMAGE_CAPTURE_ACTION),
    ),
  );
  if (declared) return manifest;
  const [first, ...others] = queries;
  const intent = { action: [{ $: { "android:name": IMAGE_CAPTURE_ACTION } }] };
  manifest.manifest.queries = first
    ? [{ ...first, intent: [...(first.intent ?? []), intent] }, ...others]
    : [{ intent: [intent] }];
  return manifest;
}

/**
 * Nothing of the app is copied by Android backups or to a new phone: the
 * WebViews' cookies (the session), the installation id, files in transit.
 * `allowBackup="false"` stops cloud backups; from Android 12 the device to
 * device transfer only follows `dataExtractionRules`, so both exclude all.
 */
const BACKUP_DOMAINS = ["root", "file", "database", "sharedpref", "external"];
const DEVICE_DOMAINS = ["device_root", "device_file", "device_database", "device_sharedpref"];
export const NO_BACKUP_RULES = "louez_no_backup_rules";
export const NO_DATA_EXTRACTION_RULES = "louez_no_data_extraction_rules";

const excludeAll = (domains: readonly string[], indent: string) =>
  domains.map((domain) => `${indent}<exclude domain="${domain}" path="." />`).join("\n");

/** `res/xml` files of the rules above (full backup up to Android 11, data extraction from 12). */
export function backupRulesFiles(): Record<string, string> {
  const xml = '<?xml version="1.0" encoding="utf-8"?>';
  const extraction = (section: string) =>
    `  <${section}>\n${excludeAll([...BACKUP_DOMAINS, ...DEVICE_DOMAINS], "    ")}\n  </${section}>`;
  return {
    [`${NO_BACKUP_RULES}.xml`]: `${xml}\n<full-backup-content>\n${excludeAll(BACKUP_DOMAINS, "  ")}\n</full-backup-content>\n`,
    [`${NO_DATA_EXTRACTION_RULES}.xml`]: `${xml}\n<data-extraction-rules>\n${extraction("cloud-backup")}\n${extraction("device-transfer")}\n</data-extraction-rules>\n`,
  };
}

export function disableBackups(manifest: AndroidManifest): AndroidManifest {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  application.$["android:allowBackup"] = "false";
  application.$["android:fullBackupContent"] = `@xml/${NO_BACKUP_RULES}`;
  application.$["android:dataExtractionRules"] = `@xml/${NO_DATA_EXTRACTION_RULES}`;
  return manifest;
}

const withLouezAndroidManifest: ConfigPlugin = (config) => {
  const withRules = withDangerousMod(config, [
    "android",
    async (mod) => {
      const directory = join(mod.modRequest.platformProjectRoot, "app/src/main/res/xml");
      mkdirSync(directory, { recursive: true });
      for (const [name, content] of Object.entries(backupRulesFiles())) {
        writeFileSync(join(directory, name), content);
      }
      return mod;
    },
  ]);
  return withAndroidManifest(withRules, (mod) => {
    mod.modResults = disableBackups(addImageCaptureQuery(mod.modResults));
    return mod;
  });
};

/** The host whose links open the app (its assetlinks.json and apple-app-site-association). */
export const LINK_HOST = "app.louez.io";

/**
 * The `<data>` of the App Links filter: each page of `NATIVE_LINK_PATHS`
 * exactly, and its sub-pages (`/dashboard` and `/dashboard/…`, never
 * `/dashboardx`), as apple-app-site-association lists them for iOS.
 */
export function appLinkData(
  host: string,
): { scheme: string; host: string; path?: string; pathPrefix?: string }[] {
  return NATIVE_LINK_PATHS.flatMap((root) => [
    { scheme: "https", host, path: root },
    { scheme: "https", host, pathPrefix: `${root}/` },
  ]);
}

/**
 * The whole config for a set of environment variables (EAS sets them from
 * eas.json). Exported for the tests and `pnpm config:check`.
 */
export function buildConfig(env: Record<string, string | undefined>): ExpoConfig {
  const profile = env.EAS_BUILD_PROFILE?.trim() || "local";
  /**
   * Signed for TestFlight, ad hoc testers or the stores: never a dev client.
   * Every EAS profile is one unless it is a development profile, so a new
   * profile can never load plain http by mistake.
   */
  const releaseBuild = !DEVELOPMENT_PROFILES.has(profile);
  /** Only development builds (and local runs) may load a local http server. */
  const allowLocalHttp = !releaseBuild;

  const backend = resolveBackendOrigin(env.EXPO_PUBLIC_LOUEZ_URL, { allowLocalHttp });
  if (!backend.ok) throw new Error(backend.error);
  const backendOrigin = backend.origin;
  const localHttp = backendOrigin.startsWith("http://");
  const backendHost = new URL(backendOrigin).hostname;

  /**
   * APNs environment (`aps-environment`): `production` for everything signed
   * for TestFlight, ad hoc testers or the App Store, whatever APS_ENVIRONMENT
   * says; `development` for dev clients only.
   */
  const apsEnvironment: "development" | "production" =
    !releaseBuild &&
    (env.APS_ENVIRONMENT === "development" || profile === "development" || localHttp)
      ? "development"
      : "production";

  /**
   * Passwords saved by iOS for the dashboard (`webcredentials`) and its links
   * opening the app (`applinks`). Builds against another https host (preprod)
   * add it too, so their sign-in is filled the same way.
   */
  const associatedDomains = [
    ...new Set(
      [LINK_HOST, ...(localHttp ? [] : [backendHost])].flatMap((host) => [
        `webcredentials:${host}`,
        `applinks:${host}`,
      ]),
    ),
  ];

  /**
   * Firebase config for Android push (FCM), given to EAS as a file variable
   * (GOOGLE_SERVICES_JSON) or dropped next to this file; never committed.
   */
  const googleServicesFile =
    env.GOOGLE_SERVICES_JSON?.trim() ||
    (existsSync("./google-services.json") ? "./google-services.json" : undefined);

  return withLouezAndroidManifest({
    name: "Louez",
    slug: "louez",
    owner: "lumy",
    version: "1.0.0",
    // Only for the return of system browser sessions (louez://native-return):
    // every other incoming link is read by src/app/+native-intent.ts.
    scheme: LOUEZ_APP_SCHEME,
    // Portrait only: the app is for phones (no iPad), and a phone on its
    // side would get the dashboard's desktop width.
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "automatic",
    locales: {
      fr: "./locales/fr.json",
      en: "./locales/en.json",
    },
    ios: {
      bundleIdentifier: "io.louez.app",
      supportsTablet: false,
      associatedDomains,
      entitlements: { "aps-environment": apsEnvironment },
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        CFBundleDevelopmentRegion: "fr",
        NSCameraUsageDescription: CAMERA_USAGE,
        NSPhotoLibraryUsageDescription: PHOTO_LIBRARY_USAGE,
        NSPhotoLibraryAddUsageDescription: PHOTO_LIBRARY_ADD_USAGE,
        ...(localHttp
          ? {
              // Development builds against a local server only: never in a
              // preview or store build (https is required there).
              NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
            }
          : {}),
      },
    },
    android: {
      package: "io.louez.app",
      googleServicesFile,
      // The window does not resize with the keyboard: the floating tab bar
      // (hidden meanwhile) never jumps. Nor does it pan for a WebView (the
      // focused view is the whole page): the page ends above the keyboard
      // instead (`keyboardCover`).
      softwareKeyboardLayoutMode: "pan",
      // No Android backup of the app's data (see `disableBackups`).
      allowBackup: false,
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        monochromeImage: "./assets/adaptive-icon-monochrome.png",
        backgroundColor: "#ffffff",
      },
      // Internet, network state, notifications and vibration come with the
      // modules. No camera permission: "Take a photo" in a page goes through
      // the camera app, which needs none from us. Declared but not granted,
      // it would stop the WebView from opening the camera at all.
      permissions: [],
      blockedPermissions: [
        "android.permission.CAMERA",
        "android.permission.ACCESS_COARSE_LOCATION",
        "android.permission.ACCESS_FINE_LOCATION",
        "android.permission.ACCESS_BACKGROUND_LOCATION",
        "android.permission.RECORD_AUDIO",
        "android.permission.MODIFY_AUDIO_SETTINGS",
        "android.permission.READ_CONTACTS",
        "android.permission.WRITE_CONTACTS",
        "android.permission.READ_CALENDAR",
        "android.permission.WRITE_CALENDAR",
        "android.permission.READ_PHONE_STATE",
        "android.permission.SYSTEM_ALERT_WINDOW",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.READ_MEDIA_VIDEO",
        "android.permission.READ_MEDIA_AUDIO",
        "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
        "android.permission.ACCESS_MEDIA_LOCATION",
        "android.permission.ACCESS_WIFI_STATE",
        "android.permission.RECEIVE_BOOT_COMPLETED",
        // expo-secure-store asks for them for biometric-protected items: the app stores none.
        "android.permission.USE_BIOMETRIC",
        "android.permission.USE_FINGERPRINT",
        "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE",
        ...LAUNCHER_BADGE_PERMISSIONS,
      ],
      // Links to the app's pages open the app (verified with
      // https://app.louez.io/.well-known/assetlinks.json).
      intentFilters: [
        {
          action: "VIEW",
          autoVerify: true,
          data: appLinkData(LINK_HOST),
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
    },
    plugins: [
      "expo-router",
      "expo-web-browser",
      "expo-localization",
      [
        "expo-splash-screen",
        {
          backgroundColor: "#ffffff",
          image: "./assets/splash-icon.png",
          imageWidth: 120,
          dark: { backgroundColor: "#161513", image: "./assets/splash-icon-dark.png" },
        },
      ],
      [
        "expo-notifications",
        {
          icon: "./assets/notification-icon.png",
          color: "#100e0b",
          defaultChannel: "reservations",
          mode: apsEnvironment,
        },
      ],
      [
        "expo-secure-store",
        {
          // Nothing is kept behind Face ID: no NSFaceIDUsageDescription.
          faceIDPermission: false,
          // The app's own backup rules exclude everything (`disableBackups`).
          configureAndroidBackup: false,
        },
      ],
    ],
    experiments: { typedRoutes: false },
    extra: {
      backendOrigin,
      buildProfile: profile,
      // Chrome / Safari can inspect the WebViews (LOUEZ_WEBVIEW_DEBUG=1, never in store builds).
      webViewDebugging: profile !== "production" && env.LOUEZ_WEBVIEW_DEBUG === "1",
      ...(env.EAS_PROJECT_ID?.trim() ? { eas: { projectId: env.EAS_PROJECT_ID.trim() } } : {}),
    },
  });
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  ...buildConfig(process.env),
});
