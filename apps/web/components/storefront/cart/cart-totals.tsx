"use client";

import { useTranslations } from "next-intl";

import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { cn } from "@louez/utils";

import { Price } from "@/components/storefront/ui/price";
import type { CartSummary } from "@/contexts/cart-context";
import { useCardDeposits } from "@/contexts/store-context";
import { useFormatMoney } from "@/hooks/use-format-money";

interface CartTotalsProps {
  summary: CartSummary;
  className?: string;
}

/**
 * Subtotal, advertised savings, deposit and the total that counts. The
 * deposit is held or handed over, never spent: it sits outside the total.
 */
export const CartTotals = ({ summary, className }: CartTotalsProps) => {
  const t = useTranslations("storefront.cart");
  const formatMoney = useFormatMoney();
  const cardDeposits = useCardDeposits();
  const { savings, originalSubtotal } = summary.displayableSavings;
  const showSavings = savings > 0;

  return (
    // `data-slot="cart-totals"` stays: the landing demos point at it.
    <DescriptionList className={cn("gap-s", className)} data-slot="cart-totals">
      {showSavings ? (
        <>
          <DescriptionItem>
            <DescriptionTerm>{t("subtotal")}</DescriptionTerm>
            <DescriptionDetails className="text-muted-foreground line-through">
              {formatMoney(originalSubtotal)}
            </DescriptionDetails>
          </DescriptionItem>
          <DescriptionItem>
            <DescriptionTerm className="text-success">{t("discount")}</DescriptionTerm>
            <DescriptionDetails className="text-success">
              −{formatMoney(savings)}
            </DescriptionDetails>
          </DescriptionItem>
        </>
      ) : (
        <DescriptionItem>
          <DescriptionTerm>{t("subtotal")}</DescriptionTerm>
          <DescriptionDetails className="text-muted-foreground">
            {formatMoney(summary.subtotal)}
          </DescriptionDetails>
        </DescriptionItem>
      )}
      {summary.deposit > 0 ? (
        <DescriptionItem>
          <DescriptionTerm>
            {t("deposit")}
            {cardDeposits && <span className="ml-xs text-body-s">· {t("depositHold")}</span>}
          </DescriptionTerm>
          <DescriptionDetails className="text-muted-foreground">
            {formatMoney(summary.deposit)}
          </DescriptionDetails>
        </DescriptionItem>
      ) : null}
      <DescriptionItem emphasis="total" className="mt-xs">
        <DescriptionTerm className="text-body-l">{t("total")}</DescriptionTerm>
        <DescriptionDetails>
          <Price amount={summary.total} size="lg" tone="primary" />
        </DescriptionDetails>
      </DescriptionItem>
    </DescriptionList>
  );
};
