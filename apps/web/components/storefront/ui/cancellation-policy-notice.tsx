import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CancellationPolicy } from "@louez/types";
import { Badge } from "@louez/ui";
import { cn } from "@louez/utils";

import { resolveFreeCancellationWindow } from "@/lib/utils/util.cancellation-policy";

interface CancellationPolicyNoticeProps {
  policy: CancellationPolicy | null | undefined;
  /** `badge` = compact pill (ProductSummary), `row` = detail row (rental info / checkout). */
  variant?: "badge" | "row";
  className?: string;
}

/**
 * Renders the store's structured cancellation policy when enabled.
 * Returns null when disabled or when no free-cancellation rule or note is set.
 */
export const CancellationPolicyNotice = ({
  policy,
  variant = "row",
  className,
}: CancellationPolicyNoticeProps) => {
  const t = useTranslations("storefront.cancellationPolicy");
  const window = resolveFreeCancellationWindow(policy);
  const customNote = policy?.enabled ? policy.customNote?.trim() || null : null;

  if (!window && !customNote) {
    return null;
  }

  const headline = window
    ? window.kind === "anytime"
      ? t("freeAnytime")
      : window.kind === "days"
        ? t("freeUntilDays", { count: window.count })
        : t("freeUntilHours", { count: window.count })
    : t("title");

  if (variant === "badge") {
    if (!window) return null;
    return (
      <Badge variant="tertiary" className={cn("inline-flex items-center gap-s", className)}>
        <RotateCcw aria-hidden="true" className="size-3.5 shrink-0" />
        <span>{headline}</span>
      </Badge>
    );
  }

  return (
    <div className={cn("flex items-start gap-m text-body-m text-muted-foreground", className)}>
      <RotateCcw aria-hidden="true" className="mt-xxs size-4 shrink-0 text-success" />
      <div className="min-w-0">
        <p className="font-medium text-foreground">{headline}</p>
        {customNote ? <p className="text-body-s text-muted-foreground">{customNote}</p> : null}
      </div>
    </div>
  );
};
