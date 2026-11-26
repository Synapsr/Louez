import type { GetTestReservationOutput } from "@louez/api/contracts/test-reservations";
import type { VisibilityView } from "@louez/api/contracts/visibility";

import { TestReservationHomeCard } from "@/components/dashboard/test-reservation/test-reservation-home-card";
import { VisibilityHomeCard } from "@/components/dashboard/visibility/visibility-home-card";
import type { McpEndpoint } from "@/lib/agent-connections/mcp-endpoint";
import type { PaymentsSetupState } from "@/lib/dashboard/util.payments-setup";

import { AgentAssistantNotice } from "./agent-assistant-notice";
import { FirstProductCard } from "./first-product-card";
import { HomeNextStepViewed } from "./home-next-step-viewed";
import { ReeentOfferBanner } from "./reeent-offer-banner";
import { ReeentPaymentsBanner } from "./reeent-payments-banner";
import type { HomeNextStep } from "./util.next-step";

export interface HomeNextStepCardProps {
  step: Exclude<HomeNextStep, "planOffer">;
  storeId: string;
  /** Where Stripe stands while online payment waits on it; null otherwise. */
  paymentsSetup: PaymentsSetupState | null;
  /** reeent's home, linked from its name in its tiles; null without a marketplace. */
  reeentUrl: string | null;
  /**
   * The requests card walks the store to its first product (first-day path):
   * the first product step then only brings its secondary option, the AI
   * assistant, as its own tile.
   */
  firstDayPathShown: boolean;
  /** Where an assistant connects, while the home still offers one; null otherwise. */
  assistant: McpEndpoint | null;
  testReservation: GetTestReservationOutput | null;
  visibility: VisibilityView | null;
  /** The reeent launch seats the store can still claim; null when not offered. */
  launchOfferSeats: number | null;
}

/** One of the home's next step cards, counted as shown. */
export const HomeNextStepCard = ({
  step,
  storeId,
  paymentsSetup,
  reeentUrl,
  firstDayPathShown,
  assistant,
  testReservation,
  visibility,
  launchOfferSeats,
}: HomeNextStepCardProps) => (
  <>
    <HomeNextStepViewed step={step} />
    {step === "reeentStripe" && paymentsSetup && (
      <ReeentPaymentsBanner state={paymentsSetup} reeentUrl={reeentUrl} />
    )}
    {step === "firstProduct" &&
      (firstDayPathShown ? (
        assistant && <AgentAssistantNotice {...assistant} />
      ) : (
        <FirstProductCard assistant={assistant} />
      ))}
    {step === "testReservation" && testReservation && (
      <TestReservationHomeCard initialState={testReservation} />
    )}
    {step === "visibility" && visibility && (
      <VisibilityHomeCard storeId={storeId} view={visibility} launchOfferSeats={launchOfferSeats} />
    )}
    {step === "agentAssistant" && assistant && <AgentAssistantNotice {...assistant} />}
    {step === "cohort" && launchOfferSeats !== null && (
      <ReeentOfferBanner remaining={launchOfferSeats} />
    )}
  </>
);
