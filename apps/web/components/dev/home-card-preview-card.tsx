import { Fragment } from "react";

import { getLocale } from "next-intl/server";

import type { PlanOfferView } from "@louez/api/contracts/billing";
import type { GetTestReservationOutput } from "@louez/api/contracts/test-reservations";
import type { VisibilityView } from "@louez/api/contracts/visibility";

import { planOfferCardProps } from "@/components/dashboard/home/plan-offer-section";
import {
  HomeNextStepCard,
  HomeNextStepFeature,
  type HomeNextStepCardProps,
} from "@/components/dashboard/home/home-next-step-card";
import { HomeOfferStillSky } from "@/components/dashboard/home/home-offer-tile";
import { PlanOfferCard } from "@/components/dashboard/home/plan-offer-card";
import {
  homeNextStepRow,
  type HomeNextStep,
} from "@/components/dashboard/home/util.next-step";
import { nextVisibilityStep } from "@/components/dashboard/visibility/util.visibility-steps";
import { getMcpEndpoint } from "@/lib/agent-connections/mcp-endpoint";

import type { HomeCardPreview } from "./home-card-preview";

// Stand-ins for what an established store does not load. Nothing here is written anywhere.

const STUB_TEST_RESERVATION: GetTestReservationOutput = {
  reservation: null,
  inspectionsEnabled: false,
  hasDepartureInspection: false,
  hasReturnInspection: false,
  hasMarketplaceChannel: false,
};

const STUB_VISIBILITY: VisibilityView = {
  steps: [
    { key: "share_contacts", status: "todo", decidedAt: null },
    { key: "qr_poster", status: "todo", decidedAt: null },
    { key: "google_business", status: "todo", decidedAt: null },
  ],
  visits: { total: 0, bySource: [] },
};

const STUB_LAUNCH_SEATS = 12;

/** Last month's Pro offer, with figures that add up (paid − price with VAT = savings). */
const stubPlanOffer = (): PlanOfferView => {
  const now = new Date();
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return {
    plan: "pro",
    source: "service",
    period: "previous",
    month: `${last.getUTCFullYear()}-${String(last.getUTCMonth() + 1).padStart(2, "0")}`,
    currency: "EUR",
    paidMinor: 7280,
    planPriceMinor: 3900,
    vatRateBps: 2000,
    thresholdMinor: 4680,
    savingsMinor: 2600,
  };
};

/** The plan offer as PlanOfferSection writes it, from the stand-in, never counted as shown. */
const PreviewPlanOffer = async () => {
  const offer = stubPlanOffer();
  const locale = await getLocale();
  return <PlanOfferCard {...planOfferCardProps(offer, locale)} countShown={false} />;
};

export interface HomeCardPreviewCardsProps extends Omit<HomeNextStepCardProps, "step"> {
  previews: HomeCardPreview[];
  /** reeent launch seats still open, when the home could read them. */
  launchCohortRemaining: number | null;
}

/** A preview that draws a card (not `aucune`). */
type ShownPreview = HomeCardPreview & { step: HomeNextStep };

/**
 * Development only: the next step cards `?carte=` asks for (home-card-preview.ts), in order and
 * side by side as the home shows them: the first one's sky moves, the second holds its still. A
 * featured card shows alone, as on the home (`homeNextStepRow`): first, the second waits; second,
 * it waits itself.
 */
export const HomeCardPreviewCards = ({ previews, ...props }: HomeCardPreviewCardsProps) => {
  // `aucune` draws nothing: left out first, so the first card drawn keeps the moving sky.
  const asked = previews.filter((preview): preview is ShownPreview => preview.step !== null);
  const shown = asked.slice(0, homeNextStepRow(asked.map(({ step }) => step)).length);
  return shown.map((preview, index) => {
    const card = (
      <HomeNextStepFeature step={preview.step}>
        <HomeCardPreviewCard
          preview={preview}
          besides={shown.filter((_, other) => other !== index).map(({ step }) => step)}
          {...props}
        />
      </HomeNextStepFeature>
    );
    return index === 0 ? (
      <Fragment key={index}>{card}</Fragment>
    ) : (
      <HomeOfferStillSky key={index}>{card}</HomeOfferStillSky>
    );
  });
};

/** One forced card, fed with the page's real data where it loaded and a stand-in otherwise. */
const HomeCardPreviewCard = ({
  preview,
  besides,
  launchCohortRemaining,
  ...props
}: Omit<HomeCardPreviewCardsProps, "previews"> & {
  preview: ShownPreview;
  /** The other cards forced beside this one. */
  besides: HomeNextStep[];
}) => {
  const { step } = preview;
  if (step === "planOffer") return <PreviewPlanOffer />;

  const assistant = props.assistant ?? getMcpEndpoint();
  const visibility =
    props.visibility && nextVisibilityStep(props.visibility.steps)
      ? props.visibility
      : STUB_VISIBILITY;
  return (
    <HomeNextStepCard
      {...props}
      step={step}
      besides={besides}
      countShown={false}
      paymentsSetup={preview.paymentsSetup ?? props.paymentsSetup}
      assistant={assistant}
      testReservation={props.testReservation ?? STUB_TEST_RESERVATION}
      visibility={visibility}
      // Other cards keep the real value: the visibility card mentions the seats only when offered.
      launchOfferSeats={
        step === "cohort"
          ? (props.launchOfferSeats ??
            (launchCohortRemaining && launchCohortRemaining > 0
              ? launchCohortRemaining
              : STUB_LAUNCH_SEATS))
          : props.launchOfferSeats
      }
    />
  );
};
