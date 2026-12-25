"use client";

import type { ReactNode } from "react";

import Link from "next/link";

import { ArrowRight, Check, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import {
  EmptyIllustration,
  type EmptyIllustrationVariant,
} from "@louez/ui/components/empty-illustration";
import { StepMarker } from "@louez/ui/components/step-marker";
import { cn } from "@louez/utils";

import { SetupProgressRing } from "@/components/dashboard/setup/setup-progress-ring";
import { useStoreHasPermission } from "@/contexts/store-context";
import { useStorefrontUrl } from "@/hooks/use-storefront-url";
import type {
  FirstDayPath as FirstDayPathData,
  FirstDayStepKey,
  FirstDayStepState,
} from "@/lib/dashboard/util.first-day-path";
import {
  PAYMENTS_SETUP_PROGRESS,
  type PaymentsSetupState,
} from "@/lib/dashboard/util.payments-setup";

import { HomeEmptyState } from "./home-empty-state";
import { ShareStoreLink } from "./share-store-link";
import { useStartStripeOnboarding } from "./use-start-stripe-onboarding";

const PAYMENTS_SETTINGS_HREF = "/dashboard/settings/payments";

/** The drawing over the step to do. */
const STEP_DRAWING: Record<FirstDayStepKey, EmptyIllustrationVariant> = {
  product: "product",
  payments: "payment",
  share: "share",
};

interface FirstDayPathProps {
  path: FirstDayPathData;
  storeSlug: string;
  /** A banner above already asks for something first: this button steps down. */
  hasPriorityAction: boolean;
  /** Where its service stands, for a store that chose online payment. */
  paymentsSetup: PaymentsSetupState | null;
  isFromReeent: boolean;
}

/**
 * The steps that lead a new store to its first request, in the card that will
 * hold them: a published product, how it gets paid, then sharing the store.
 *
 * The step to do takes the card, in large; every other step keeps a way to its
 * page on its line below: a step ahead can be started out of order, and a step
 * done can be revisited — a payment choice changed, products managed. While
 * Stripe checks the account, its step says so and the path moves on.
 */
export const FirstDayPath = ({
  path,
  storeSlug,
  hasPriorityAction,
  paymentsSetup,
  isFromReeent,
}: FirstDayPathProps) => {
  const t = useTranslations("dashboard.home");
  const tOnboarding = useTranslations("onboarding.stripe");
  const canManage = useStoreHasPermission("manage_settings");
  const stripe = useStartStripeOnboarding();
  const { getAbsoluteUrl } = useStorefrontUrl(storeSlug);
  const mainVariant = hasPriorityAction ? "outline" : "default";

  if (path.current === null) {
    return (
      <HomeEmptyState
        illustration="requests"
        title={t("path.readyTitle")}
        description={t("path.readyText")}
      />
    );
  }

  const stepTitle = (key: FirstDayStepKey, state: FirstDayStepState) =>
    key === "payments" && (state === "done" || path.paymentsMode === "request")
      ? t("path.steps.payments.modeTitle")
      : t(`path.steps.${key}.title`);

  const stepText = (key: FirstDayStepKey, state: FirstDayStepState) => {
    if (key !== "payments") return state === "done" ? null : t(`path.steps.${key}.text`);
    // The onboarding's own words for the mode the store chose.
    if (path.paymentsMode === "request") {
      return `${tOnboarding("requestMode")} — ${tOnboarding("requestModeDescription")}`;
    }
    if (state === "done") return `${tOnboarding("paymentMode")} — ${t("path.steps.payments.done")}`;
    if (state === "waiting") return t("path.steps.payments.verifyingText");
    // One line says where Stripe stands: no account yet, or the identity left to verify.
    if (paymentsSetup === "resume") return t("path.steps.payments.resumeText");
    if (isFromReeent) return t("setup.descriptions.connectStripeReeent");
    return tOnboarding("paymentModeDescription");
  };

  /**
   * Every step's action sits in the same place, under its text: the current
   * step's as small buttons, the others' as a plain link to their page.
   */
  const linkClassName =
    "text-primary-ink inline-flex w-fit items-center gap-xs text-body-m font-heavy hover:underline focus-visible:ring-ring corner-s focus-visible:ring-2 focus-visible:outline-none";

  const stepLink = (href: string, label: string, external = false) =>
    external ? (
      <a href={href} target="_blank" rel="noreferrer" className={linkClassName}>
        {label}
        <ExternalLink className="size-3" />
      </a>
    ) : (
      <Link href={href} className={linkClassName}>
        {label}
        <ArrowRight className="size-3" />
      </Link>
    );

  /** The payment settings, where a store in request mode switches when it can. */
  const requestSettingsLink = () =>
    stepLink(
      PAYMENTS_SETTINGS_HREF,
      path.canPayOnline
        ? t("path.steps.payments.switchToOnline")
        : t("reeentStripe.paymentSettings"),
    );

  const stripeLabel =
    paymentsSetup === "resume"
      ? tOnboarding("panel.payment.resumeNow")
      : t("paymentsStatus.startAction");

  /** The step to do's action, put forward: large, under its words. */
  const heroAction = (key: FirstDayStepKey): ReactNode => {
    if (key === "product") {
      return (
        <Button size="lg" variant={mainVariant} render={<Link href="/dashboard/products/new" />}>
          {t("header.cta.addFirstProduct")}
        </Button>
      );
    }
    if (key === "payments") {
      if (!canManage) return null;
      if (path.paymentsMode === "request") {
        return requestSettingsLink();
      }
      if (paymentsSetup === "choose") {
        return (
          <Button size="lg" variant={mainVariant} render={<Link href={PAYMENTS_SETTINGS_HREF} />}>
            {t("paymentsStatus.startAction")}
          </Button>
        );
      }
      return (
        <Button size="lg" variant={mainVariant} onClick={stripe.start} isPending={stripe.isPending}>
          {stripeLabel}
        </Button>
      );
    }
    return <ShareStoreLink />;
  };

  /**
   * Another step's way to its page, at the end of its line: a step done can be
   * revisited (products managed, the payment choice changed), a step ahead
   * started out of order.
   */
  const rowLink = (key: FirstDayStepKey, state: FirstDayStepState): ReactNode => {
    if (key === "product") {
      return state === "done"
        ? stepLink("/dashboard/products", t("path.steps.product.manage"))
        : stepLink("/dashboard/products/new", t("header.cta.addFirstProduct"));
    }
    if (key === "payments") {
      if (!canManage) return null;
      if (path.paymentsMode === "request") {
        return requestSettingsLink();
      }
      if (state === "upcoming" && paymentsSetup === "choose") {
        return stepLink(PAYMENTS_SETTINGS_HREF, t("paymentsStatus.startAction"));
      }
      if (state === "upcoming") {
        return (
          <button
            type="button"
            onClick={stripe.start}
            disabled={stripe.isPending}
            className={cn(linkClassName, "disabled:opacity-60")}
          >
            {stripeLabel}
            <ArrowRight className="size-3" />
          </button>
        );
      }
      // Done, or Stripe checking: the settings page shows where it stands.
      return stepLink(PAYMENTS_SETTINGS_HREF, t("reeentStripe.paymentSettings"));
    }
    return stepLink(getAbsoluteUrl(), t("setup.viewStore"), true);
  };

  /** Another step's line: what was done says what it set up; a step ahead keeps its title. */
  const rowLabel = (key: FirstDayStepKey, state: FirstDayStepState) => {
    if (state !== "done") return stepTitle(key, state);
    if (key === "product") return t("path.steps.product.doneTitle");
    if (key === "payments") {
      return path.paymentsMode === "request"
        ? t("path.steps.payments.requestTitle")
        : t("path.steps.payments.done");
    }
    return stepTitle(key, state);
  };

  /**
   * Another step's marker: ticked green when done, the warning-tone ring when
   * started and not finished (Stripe's form left, or Stripe checking), its
   * number in grey when ahead.
   */
  const rowMarker = (key: FirstDayStepKey, state: FirstDayStepState, index: number) => {
    if (state === "done") {
      return (
        <span className="bg-success text-success-foreground grid size-5 shrink-0 place-items-center corner-full">
          <Check className="size-3" strokeWidth={3} />
        </span>
      );
    }
    const started = key === "payments" && paymentsSetup !== null && paymentsSetup !== "start";
    if (started) {
      return (
        <SetupProgressRing
          progress={PAYMENTS_SETUP_PROGRESS[paymentsSetup]}
          tone="unfinished"
          className="size-5 shrink-0"
        />
      );
    }
    return (
      <StepMarker aria-hidden size="sm" state="upcoming" className="shrink-0">
        {index + 1}
      </StepMarker>
    );
  };

  const currentIndex = path.steps.findIndex((step) => step.key === path.current);
  const current = path.steps[currentIndex];
  const currentText = stepText(current.key, current.state);

  return (
    // The card's header carries the path's title and progress. The step to do
    // takes the card's height, centred, under the empty states' drawing; the other steps hold two quiet lines at its foot.
    <div className="flex min-h-full flex-1 flex-col">
      <div
        aria-current="step"
        className="flex flex-1 flex-col items-center justify-center py-xl text-center"
      >
        {/* Each step its own drawing, in the empty states' language. */}
        <EmptyIllustration
          key={current.key}
          variant={STEP_DRAWING[current.key]}
          className="animate-enter"
        />
        <p className="text-info-ink mt-l text-body-s font-heavy tracking-wide uppercase">
          {t("path.stepOf", { current: currentIndex + 1, total: path.steps.length })}
        </p>
        <h3 className="mt-xs text-body-xl font-heavy text-balance">
          {stepTitle(current.key, current.state)}
        </h3>
        {currentText && (
          <p className="text-muted-foreground mt-xs max-w-sm text-body-m text-pretty">
            {currentText}
          </p>
        )}
        <div className="mt-xl flex w-full max-w-md justify-center">{heroAction(current.key)}</div>
      </div>

      <ol className="edge-t-s mt-xl flex flex-col pt-s">
        {path.steps.map((step, index) =>
          step.key === current.key ? null : (
            <li key={step.key} className="flex items-center gap-m py-s">
              {rowMarker(step.key, step.state, index)}
              <span
                className={cn(
                  "flex min-w-0 flex-1 flex-wrap items-center gap-x-m gap-y-xxs text-body-m",
                  step.state === "upcoming" && "text-muted-foreground",
                )}
              >
                {rowLabel(step.key, step.state)}
                {step.state === "waiting" && (
                  <Badge variant="pending">{t("path.steps.payments.verifyingBadge")}</Badge>
                )}
              </span>
              <span className="shrink-0">{rowLink(step.key, step.state)}</span>
            </li>
          ),
        )}
      </ol>
    </div>
  );
};
