import { Fragment, Suspense, type ReactNode } from "react";

import {
  HomeNextStepCard,
  HomeNextStepFeature,
  type HomeNextStepCardProps,
} from "./home-next-step-card";
import { HomeOfferStillSky } from "./home-offer-tile";
import { PlanOfferSection } from "./plan-offer-section";
import type { HomeNextStep as HomeNextStepKind } from "./util.next-step";

export interface HomeNextStepProps extends Omit<HomeNextStepCardProps, "step"> {
  /** The cards to show and, when the plan offer is one, the one in its place without an offer. */
  choice: { steps: HomeNextStepKind[]; fallback: HomeNextStepKind | null };
}

/**
 * The home's next step cards (docs/product/accueil-prochaine-etape.md), as
 * `pickHomeNextSteps` chose them, side by side, a featured one alone across
 * the row. The plan offer streams in from the billing service; without an
 * offer its fallback takes its place.
 */
export const HomeNextStep = ({ choice, ...props }: HomeNextStepProps) => {
  const { steps, fallback } = choice;
  // What else shows beside a card: the fallback stands where the plan offer was.
  const besides = (step: HomeNextStepKind) => steps.filter((other) => other !== step);
  const card = (step: HomeNextStepKind): ReactNode =>
    step === "planOffer" ? (
      <Suspense fallback={null}>
        <PlanOfferSection
          fallback={
            fallback &&
            fallback !== "planOffer" && (
              <HomeNextStepFeature step={fallback}>
                <HomeNextStepCard step={fallback} besides={besides("planOffer")} {...props} />
              </HomeNextStepFeature>
            )
          }
        />
      </Suspense>
    ) : (
      <HomeNextStepCard step={step} besides={besides(step)} {...props} />
    );
  return steps.map((step, index) => {
    const slot = <HomeNextStepFeature step={step}>{card(step)}</HomeNextStepFeature>;
    // One sky moves per view: the first card's.
    return index === 0 ? (
      <Fragment key={step}>{slot}</Fragment>
    ) : (
      <HomeOfferStillSky key={step}>{slot}</HomeOfferStillSky>
    );
  });
};
