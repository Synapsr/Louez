"use client";

import type { ReactNode } from "react";

import Link from "next/link";

import { ArrowRight, Check, ChevronRight, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import { ProductSolidIcon } from "@louez/ui/icons";
import { ReservationsGlassIcon } from "@louez/ui/icons/glass";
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
import { HomeRowTile } from "./home-row-tile";
import { ShareStoreActions } from "./share-store-actions";
import { useStartStripeOnboarding } from "./use-start-stripe-onboarding";

const PAYMENTS_SETTINGS_HREF = "/dashboard/settings/payments";

interface FirstDayPathProps {
  path: FirstDayPathData;
  storeSlug: string;
  storeName: string;
  /** A banner above already asks for something first: this button steps down. */
  hasPriorityAction: boolean;
  /** Where Stripe stands, for a store that chose online payment. */
  paymentsSetup: PaymentsSetupState | null;
  isFromReeent: boolean;
}

/**
 * The steps that lead a new store to its first request, in the card that will
 * hold them: a published product, how it gets paid, then sharing the store.
 *
 * Every step keeps a way to its page, whatever its state: the current one
 * leads with the main action, a step ahead can be started out of order, and a
 * step done can be revisited — a payment choice changed, products managed.
 * While Stripe checks the account, its step says so and the path moves on.
 */
export const FirstDayPath = ({
  path,
  storeSlug,
  storeName,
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
        icon={ReservationsGlassIcon}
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

  const stripeLabel =
    paymentsSetup === "resume"
      ? tOnboarding("panel.payment.resumeNow")
      : t("path.steps.payments.start");

  const stepAction = (key: FirstDayStepKey, state: FirstDayStepState): ReactNode => {
    if (key === "product") {
      if (state === "current") {
        return (
          <Button size="sm" variant={mainVariant} render={<Link href="/dashboard/products/new" />}>
            <ProductSolidIcon />
            {t("header.cta.addFirstProduct")}
          </Button>
        );
      }
      // Ahead: the whole row leads to its page — a link would repeat the title.
      return state === "done"
        ? stepLink("/dashboard/products", t("path.steps.product.manage"))
        : null;
    }

    if (key === "payments") {
      if (!canManage) return null;
      if (path.paymentsMode === "request") {
        return stepLink(PAYMENTS_SETTINGS_HREF, t("path.steps.payments.switchToOnline"));
      }
      if (state === "current") {
        return (
          <Button
            size="sm"
            variant={mainVariant}
            onClick={stripe.start}
            isPending={stripe.isPending}
          >
            {stripeLabel}
          </Button>
        );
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

    if (state === "current") {
      return <ShareStoreActions storeSlug={storeSlug} storeName={storeName} />;
    }
    return stepLink(getAbsoluteUrl(), t("setup.viewStore"), true);
  };

  // A step ahead whose action would only repeat its title opens as a whole row.
  const rowHref = (key: FirstDayStepKey, state: FirstDayStepState) =>
    key === "product" && state === "upcoming" ? "/dashboard/products/new" : null;

  /**
   * The step's tile, as the card's other rows: green ticked when done, the
   * warning-tone ring when started and not finished (Stripe's form left, or Stripe
   * checking), the number in blue for the step to do and in grey for the next.
   */
  const stepTile = (key: FirstDayStepKey, state: FirstDayStepState, index: number) => {
    if (state === "done") {
      return (
        <HomeRowTile tone="success">
          <Check className="size-4.5" strokeWidth={2.6} />
        </HomeRowTile>
      );
    }
    const started =
      key === "payments" && paymentsSetup !== null && paymentsSetup !== "start";
    if (started) {
      return (
        <HomeRowTile tone="unfinished">
          <SetupProgressRing
            progress={PAYMENTS_SETUP_PROGRESS[paymentsSetup]}
            tone="unfinished"
            className="size-5.5"
          />
        </HomeRowTile>
      );
    }
    return <HomeRowTile tone={state === "current" ? "primary" : "muted"}>{index + 1}</HomeRowTile>;
  };

  return (
    // The card's header carries the path's title and progress.
    <div className="flex flex-col pt-s">
      {/* Drawn like the onboarding's steps: tiles joined by a line, no boxes. */}
      <ol>
        {path.steps.map((step, index) => {
          const done = step.state === "done";
          const current = step.state === "current";
          const waiting = step.state === "waiting";
          const text = stepText(step.key, step.state);
          const action = stepAction(step.key, step.state);
          const href = rowHref(step.key, step.state);
          const content = (
            <>
              {stepTile(step.key, step.state, index)}
              <div className="flex min-w-0 flex-1 flex-col gap-xs pt-px">
                <p
                  className={cn(
                    "flex flex-wrap items-center gap-m text-body-m font-heavy",
                    done && "text-muted-foreground",
                  )}
                >
                  {stepTitle(step.key, step.state)}
                  {waiting && (
                    <Badge variant="pending">
                      {t("path.steps.payments.verifyingBadge")}
                    </Badge>
                  )}
                </p>
                {text && (
                  <p className="text-muted-foreground text-body-m text-pretty">
                    {text}
                  </p>
                )}
                {action && <div className="mt-s flex flex-wrap gap-m">{action}</div>}
              </div>
            </>
          );
          return (
            <li
              key={step.key}
              aria-current={current ? "step" : undefined}
              className="relative pb-xxl last:pb-zero"
            >
              {index < path.steps.length - 1 && (
                <span
                  aria-hidden
                  className={cn(
                    "absolute start-[19px] top-[46px] bottom-1.5 w-0.5 corner-full",
                    done ? "bg-success/35" : "bg-border",
                  )}
                />
              )}
              {href ? (
                <Link
                  href={href}
                  className="group hover:bg-muted focus-visible:ring-ring -m-s flex gap-xl corner-l p-s transition-colors focus-visible:ring-2 focus-visible:outline-none"
                >
                  {content}
                  <ChevronRight className="text-muted-foreground/60 group-hover:text-muted-foreground size-4 shrink-0 self-center transition-transform group-hover:translate-x-0.5" />
                </Link>
              ) : (
                <div className="flex gap-xl">{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
};
