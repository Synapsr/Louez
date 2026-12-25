import { useTranslations } from "next-intl";

import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { cn } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { AccountCard } from "@/components/storefront/account/account-card";
import { InsuredProductShield } from "@/components/storefront/ui/insured-product-shield";
import { Price } from "@/components/storefront/ui/price";
import {
  getReservationTotalsRows,
  isFreeDeliveryRow,
  type ReservationTotalsAmounts,
  type ReservationTotalsRowKind,
} from "@/lib/reservations/util.reservation-totals-rows";

export interface ReservationItemView {
  id: string;
  name: string;
  imageUrl: string | null;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  /** The breakage/theft coverage of this reservation applies to this product. */
  insured: boolean;
}

interface ReservationItemsCardProps {
  items: ReservationItemView[];
  /**
   * The rental's amounts: the lines, the discount and the delivery fee its
   * total adds up from, and its tax. The deposit is apart, never in them.
   */
  totals: Omit<ReservationTotalsAmounts, "depositAmount">;
  deposit: number;
  /** Where the deposit stands, in two words ("Held", "Charged"); null when unknown. */
  depositLabel: string | null;
  /** Damage fees charged on top of the rental, refunds subtracted. */
  damageFees: number;
  /** Paid toward the rental itself; deposits and damage fees never count. */
  amountPaid: number;
  /** What remains to pay for the rental (`getRentalBalance`), never below zero. */
  remainingDue: number;
  /**
   * Nothing has been charged and the reservation is still live, so the amounts
   * below are what the rental will cost, not what the customer has paid.
   */
  isUnsettled: boolean;
  /** Customer notes typed at checkout, if any. */
  notes: string | null;
  /** The reservation's currency, its amounts'. */
  currency: string;
}

/**
 * Lines, then the totals in an order where every line adds up (subtotal,
 * discount, delivery fee, total, and the tax it includes), what was paid and
 * what remains; then, apart, the deposit (never in the total, but tagged
 * with its state) and the damage fees.
 */
