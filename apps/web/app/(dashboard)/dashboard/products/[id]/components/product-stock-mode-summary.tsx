"use client";

import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

import { IconTile } from "@louez/ui/components/icon-tile";

import { STOCK_OPTION_ICONS } from "../../components/product-kind.constants";
import { useProductKindLabels } from "../../hooks/use-product-kind-labels";
import type { StockOption } from "../../utils/util.product-kind-choices";

interface ProductStockModeSummaryProps {
  option: StockOption;
  /** At the end of the line: the way to change it (« Gérer le stock »). */
  action?: ReactNode;
}

/**
 * How the product's stock is followed, said first on the Stock tab: the
 * page's inventory reads by it. Icon, name and description are those of the
 * stock card's own menu.
 */
export const ProductStockModeSummary = ({ option, action }: ProductStockModeSummaryProps) => {
  const t = useTranslations("dashboard.products.form");
  const labels = useProductKindLabels();
  const Icon = STOCK_OPTION_ICONS[option];
  const descriptions: Record<StockOption, string> = {
    quantity: t("unitTracking.modeQuantityDescription"),
    units: t("unitTracking.modeUnitsDescription"),
    consumable: t("stockKindConsumableDescription"),
    untracked: t("stockKindUntrackedDescription"),
  };

  return (
    <div className="bg-muted flex flex-wrap items-center gap-x-xl gap-y-l corner-l p-l sm:p-xl">
      <IconTile size="lg">
        <Icon />
      </IconTile>
      <div className="min-w-0 flex-1">
        <p className="text-muted-foreground text-body-s">{t("stockModeLabel")}</p>
        <p className="font-heavy">{labels.stock[option]}</p>
        <p className="text-muted-foreground text-body-m">{descriptions[option]}</p>
      </div>
      {action ? <div className="shrink-0 max-sm:w-full max-sm:*:w-full">{action}</div> : null}
    </div>
  );
};
