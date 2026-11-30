"use client";

import type { ComponentType } from "react";

import Link from "next/link";

import { Clock, FileText, MapPin, Package } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AiReadinessItem, AiReadinessItemKey } from "@louez/api/contracts/ai-visibility";
import { Badge, Button } from "@louez/ui";

import { ChecklistRow } from "@/components/dashboard/shared/checklist-card";

/** Where each item is fixed in the dashboard. */
const FIX_PAGES: Record<AiReadinessItemKey, string> = {
  description: "/online-store/identity",
  address: "/online-store/contact",
  businessHours: "/dashboard/settings/hours",
  products: "/dashboard/products",
};

const ITEM_ICONS: Record<AiReadinessItemKey, ComponentType<{ className?: string }>> = {
  description: FileText,
  address: MapPin,
  businessHours: Clock,
  products: Package,
};

/**
 * One readiness item, as a row of the page's checklist (the same rows as
 * « Se faire connaître »): ready, or what it lacks and the page that fixes it.
 */
export const AiReadinessRow = ({
  item,
  onFix,
  isFirst,
  isLast,
}: {
  item: AiReadinessItem;
  onFix: () => void;
  isFirst: boolean;
  isLast: boolean;
}) => {
  const t = useTranslations("dashboard.visibility.ai");
  const detail =
    item.key === "products" && item.count
      ? item.count.total === 0
        ? t("items.products.none")
        : t("items.products.count", { ready: item.count.ready, total: item.count.total })
      : t(`items.${item.key}.missing`);

  return (
    <ChecklistRow
      action={
        item.ready ? (
          <Badge className="shrink-0 capitalize" variant="success">
            {t("status.ready")}
          </Badge>
        ) : (
          <Button
            className="shrink-0 self-start sm:self-center"
            onClick={onFix}
            render={<Link href={FIX_PAGES[item.key]} />}
            size="sm"
          >
            {t("fix")}
          </Button>
        )
      }
      description={item.ready ? undefined : detail}
      icon={ITEM_ICONS[item.key]}
      isFirst={isFirst}
      isLast={isLast}
      status={item.ready ? "done" : "todo"}
      title={
        <>
          {t(`items.${item.key}.title`)}
          <span className="sr-only"> — {item.ready ? t("status.ready") : t("status.missing")}</span>
        </>
      }
    />
  );
};