export const ReservationItemsCard = ({
  items,
  totals,
  deposit,
  depositLabel,
  damageFees,
  amountPaid,
  remainingDue,
  isUnsettled,
  notes,
  currency,
}: ReservationItemsCardProps) => {
  const t = useTranslations("storefront.account");
  // No rate named when the amounts do not bear the reservation's out.
  const { mode, rows, taxRate: rate } = getReservationTotalsRows(totals);
  const labels: Record<ReservationTotalsRowKind, string> = {
    itemsSubtotal: mode === "exclusive" ? t("subtotalExclTax") : t("subtotalRental"),
    discount: t("discount"),
    deliveryFee: t("deliveryFee"),
    totalExclTax: t("totalExclTax"),
    tax: rate === null ? t("taxLineNoRate") : t("taxLine", { rate }),
    total: t("total"),
    includedExclTax: t("includedExclTax"),
    includedTax: rate === null ? t("includedTaxNoRate") : t("includedTax", { rate }),
    deposit: t("deposit"),
  };

  return (
    <AccountCard title={t("rentedItems")}>
      <ul className="flex flex-col gap-l">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-l">
            <ProductImage
              src={item.imageUrl ?? undefined}
              alt={item.name}
              sizes="64px"
              containerClassName="w-16 shrink-0 rounded-lg bg-muted"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-xs">
                <p className="truncate text-body-l font-medium">{item.name}</p>
                {item.insured ? <InsuredProductShield label={t("insuredProductTooltip")} /> : null}
              </div>
              <p className="text-body-s text-muted-foreground">
                {t("quantityLabel")}: {item.quantity}
              </p>
            </div>
            <Price currency={currency} amount={item.totalPrice} size="sm" />
          </li>
        ))}
      </ul>

      <DescriptionList className="edge-t-s pt-xl">
        {rows.map((row, index) =>
          row.kind === "total" ? (
            <DescriptionItem key={row.kind} emphasis={index > 0 ? "total" : undefined}>
              <DescriptionTerm
                // Alone, the total keeps its weight (the emphasis comes with a row above).
                className={cn("text-body-l", index === 0 && "font-medium text-foreground")}
              >
                {labels.total}
              </DescriptionTerm>
              <DescriptionDetails>
                <Price currency={currency} amount={row.amount} size="lg" tone="primary" />
              </DescriptionDetails>
            </DescriptionItem>
          ) : (
            <DescriptionItem
              key={row.kind}
              className={cn(
                // The sum before tax closes the rows above it, when there are any.
                row.kind === "totalExclTax" && index > 0 && "edge-t-s pt-m",
              )}
            >
              <DescriptionTerm className={ROW_CLASS_NAMES[row.kind]}>
                {labels[row.kind]}
              </DescriptionTerm>
              <DescriptionDetails>
                {isFreeDeliveryRow(row) ? (
                  <span className="text-body-m font-medium text-success">{t("free")}</span>
                ) : (
                  <Price
                    currency={currency}
                    amount={row.amount}
                    size="sm"
                    className={AMOUNT_CLASS_NAMES[row.kind]}
                  />
                )}
              </DescriptionDetails>
            </DescriptionItem>
          ),
        )}
        {amountPaid > 0 ? (
          <DescriptionItem>
            <DescriptionTerm className="text-[color-mix(in_oklch,var(--success)_75%,black)] dark:text-success">
              {t("amountPaid")}
            </DescriptionTerm>
            <DescriptionDetails>
              <Price
                currency={currency}
                amount={amountPaid}
                size="sm"
                className="text-[color-mix(in_oklch,var(--success)_75%,black)] dark:text-success"
              />
            </DescriptionDetails>
          </DescriptionItem>
        ) : null}
        {amountPaid > 0 && remainingDue > 0 ? (
          <DescriptionItem>
            <DescriptionTerm className="text-warning">{t("remainingDue")}</DescriptionTerm>
            <DescriptionDetails>
              <Price currency={currency} amount={remainingDue} size="sm" className="text-warning" />
            </DescriptionDetails>
          </DescriptionItem>
        ) : null}
        {deposit > 0 ? (
          <DescriptionItem className="edge-t-s pt-m">
            <DescriptionTerm>
              {t("deposit")}
              {depositLabel ? (
                <>
                  <span aria-hidden> · </span>
                  {depositLabel}
                </>
              ) : null}
            </DescriptionTerm>
            <DescriptionDetails>
              <Price currency={currency} amount={deposit} size="sm" />
            </DescriptionDetails>
          </DescriptionItem>
        ) : null}
        {damageFees > 0 ? (
          <DescriptionItem>
            <DescriptionTerm className="text-destructive">{t("damageFees")}</DescriptionTerm>
            <DescriptionDetails>
              <Price
                currency={currency}
                amount={damageFees}
                size="sm"
                className="text-destructive"
              />
            </DescriptionDetails>
          </DescriptionItem>
        ) : null}
      </DescriptionList>

      {isUnsettled ? (
        <p className="text-body-s text-muted-foreground">{t("nothingChargedYet")}</p>
      ) : null}

      {notes ? (
        <div className="corner-m bg-muted p-l">
          <p className="text-body-s font-medium text-muted-foreground">{t("notes")}</p>
          <p className="mt-xs whitespace-pre-line text-body-m">{notes}</p>
        </div>
      ) : null}
    </AccountCard>
  );
};

type AmountRowKind = Exclude<ReservationTotalsRowKind, "total">;

const ROW_CLASS_NAMES: Record<AmountRowKind, string> = {
  itemsSubtotal: "text-muted-foreground",
  discount: "text-success",
  deliveryFee: "text-muted-foreground",
  totalExclTax: "text-muted-foreground",
  tax: "text-muted-foreground",
  // What the total includes, beneath it and quieter, so nobody adds it again.
  includedExclTax: "pl-m text-body-s text-muted-foreground",
  includedTax: "pl-m text-body-s text-muted-foreground",
  deposit: "text-muted-foreground",
};

const AMOUNT_CLASS_NAMES: Partial<Record<AmountRowKind, string>> = {
  discount: "text-success",
  includedExclTax: "text-muted-foreground",
  includedTax: "text-muted-foreground",
};
