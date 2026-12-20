"use client";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertAction, AlertDescription, Button } from "@louez/ui";
import { TriangleAlertIcon } from "@louez/ui/icons";
import {
  EmptyState,
  EmptyStateActions,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@louez/ui/components/empty-state";
import { EmptyIllustration } from "@louez/ui/components/empty-illustration";
import { cn } from "@louez/utils";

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
      <Alert variant="error" className={className}>
        <TriangleAlertIcon />
        <AlertDescription>{t("pageLoadError")}</AlertDescription>
        <AlertAction>
          <Button variant="outline" size="sm" isPending={isRetrying} onClick={onRetry}>
            <RefreshCw />
            {t("tryAgain")}
          </Button>
        </AlertAction>
      </Alert>
    );
  }

  return (
    <EmptyState
      size="page"
      role="alert"
      render={<section />}
      className={cn("gap-xs sm:py-xxl", className)}
    >
      {/* The empty states' drawing, its rows left unloaded: it carries its own air. */}
      <EmptyStateMedia className="max-w-full">
        <EmptyIllustration variant="loadError" className="animate-enter" />
      </EmptyStateMedia>
      <EmptyStateContent className="flex max-w-sm flex-col items-center gap-s space-y-zero">
        <EmptyStateTitle render={<h2 />} className="font-heavy text-balance">
          {t("generic")}
        </EmptyStateTitle>
        <EmptyStateDescription>{t("pageLoadError")}</EmptyStateDescription>
      </EmptyStateContent>
      <EmptyStateActions className="mt-m">
        <Button variant="outline" touch isPending={isRetrying} onClick={onRetry}>
          <RefreshCw />
          {t("tryAgain")}
        </Button>
      </EmptyStateActions>
    </EmptyState>
  );
}
