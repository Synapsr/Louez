/**
 * Settings shared by every step of the store-listing pipeline (README.md):
 * where things live, the local stack's ports, the day the captures show and
 * the two phones they are taken on. Everything here can be overridden from
 * the environment, nothing is read from apps/web/.env*.
 */
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const STORE_DIR = dirname(fileURLToPath(import.meta.url));
export const MOBILE_DIR = join(STORE_DIR, "..");
export const REPO_DIR = join(MOBILE_DIR, "..", "..");
export const WEB_DIR = join(REPO_DIR, "apps", "web");
export const DB_PACKAGE_DIR = join(REPO_DIR, "packages", "db");

/**
 * apps/mobile has its own install (Expo) and none of the web's packages:
 * playwright-core, tsx and the database packages are resolved from apps/web.
 */
export const requireFromWeb = createRequire(join(WEB_DIR, "package.json"));

const env = process.env;

/** Images are written here, never in the repository. */
export const ASSETS_DIR =
  env.LOUEZ_STORE_ASSETS_DIR ?? join(homedir(), "Documents", "Louez-store-assets");
export const CAPTURES_DIR = join(ASSETS_DIR, "captures");

/** Logs, the server's pid, the clock file and downloaded photos and fonts. */
export const CACHE_DIR =
  env.LOUEZ_STORE_CACHE_DIR ?? join(homedir(), ".cache", "louez-store-captures");

// ---------------------------------------------------------------- local stack

export const DB_CONTAINER = env.LOUEZ_STORE_DB_CONTAINER ?? "louez-store-captures-db";
export const DB_VOLUME = `${DB_CONTAINER}-data`;
export const DB_PORT = Number(env.LOUEZ_STORE_DB_PORT ?? 3397);
export const DATABASE_URL = `mysql://louez:louez@127.0.0.1:${DB_PORT}/louez`;

export const WEB_PORT = Number(env.LOUEZ_STORE_WEB_PORT ?? 3871);
/** The dashboard. Storefronts answer on `<slug>.localhost:<port>` (platform mode). */
export const WEB_ORIGIN = `http://localhost:${WEB_PORT}`;
export const storefrontOrigin = (slug) => `http://${slug}.localhost:${WEB_PORT}`;

/** Read by clock-preload.mjs in every process of the dev server. */
export const CLOCK_FILE = join(CACHE_DIR, "clock.json");

/** Password of the demo owners (local database only). */
export const OWNER_PASSWORD = "Louez-store-captures-2027";
export const ownerEmail = (locale) => `store-owner-${locale}@louez-captures.test`;

// ---------------------------------------------------------------- the day shown

/**
 * The time every capture shows, on the store's own clock (the status bar's
 * 9:41). The day is each locale's own (data/<locale>.json › date, a Saturday
 * in its high season): the seeder lays the season around it; the dev server
 * and the browser are set to it while that store is captured.
 */
export const CAPTURE_TIME = "09:41";

// ---------------------------------------------------------------- locales

/** The dashboard's languages (apps/mobile/src/i18n/locales.ts). */
export const LOCALES = [
  "fr",
  "en",
  "de",
  "es",
  "it",
  "nl",
  "pt",
  "pl",
  "ru",
  "ja",
  "ko",
  "zh",
  "id",
];

// ---------------------------------------------------------------- phones

/**
 * iPhone 6.9" (iPhone 16/17 Pro Max): 440 × 956 pt at 3x, safe areas as the
 * app reads them (`useSafeAreaInsets`). Android: a 1080 × 2400 phone at 420
 * dpi, edge to edge, status bar and gesture navigation as Android 15 reports
 * them.
 */
export const DEVICES = {
  ios: {
    platform: "ios",
    width: 440,
    height: 956,
    scale: 3,
    // The file's pixels: the screenshot size App Store Connect takes for 6.9".
    pixels: { width: 1320, height: 2868 },
    safeTop: 62,
    safeBottom: 34,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
    browserUserAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
  },
  android: {
    platform: "android",
    width: 412,
    height: 915,
    scale: 2.625,
    // 412 × 915 at 2.625 is 1081.5 × 2401.9: the phone's 1080 × 2400 (Play's
    // ratio limit is 2.3:1, this is 2.22:1).
    pixels: { width: 1080, height: 2400 },
    safeTop: 44,
    safeBottom: 24,
    userAgent:
      "Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.7390.122 Mobile Safari/537.36",
    browserUserAgent:
      "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.7390.122 Mobile Safari/537.36",
  },
};

/** The app's version in the User-Agent suffix (apps/mobile/package.json). */
export const APP_VERSION = "1.0.0";

export const CHROME_PATH = env.LOUEZ_STORE_CHROME ?? "/usr/bin/google-chrome";
