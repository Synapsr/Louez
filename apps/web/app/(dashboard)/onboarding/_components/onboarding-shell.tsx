"use client";

import { useEffect } from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";

import { Button, Progress } from "@louez/ui";
import { ArrowLeftIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { useInstanceConfig } from "@/components/instance-provider";
import { LouezLockup } from "@/components/shared/louez-lockup";

import {
  onboardingAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";

import { OnboardingPreviewProvider, type OnboardingPreviewState } from "../_lib/preview-context";
import { ReeentIntroProvider, type ReeentIntroSeed } from "../_lib/reeent-intro-context";
import { type OnboardingStep, getOnboardingStepIndex } from "../_lib/steps";
import { OnboardingStepsProvider } from "../_lib/steps-context";
import { FounderNotePanel } from "./founder-note-panel";
import { OnboardingSceneBackdrop } from "./onboarding-scene-backdrop";
import { PaymentModePanel } from "./payment-mode-panel";
import { ReeentIntroPanel } from "./reeent-intro-panel";
import { StepTransition } from "./step-transition";
import { StorefrontPreview } from "./storefront-preview";

export function OnboardingShell({
  children,
  steps,
  initialPreview,
  isPlatformAdmin,
  fromReeent,
  reeentIntro,
}: {
  children: React.ReactNode;
  steps: OnboardingStep[];
  initialPreview?: Partial<OnboardingPreviewState>;
  isPlatformAdmin: boolean;
  /** Loueurs reeent sent over: some steps drop the choices reeent forbids. */
  fromReeent: boolean;
  /** Only set for people reeent sent over, the only ones who get that step. */
  reeentIntro: ReeentIntroSeed | null;
}) {
  const pathname = usePathname();
  const t = useTranslations("onboarding");
  // The platform admin area is billing only (app/admin): absent when billing is off.
  const { billingEnabled } = useInstanceConfig();
  const tAccount = useTranslations("dashboard.settings.accountSettings");
  const posthog = usePostHog();
  const stepIndex = getOnboardingStepIndex(steps, pathname);
  const currentStepIndex = stepIndex < 0 ? 0 : stepIndex;

  useEffect(() => {
    if (stepIndex < 0) return;
    const step = steps[stepIndex];

    posthog.capture(productAnalyticsEvents.onboardingStepViewed, {
      ...onboardingAnalyticsBaseProperties,
      step: step.key,
      step_index: stepIndex,
      steps_total: steps.length,
      // The user-level steps are conditional: keep the flow shape on every
      // event so funnels can compare short and long variants.
      includes_profile_step: steps.some((s) => s.key === "profile"),
      includes_source_step: steps.some((s) => s.key === "source"),
      includes_reeent_step: steps.some((s) => s.key === "reeent"),
    });
  }, [posthog, stepIndex, steps]);
  const isReeentStep = pathname === "/onboarding/reeent";
  const isProfileStep = pathname === "/onboarding/profile";
  const isStripeStep = pathname === "/onboarding/stripe";
  const isSourceStep = pathname === "/onboarding/source";

  // Steps that explain themselves in words replace the preview with a readable
  // panel; everything else keeps the live preview bleeding off the right edge.
  const sidePanel = isStripeStep ? (
    <PaymentModePanel fromReeent={fromReeent} />
  ) : isSourceStep ? (
    <FounderNotePanel />
  ) : isReeentStep ? (
    <ReeentIntroPanel />
  ) : null;
  const sidePanelKind = isStripeStep
    ? "payment"
    : isSourceStep
      ? "founder-note"
      : isReeentStep
        ? "reeent"
        : isProfileStep
          ? "none"
          : "storefront-preview";
  // The profile step has nothing to show yet: the form stands alone, and the
  // right column opens on the store step, when the storefront starts to exist.
  const hasSideColumn = !isProfileStep;

  const shell = (
    <OnboardingStepsProvider steps={steps}>
      <OnboardingPreviewProvider initial={initialPreview}>
        <div className="dashboard bg-background flex min-h-svh">
          {/* Left: form column */}
          <div className="flex w-full flex-col lg:flex-1">
            <header className="flex items-center justify-between gap-xl px-xxl pt-[calc(var(--space-xxl)*4/3)] lg:px-[calc(var(--space-xxl)*2)]">
              <LouezLockup />
              {isPlatformAdmin && billingEnabled && (
                <Button variant="ghost" size="sm" render={<Link href="/admin" />}>
                  <ArrowLeftIcon className="size-4" />
                  {tAccount("administration")}
                </Button>
              )}
            </header>

            <main className="flex flex-1 flex-col justify-center px-xxl py-[calc(var(--space-xxl)*5/3)] lg:px-[calc(var(--space-xxl)*2)]">
              <div className="mx-auto w-full max-w-md">
                {/* One segment per step, filled up to the step reached. */}
                <Progress
                  aria-label={t("welcome.description")}
                  segments={steps.length}
                  size="xs"
                  value={currentStepIndex + 1}
                  className="mb-[calc(var(--space-xxl)*5/3)]"
                />

                <StepTransition stepKey={pathname} stepIndex={currentStepIndex}>
                  {children}
                </StepTransition>
              </div>
            </main>

            {/* Account deletion stays reachable before any store exists: the
                dashboard's account page needs one, this page does not. */}
            <footer className="flex flex-wrap items-center justify-between gap-m px-xxl pb-[calc(var(--space-xxl)*4/3)] lg:px-[calc(var(--space-xxl)*2)]">
              <p className="text-muted-foreground text-body-s">
                © Louez {new Date().getFullYear()}
              </p>
              <Link
                href="/account/delete"
                className="text-muted-foreground text-body-s underline underline-offset-4"
              >
                {tAccount("deleteAccount")}
              </Link>
            </footer>
          </div>

          {/* Right: live preview, bleeds off the right edge like the moodboard.
            Steps that need words swap it for a readable panel instead. */}
          <aside
            aria-hidden={!hasSideColumn}
            className={cn(
              "relative hidden min-w-0 grow basis-0 items-center overflow-hidden",
              "edge-l-s",
              "bg-background ease-lagon transition-[flex-grow,border-color] duration-700",
              "motion-reduce:transition-none lg:flex",
              !hasSideColumn && "grow-0 border-l-transparent",
            )}
          >
            <OnboardingSceneBackdrop shown={!sidePanel && hasSideColumn} />
            {/* Fades only when the panel itself changes: the storefront preview
                stays put from the store step to the branding step. */}
            <StepTransition
              stepKey={sidePanelKind}
              stepIndex={currentStepIndex}
              slide={false}
              className={
                sidePanel
                  ? "relative mx-auto max-h-full w-full max-w-md overflow-y-auto px-[calc(var(--space-xxl)*5/3)] py-[calc(var(--space-xxl)*5/3)]"
                  : "relative w-216 shrink-0 pl-[calc(var(--space-xxl)*5/3)] xl:pl-[calc(var(--space-xxl)*8/3)]"
              }
            >
              {sidePanel ?? (hasSideColumn ? <StorefrontPreview /> : null)}
            </StepTransition>
          </aside>
        </div>
      </OnboardingPreviewProvider>
    </OnboardingStepsProvider>
  );

  return reeentIntro ? <ReeentIntroProvider {...reeentIntro}>{shell}</ReeentIntroProvider> : shell;
}
