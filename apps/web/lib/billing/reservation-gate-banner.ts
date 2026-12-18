import type { MemberRole } from "@louez/utils";

import type { BlockedReason } from "./billing-overview";
import type { EffectivePolicy, PolicyTerms } from "./policy";

// What the dashboard shows about the card gate (louez-billing docs/api, README §8.4;
// design §4.7): a banner from the policy's `reservations` and `notice`, and a dialog
// when a refused action is tried. A closed gate says why in Louez's words, the reason
// the policy gives (« no billing card »), and the fix; a notice keeps the service's
// label, when there is one, and Louez's generic text otherwise.

/** A policy label: plain text in `fr`, `en` and maybe other languages (README §8.4). */
export type PolicyLabel = { readonly en: string; readonly [language: string]: string };

/** The label in `locale` when the service sent one, otherwise English. Rendered as text. */
export function policyLabel(text: PolicyLabel, locale: string): string {
  return text[locale] ?? text.en;
}

export type ReservationGateBanner =
  /** The gate refuses new reservations now, for this reason. */
  | { readonly kind: "paused"; readonly reason: BlockedReason }
  /** A notice without a block yet: `labels.notice` in the reader's language, or null. */
  | { readonly kind: "notice"; readonly label: string | null };

/** The banner of a store's effective policy, or null when there is nothing to say. */
export function reservationGateBanner(
  effective: Pick<EffectivePolicy, "policy"> & { terms: Pick<PolicyTerms, "reservations"> },
  locale: string,
): ReservationGateBanner | null {
  const { reservations } = effective.terms;
  if (!reservations.allowed) return { kind: "paused", reason: reservations.reason };
  if (!effective.policy?.notice) return null;
  const notice = effective.policy.labels.notice;
  return { kind: "notice", label: notice ? policyLabel(notice, locale) : null };
}

/** Who may open the billing pages: the owner or a platform admin (README §10). */
export function canManageBilling(role: MemberRole | undefined): boolean {
  return role === "owner" || role === "platform_admin";
}
