"use client";

import Link from "next/link";

import { CircleCheck, CircleDashed } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AiReadinessItem, AiReadinessItemKey } from "@louez/api/contracts/ai-visibility";
import { Button } from "@louez/ui";

/** Where each item is fixed in the dashboard. */
const FIX_PAGES: Record<AiReadinessItemKey, string> = {
  description: "/online-store/identity",
  address: "/online-store/contact",
  businessHours: "/dashboard/settings/hours",
  products: "/dashboard/products",
};

/**
 * One readiness item, a row of the page's list: ready, quietly, or what it
 * lacks with a button naming the fix and opening the page that makes it.
 */
export const AiReadinessRow = ({ item, onFix }: { item: AiReadinessItem; onFix: () => void }) => {
  const t = useTranslations("dashboard.visibility.ai");
  const detail =
    item.key === "products" && item.count
      ? item.count.total === 0
        ? t("items.products.none")
        : t("items.products.count", { ready: item.count.ready, total: item.count.total })
      : t(`items.${item.key}.missing`);
  const StatusIcon = item.ready ? CircleCheck : CircleDashed;

  return (
    <li className="flex flex-col gap-l px-xl py-l sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-l">
        <StatusIcon
          aria-hidden
          className={
            item.ready
              ? "text-success mt-xs size-4 shrink-0"
              : "text-muted-foreground mt-xs size-4 shrink-0"
          }
        />
        <div className="min-w-0 flex-1">
          <p className="text-body-m font-medium">
            {t(`items.${item.key}.title`)}
            <span className="sr-only">
              {" "}
              — {item.ready ? t("status.ready") : t("status.missing")}
            </span>
          </p>
          {!item.ready && (
            <p className="text-muted-foreground mt-xs text-body-m text-pretty">{detail}</p>
          )}
        </div>
      </div>
      {!item.ready && (
        <Button
          className="shrink-0 self-start sm:self-center"
          onClick={onFix}
          render={<Link href={FIX_PAGES[item.key]} />}
          size="sm"
          touch
          variant="outline"
        >
          {t(`items.${item.key}.action`)}
        </Button>
      )}
    </li>
  );
};
