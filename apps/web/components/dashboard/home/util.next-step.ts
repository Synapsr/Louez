import type { DismissibleNoticeId } from "@louez/api/contracts/dismissed-notices";
import type { ReservationStatus } from "@louez/api/contracts/reservations";

/**
 * The home's "next step" cards (docs/product/accueil-prochaine-etape.md): the
 * guidance the store needs now, chosen from its real state, two at most side
 * by side, or one featured card across the row. Everything else waits in
 * the "Mise en route" checklist or on its own page.
 */
export type HomeNextStep =
  | "reeentStripe"
  | "firstProduct"
  | "testReservation"
  | "planOffer"
  | "visibility"
  | "agentAssistant"
  | "cohort";

export const TEST_RESERVATION_NOTICE_ID = "test-reservation" satisfies DismissibleNoticeId;

/** A test that reached its end or was closed: nothing left to rehearse. */
const FINISHED_TEST_STATUSES: ReadonlySet<ReservationStatus> = new Set([
  "completed",
  "cancelled",
  "rejected",
  "declined",
]);

export interface HomeNextStepFacts {
  dismissedNoticeIds: readonly DismissibleNoticeId[];
  /** The store signed up from reeent, and wants online payments Stripe cannot take yet. */
  reeentAwaitsStripe: boolean;
  hasActiveProduct: boolean;
  /**
   * The requests card already walks the store to its first product (first-day
   * path): the home's first product card would say it twice.
   */
  firstProductOnRequestsCard: boolean;
  /** The store already rents to real customers (`isEstablishedStore`): no getting-started card. */
  established: boolean;
  /** A real (not test) reservation exists, whatever its status. */
  hasRealReservation: boolean;
  /** The store's test reservation: its status, or null when it has none. */
  testReservationStatus: ReservationStatus | null;
  /** The user owns the store on an instance that bills: a plan may be offered. */
  canOfferPlan: boolean;
  /** The "Se faire connaître" guide has a step left to do, and its card is not closed. */
  visibilityHasNextStep: boolean;
  /** The AI assistant offer is not closed, and no agent acts on the store yet. */
  agentAssistantOffered: boolean;
  /** The store can still claim a reeent launch seat, and the invitation is not closed (`canClaimLaunchSeat`). */
  launchSeatOpen: boolean;
}

/**
 * A store is established once a real customer rented from it: a real (not
 * test) reservation the store accepted (confirmed, ongoing or completed), or a
 * rental payment received. A request still pending, refused or cancelled is
 * not one; the home's counters (getStoreMetrics) already leave tests out.
 */
export function isEstablishedStore(metrics: {
  confirmedReservations: number;
  ongoingReservations: number;
  completedReservations: number;
  allTimeRevenue: number;
}): boolean {
  return (
    metrics.confirmedReservations + metrics.ongoingReservations + metrics.completedReservations >
      0 || metrics.allTimeRevenue > 0
  );
}

/**
 * Every card the store could see now, the most useful first. The home shows
 * the first two, or a featured one alone (`homeNextStepRow`); `planOffer` is
 * read from the billing service after the page,
 * so when it has no offer the next one in line takes its place.
 */
export function homeNextSteps(facts: HomeNextStepFacts): HomeNextStep[] {
  const steps: HomeNextStep[] = [];
  // reeent does not publish the store until Stripe can charge.
  if (facts.reeentAwaitsStripe) steps.push("reeentStripe");
  if (!facts.hasActiveProduct && !facts.established && !facts.firstProductOnRequestsCard) {
    steps.push("firstProduct");
  }
  if (
    facts.hasActiveProduct &&
    !facts.hasRealReservation &&
    !(facts.testReservationStatus && FINISHED_TEST_STATUSES.has(facts.testReservationStatus)) &&
    !facts.dismissedNoticeIds.includes(TEST_RESERVATION_NOTICE_ID)
  ) {
    steps.push("testReservation");
  }
  // Only a store that has paid commissions gets an offer: past its first customers.
  if (facts.canOfferPlan && facts.hasRealReservation) steps.push("planOffer");
  // Finding first customers and letting an assistant set the store up are
  // behind a store that rents already: the guide stays in the sidebar, the
  // assistant in Settings -> Integrations.
  if (facts.visibilityHasNextStep && !facts.established) steps.push("visibility");
  if (facts.agentAssistantOffered && !facts.established) steps.push("agentAssistant");
  if (facts.launchSeatOpen) steps.push("cohort");
  return steps;
}

/** How many next step cards the home shows at once, side by side. */
export const HOME_NEXT_STEP_COUNT = 2;

/**
 * The featured cards: each takes the whole row, nothing beside it, neither a
 * second card nor the "Nouveautés" tile. The test reservation is the first
 * thing a new store sees on its home and the step that matters most then.
 * Add a step here to feature it too.
 */
export const FEATURED_HOME_NEXT_STEPS: ReadonlySet<HomeNextStep> = new Set(["testReservation"]);

export const isFeaturedHomeNextStep = (step: HomeNextStep): boolean =>
  FEATURED_HOME_NEXT_STEPS.has(step);

/**
 * The cards the row shows out of candidates in order, two at most. A
 * featured card needs the row to itself: first in line, it shows alone;
 * behind another card, it waits its turn and the card before it shows alone
 * (the next candidates do not jump ahead of it).
 */
export function homeNextStepRow(candidates: readonly HomeNextStep[]): HomeNextStep[] {
  const [first, ...rest] = candidates;
  if (first === undefined) return [];
  if (isFeaturedHomeNextStep(first)) return [first];
  const row = [first];
  for (const step of rest) {
    if (row.length === HOME_NEXT_STEP_COUNT || isFeaturedHomeNextStep(step)) break;
    row.push(step);
  }
  return row;
}

/**
 * The cards to show, in order, and the one that takes the plan offer's place
 * when the plan offer turns out empty (null when no plan offer is shown). A
 * featured fallback only stands in for a plan offer shown alone.
 */
export function pickHomeNextSteps(facts: HomeNextStepFacts): {
  steps: HomeNextStep[];
  fallback: HomeNextStep | null;
} {
  const all = homeNextSteps(facts);
  const steps = homeNextStepRow(all);
  const next = all[steps.length] ?? null;
  const fallback =
    steps.includes("planOffer") && next && !(isFeaturedHomeNextStep(next) && steps.length > 1)
      ? next
      : null;
  return { steps, fallback };
}

/**
 * Whether the home may invite the store to claim a reeent launch seat: the
 * waiver is granted on a store's first reeent publication while seats remain,
 * so only a store that has never published there can still earn it. A store
 * from reeent has signed up there already (its Stripe card carries the offer),
 * and a member has nothing left to do: its badge stays in Settings → Sales
 * channels, never on the home.
 */
export function canClaimLaunchSeat(input: {
  billingEnabled: boolean;
  isFromReeent: boolean;
  hasLifetimeFeeWaiver: boolean;
  publishedOnReeent: boolean;
  remainingSeats: number;
  dismissedNoticeIds: readonly DismissibleNoticeId[];
}): boolean {
  return (
    input.billingEnabled &&
    !input.isFromReeent &&
    !input.hasLifetimeFeeWaiver &&
    !input.publishedOnReeent &&
    input.remainingSeats > 0 &&
    !input.dismissedNoticeIds.includes("reeent-cohort-seats")
  );
}
