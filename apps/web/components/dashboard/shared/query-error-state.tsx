"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";

interface QueryErrorStateProps {
  /** Loads again (a query's `refetch`). */
  onRetry: () => void;
  isRetrying?: boolean;
  /** `inline`: a band inside a card or panel; `page`: centred, in place of a list. */
  variant?: "page" | "inline";
  className?: string;
}

/**
 * A list or a panel that could not load says so, with « Réessayer », instead
 * of showing an empty state that reads as "nothing here". Check for it before
 * any empty state.
 */
export function QueryErrorState({
  onRetry,
  isRetrying = false,
  variant = "page",
  className,
}: QueryErrorStateProps) {
  const t = useTranslations("errors");

  if (variant === "inline") {
    return (
      <div
        role="alert"
        className={cn(
          "bg-destructive/6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg px-4 py-3",
          className,
        )}
      >
        <p className="text-sm">{t("pageLoadError")}</p>
        <Button variant="outline" size="sm" isPending={isRetrying} onClick={onRetry}>
          <RefreshCw />
          {t("tryAgain")}
        </Button>
      </div>
    );
  }

  return (
    <section
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-4 px-4 py-12 text-center sm:py-16",
        className,
      )}
    >
      <DashboardIconTile icon={AlertTriangle} accent="neutral" />
      <div className="space-y-1">
        <h2 className="font-semibold text-balance">{t("generic")}</h2>
        <p className="text-muted-foreground text-sm text-balance">{t("pageLoadError")}</p>
      </div>
      <Button variant="outline" className="max-sm:h-11" isPending={isRetrying} onClick={onRetry}>
        <RefreshCw />
        {t("tryAgain")}
      </Button>
    </section>
  );
}
