/**
 * Demo stores, shared constants (docs/demo-par-metier.md). Safe for the client.
 */

/** The visitor's demo: the trade, its store and an id for analytics. httpOnly. */
export const DEMO_COOKIE = "louez_demo";

/** Owners of demo stores: `visiteur-<id>@demo.example`, a reserved domain (RFC 2606). */
export const DEMO_OWNER_EMAIL_PREFIX = "visiteur-";
export const DEMO_OWNER_EMAIL_DOMAIN = "demo.example";

export const isDemoOwnerEmail = (email: string | null | undefined): boolean =>
  Boolean(
    email &&
    email.startsWith(DEMO_OWNER_EMAIL_PREFIX) &&
    email.endsWith(`@${DEMO_OWNER_EMAIL_DOMAIN}`),
  );

/** The message key of a refusal on a demo store (an invitation, a payout, a top-up…). */
export const DEMO_ACTION_DISABLED_ERROR = "errors.demoStoreActionDisabled";
