import { z } from "zod";

/**
 * Instance name, `LOUEZ_INSTANCE_NAME`: what a single-company instance calls itself in
 * browser titles and in the installed app.
 * - unset (the default): nothing changes. Pages are titled `Louez.io` and the installed
 *   app, its manifest and its Apple home-screen title are named `Louez`. Louez Cloud
 *   never sets it.
 * - set: the root title (`%s | <name>`), the manifest's `name` and `short_name` and the
 *   Apple home-screen title use it instead.
 *
 * Inside the dashboard the active store's name titles the tab whatever this says; a page
 * reached before any store is chosen (sign-in, store choice, onboarding) only ever shows
 * the instance name, never a store's.
 */
export const louezInstanceNameSchema = z.string().optional();

/** The part of the environment these helpers read; `process.env` by default. */
export type InstanceEnv = Readonly<Record<string, string | undefined>>;

/** The app's name when the instance sets none: the manifest and the home-screen title. */
export const DEFAULT_APP_NAME = "Louez";

/** The longest name a title carries, in characters; longer ones are cut. */
export const MAX_DISPLAY_NAME_LENGTH = 80;

// Control characters (C0, DEL, C1) and line or paragraph separators become spaces;
// bidirectional embeddings, overrides and isolates are dropped, so a name cannot turn
// the rest of the title around.
const BREAKING_CHARACTERS = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
const BIDI_CONTROLS = /[\u202A-\u202E\u2066-\u2069]/g;

/** The root's title as Next metadata takes it, the page's own title in place of `%s`. */
export interface TitleTemplate {
  default: string;
  template: string;
}

/**
 * A nested layout's title. `absolute`, not `default`: Next runs a layout's `default`
 * through the template above it, which would title the store's home `<store> | Louez.io`.
 */
export interface StoreTitleTemplate {
  absolute: string;
  template: string;
}

/**
 * A name made fit for a single-line title: control characters and line breaks turn into
 * spaces, runs of white space into one, the ends are trimmed and the whole is cut to
 * `MAX_DISPLAY_NAME_LENGTH` characters. Nothing left, or no string: `undefined`.
 */
export function sanitizeDisplayName(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const clean = raw
    .replace(BREAKING_CHARACTERS, " ")
    .replace(BIDI_CONTROLS, "")
    .replace(/\s+/g, " ")
    .trim();
  // Cut by code point, so an emoji or other astral character is never split in half.
  const cut = Array.from(clean).slice(0, MAX_DISPLAY_NAME_LENGTH).join("").trim();
  return cut || undefined;
}

/**
 * Read from process.env at call time, like `isStandaloneMode()`: the prebuilt Docker
 * image honors the runtime value without a rebuild.
 */
export function getInstanceName(env: InstanceEnv = process.env): string | undefined {
  return sanitizeDisplayName(env.LOUEZ_INSTANCE_NAME);
}

/** The installed app's name: the instance name, else `Louez`. */
export function getAppName(env: InstanceEnv = process.env): string {
  return getInstanceName(env) ?? DEFAULT_APP_NAME;
}

/**
 * The root layout's title: the instance name when set, else `fallbackName` (the app's
 * own, `Louez.io`).
 */
export function getRootTitleMetadata(
  fallbackName: string,
  env: InstanceEnv = process.env,
): TitleTemplate {
  const name = getInstanceName(env) ?? fallbackName;
  return { default: name, template: `%s | ${name}` };
}

/**
 * A store's name as a title for the pages below it, or `undefined` when the name is
 * empty once cleaned, so the pages keep the title of the layout above.
 */
export function getStoreTitleMetadata(
  storeName: string | null | undefined,
): StoreTitleTemplate | undefined {
  const name = sanitizeDisplayName(storeName);
  return name ? { absolute: name, template: `%s | ${name}` } : undefined;
}

/** What a title needs of the active store (`getCurrentStore()`). */
export interface ActiveStoreForTitle {
  name: string;
  onboardingCompleted: boolean | null;
}

/**
 * The active store's name, cleaned, for an onboarded store only: the dashboard sends a
 * store still in onboarding back there, so its name titles no page. No store, or a name
 * empty once cleaned: `undefined`.
 */
function activeStoreTitleName(store: ActiveStoreForTitle | null | undefined): string | undefined {
  if (!store?.onboardingCompleted) return undefined;
  return sanitizeDisplayName(store.name);
}

/**
 * The title a dashboard layout gives the pages below it: the active store's name, or
 * `undefined` to keep the root's (the instance name, else `Louez.io`).
 */
export function getActiveStoreTitleMetadata(
  store: ActiveStoreForTitle | null | undefined,
): StoreTitleTemplate | undefined {
  if (!store?.onboardingCompleted) return undefined;
  return getStoreTitleMetadata(store.name);
}

/**
 * A page's title followed by the active store's name, for a page outside the dashboard
 * layout (the printable sheets). Without a store, the page title alone, which the root
 * template completes.
 */
export function getStorePageTitle(
  pageTitle: string,
  store: ActiveStoreForTitle | null | undefined,
): string | { absolute: string } {
  const name = activeStoreTitleName(store);
  return name ? { absolute: `${pageTitle} | ${name}` } : pageTitle;
}
