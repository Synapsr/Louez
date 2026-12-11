import type { HomeNextStep } from "@/components/dashboard/home/util.next-step";
import type { PaymentsSetupState } from "@/lib/dashboard/util.payments-setup";

/**
 * Development only: `/dashboard?carte=<slug>` forces the home's next step card, whatever the
 * store's state, with stand-in data where the real data is missing
 * (home-card-preview-card.tsx); `?carte=<slug>,<slug>` forces two side by side, unless one is
 * featured (FEATURED_HOME_NEXT_STEPS): then it shows as the home would, alone across the row.
 * `aucune` shows no card. Production ignores the parameter.
 */
export const HOME_CARD_PREVIEW_QUERY = "carte";

export interface HomeCardPreview {
  /** The card to show; null for `aucune`. */
  step: HomeNextStep | null;
  /** The reeent Stripe card's state, for its slugs. */
  paymentsSetup?: PaymentsSetupState;
}

export const HOME_CARD_PREVIEWS = {
  "reeent-stripe": { step: "reeentStripe", paymentsSetup: "start" },
  "reeent-stripe-reprise": { step: "reeentStripe", paymentsSetup: "resume" },
  "reeent-stripe-attente": { step: "reeentStripe", paymentsSetup: "verifying" },
  "premier-produit": { step: "firstProduct" },
  "reservation-test": { step: "testReservation" },
  abonnement: { step: "planOffer" },
  "se-faire-connaitre": { step: "visibility" },
  assistant: { step: "agentAssistant" },
  "places-reeent": { step: "cohort" },
  aucune: { step: null },
} as const satisfies Record<string, HomeCardPreview>;

export type HomeCardPreviewSlug = keyof typeof HOME_CARD_PREVIEWS;

export const HOME_CARD_PREVIEW_SLUGS = Object.keys(HOME_CARD_PREVIEWS) as HomeCardPreviewSlug[];

const isSlug = (value: string): value is HomeCardPreviewSlug =>
  Object.hasOwn(HOME_CARD_PREVIEWS, value);

/** Writes the slugs back into `?carte=`, the first card first. */
export const HOME_CARD_PREVIEW_SEPARATOR = ",";

/**
 * The slugs `?carte=` names, two at most, unknown ones left out. A card named twice counts
 * once: the same card side by side is one card, with the "Nouveautés" tile beside it.
 */
export const parseHomeCardPreviewSlugs = (value: string | null | undefined): HomeCardPreviewSlug[] =>
  [...new Set((value ?? "").split(HOME_CARD_PREVIEW_SEPARATOR).filter(isSlug))].slice(0, 2);

/** The previews `?carte=` asks for, in order; always null in production. */
export const readHomeCardPreviews = (
  value: string | string[] | undefined,
): HomeCardPreview[] | null => {
  if (process.env.NODE_ENV === "production" || typeof value !== "string") return null;
  const slugs = parseHomeCardPreviewSlugs(value);
  return slugs.length > 0 ? slugs.map((slug) => HOME_CARD_PREVIEWS[slug]) : null;
};
