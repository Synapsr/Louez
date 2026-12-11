"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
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
import { IconTile } from "@louez/ui/components/icon-tile";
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
      className={cn("gap-xl sm:py-[calc(var(--space-xxl)*8/3)]", className)}
    >
      <EmptyStateMedia>
        <IconTile variant="key" size="xl">
          <AlertTriangle />
        </IconTile>
      </EmptyStateMedia>
      <EmptyStateContent>
        <EmptyStateTitle render={<h2 />} className="font-heavy text-balance">
          {t("generic")}
        </EmptyStateTitle>
        <EmptyStateDescription>{t("pageLoadError")}</EmptyStateDescription>
      </EmptyStateContent>
      <EmptyStateActions>
        <Button variant="outline" touch isPending={isRetrying} onClick={onRetry}>
          <RefreshCw />
          {t("tryAgain")}
        </Button>
      </EmptyStateActions>
    </EmptyState>
  );
}
