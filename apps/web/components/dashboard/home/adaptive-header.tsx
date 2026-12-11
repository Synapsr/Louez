"use client";

import Link from "next/link";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { ProductGlassIcon, ReservationsGlassIcon, WhatsNewGlassIcon } from "@louez/ui/icons/glass";

import { GlassIllustration } from "@/components/dashboard/shared/glass-illustration";

import type { StoreMetrics, StoreState } from "./home-types";
import { OPEN_SETUP_CHECKLIST_EVENT } from "@/components/dashboard/setup/sidebar-setup-checklist";

interface AdaptiveHeaderProps {
  firstName: string;
  onNavigate?: () => void;
  actionHref?: string;
  timeOfDay: "morning" | "afternoon" | "evening";
  storeState: StoreState;
  metrics: StoreMetrics;
}

export const AdaptiveHeader = ({
  firstName,
  onNavigate,
  actionHref,
  timeOfDay,
  storeState,
  metrics,
}: AdaptiveHeaderProps) => {
  const t = useTranslations("dashboard.home");

  const greeting = firstName
    ? t(`header.greeting.${timeOfDay}`, { name: firstName })
    : t(`header.greeting.${timeOfDay}Anonymous`);

  const getSubtitle = () => {
    if (storeState === "virgin") {
      return t("header.subtitle.virgin");
    }

    if (storeState === "building") {
      return t("header.subtitle.building", { count: metrics.activeProductCount });
    }

    if (metrics.pendingReservations > 0) {
      return t("header.subtitle.pending", { count: metrics.pendingReservations });
    }

    const todayOperations = metrics.todaysDepartures + metrics.todaysReturns;
    if (todayOperations > 0) {
      return t("header.subtitle.operations", { count: todayOperations });
    }

    return t("header.subtitle.calm");
  };

  const getPrimaryCTA = () => {
    // An empty store's first action is the next step card (first-product-card.tsx).
    if (metrics.pendingReservations > 0) {
      return (
        <Button
          className="w-full sm:w-auto"
          render={
            <Link
              href={actionHref ?? "/dashboard/reservations?status=pending"}
              onClick={
                onNavigate
                  ? (event) => {
                      event.preventDefault();
                      onNavigate();
                    }
                  : undefined
              }
            />
          }
        >
          {t("header.cta.handleRequests", { count: metrics.pendingReservations })}
          <ArrowRight />
        </Button>
      );
    }

    return null;
  };

  const primaryCTA = getPrimaryCTA();

  // A store that is still being set up gets a welcome panel instead of a plain
  // title: the first screen after onboarding must say "you are home, here is
  // what comes next", not show a row of zeros.
  if (storeState === "virgin" || storeState === "building") {
    return (
      <section className="animate-enter relative flex flex-col gap-xxl overflow-hidden corner-xl from-neutral-3 dark:from-white/6 via-background to-ecume-soft bg-linear-to-br p-xxl shadow-card sm:flex-row sm:items-center sm:p-[calc(var(--space-xxl)*4/3)]">
        <div className="relative flex min-w-0 flex-1 flex-col gap-l">
          <h1 className="text-body-xxl font-heavy text-balance sm:text-display-xs">{greeting}</h1>
          <p className="text-muted-foreground max-w-xl text-body-m sm:text-body-l">
            {getSubtitle()}
          </p>
          <div className="mt-m flex flex-col gap-m sm:flex-row sm:items-center">
            {primaryCTA}
            <Button
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => window.dispatchEvent(new Event(OPEN_SETUP_CHECKLIST_EVENT))}
            >
              {t("header.cta.openSetup")}
            </Button>
          </div>
        </div>
        <GlassIllustration
          main={ReservationsGlassIcon}
          companions={[ProductGlassIcon, WhatsNewGlassIcon]}
          className="mx-auto max-sm:hidden sm:mx-zero"
        />
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-l sm:flex-row sm:items-center sm:justify-between sm:gap-xl">
      <div className="min-w-0 space-y-xs">
        <h1 className="truncate text-body-xl font-heavy sm:text-body-xxl">{greeting}</h1>
        <p className="text-muted-foreground text-body-m sm:text-body-l">{getSubtitle()}</p>
      </div>
      {primaryCTA && <div className="shrink-0">{primaryCTA}</div>}
    </div>
  );
};
