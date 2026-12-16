/**
 * The store colour a new store starts with in the onboarding: a sober black. The
 * storefront stays neutral until the owner picks a colour of their own.
 */
export const ONBOARDING_DEFAULT_COLOR = "#111111";

/**
 * The colour the database gives every new store (`stores.theme`). Until the branding
 * step is saved, a draft carrying it has no colour chosen yet: the onboarding shows
 * its own default instead.
 */
const STORE_SEED_COLOR = "#0066FF";

/** The draft's colour, or the onboarding default while none was chosen. */
export const resolveDraftColor = (color: string | null | undefined): string =>
  !color || color.toUpperCase() === STORE_SEED_COLOR ? ONBOARDING_DEFAULT_COLOR : color;
