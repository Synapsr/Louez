"use client";

import {
  createContext,
  type ReactNode,
  type TransitionStartFunction,
  useContext,
  useTransition,
} from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

/**
 * The period filter sits in the header, the figures below: the filter starts
 * its navigations in the layout's transition, so the figures can say they are
 * being read again while the next page is on its way.
 */
const AnalyticsTransitionContext = createContext<{
  isPending: boolean;
  startTransition: TransitionStartFunction;
} | null>(null);

export const useAnalyticsTransition = () => useContext(AnalyticsTransitionContext);

interface AnalyticsLayoutContentProps {
  children: ReactNode;
  periodFilter: ReactNode;
}

export const AnalyticsLayoutContent = ({ children, periodFilter }: AnalyticsLayoutContentProps) => {
  const t = useTranslations("dashboard.analytics");
  const tNav = useTranslations("dashboard.navigation");
  const tVisibility = useTranslations("dashboard.visibility.ai");
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  // Like the assistant's pages, each page is titled by its own name (the
  // sidebar's) and says what it holds; the breadcrumb carries the section's.
  // The section holds three pages (main added the AI one) and sales is its
  // default one.
  const page = pathname.includes("/analytics/traffic")
    ? { title: tNav("analyticsTraffic"), description: t("trafficDescription") }
    : pathname.includes("/analytics/ai")
      ? { title: tNav("analyticsAi"), description: tVisibility("results.title") }
      : { title: tNav("analyticsSales"), description: t("salesDescription") };
  return (
    <AnalyticsTransitionContext.Provider value={{ isPending, startTransition }}>
      <div className="space-y-4 sm:space-y-6">
        {/* The period goes under the title when the page is too narrow for
            both (the assistant panel open beside it): squeezed side by side,
            the title was cut to « Ana… » and the description ran one word a
            line. */}
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4">
          <div className="min-w-0 space-y-1 sm:min-w-72 sm:flex-1">
            <h1 className="truncate text-xl font-bold tracking-tight sm:text-2xl">{page.title}</h1>
            <p className="text-muted-foreground text-sm sm:text-base">{page.description}</p>
          </div>
          {periodFilter}
        </div>

        {/* Dimmed, not replaced: the last figures stay readable until the new
          period's arrive. A container: the pages' columns follow the room they
          have, which the sidebar and the assistant panel change at any screen
          width (`@container/analytics`). */}
        <div
          aria-busy={isPending}
          className={cn(
            "@container/analytics transition-opacity duration-200",
            isPending && "pointer-events-none opacity-60",
          )}
        >
          {children}
        </div>
      </div>
    </AnalyticsTransitionContext.Provider>
  );
};
