import type { ReactNode } from "react";

import type { GetTestReservationOutput } from "@louez/api/contracts/test-reservations";
import type { VisibilityView } from "@louez/api/contracts/visibility";

import { TestReservationHomeCard } from "@/components/dashboard/test-reservation/test-reservation-home-card";
import { VisibilityHomeCard } from "@/components/dashboard/visibility/visibility-home-card";
import type { McpEndpoint } from "@/lib/agent-connections/mcp-endpoint";
import type { PaymentsSetupState } from "@/lib/dashboard/util.payments-setup";

import { AgentAssistantNotice } from "./agent-assistant-notice";
import { FirstProductCard } from "./first-product-card";
import { HomeNextStepViewed } from "./home-next-step-viewed";
import { HomeOfferFeatured } from "./home-offer-tile";
import { ReeentOfferBanner } from "./reeent-offer-banner";
import { ReeentPaymentsBanner } from "./reeent-payments-banner";
import { isFeaturedHomeNextStep, type HomeNextStep } from "./util.next-step";

export interface HomeNextStepCardProps {
  step: Exclude<HomeNextStep, "planOffer">;
  storeId: string;
  /** Where Stripe stands while online payment waits on it; null otherwise. */
  paymentsSetup: PaymentsSetupState | null;
  /** reeent's home, linked from its name in its tiles; null without a marketplace. */
  reeentUrl: string | null;
  /** Where an assistant connects, while the home still offers one; null otherwise. */
  assistant: McpEndpoint | null;
  testReservation: GetTestReservationOutput | null;
  visibility: VisibilityView | null;
  /** The reeent launch seats the store can still claim; null when not offered. */
  launchOfferSeats: number | null;
}

interface HomeNextStepCardOwnProps extends HomeNextStepCardProps {
  /**
   * The other cards shown beside this one. A card leaves out what its
   * neighbour offers in full: the first product card its assistant button
   * beside the assistant card, the visibility card its seats link beside the
   * reeent seats card.
   */
  besides?: readonly HomeNextStep[];
  /** False for the development preview (components/dev/home-card-preview-card.tsx): shown, never counted. */
  countShown?: boolean;
}

/**
 * Features the card it holds when its step is featured
 * (FEATURED_HOME_NEXT_STEPS): the card then takes the offers' row alone.
 */
export const HomeNextStepFeature = ({ step, children }: { step: HomeNextStep; children: ReactNode }) =>
  isFeaturedHomeNextStep(step) ? <HomeOfferFeatured>{children}</HomeOfferFeatured> : children;

/** One of the home's next step cards, counted as shown. */
export const HomeNextStepCard = ({
  step,
  besides = [],
  countShown = true,
  storeId,
  paymentsSetup,
  reeentUrl,
  assistant,
  testReservation,
  visibility,
  launchOfferSeats,
}: HomeNextStepCardOwnProps) => (
  <>
    {countShown && <HomeNextStepViewed step={step} />}
    {step === "reeentStripe" && paymentsSetup && (
      <ReeentPaymentsBanner state={paymentsSetup} reeentUrl={reeentUrl} />
    )}
    {step === "firstProduct" && (
      <FirstProductCard assistant={besides.includes("agentAssistant") ? null : assistant} />
    )}
    {step === "testReservation" && testReservation && (
      <TestReservationHomeCard initialState={testReservation} />
    )}
    {step === "visibility" && visibility && (
      <VisibilityHomeCard
        storeId={storeId}
        view={visibility}
        launchOfferSeats={besides.includes("cohort") ? null : launchOfferSeats}
        countShown={countShown}
      />
    )}
    {step === "agentAssistant" && assistant && <AgentAssistantNotice {...assistant} />}
    {step === "cohort" && launchOfferSeats !== null && (
      <ReeentOfferBanner remaining={launchOfferSeats} />
    )}
  </>
);
