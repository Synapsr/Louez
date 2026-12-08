import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { AccountCard } from "@/components/storefront/account/account-card";
import { InsuredProductShield } from "@/components/storefront/ui/insured-product-shield";
import { Price } from "@/components/storefront/ui/price";
import {
  getReservationTotalsRows,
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
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3">
            <ProductImage
              src={item.imageUrl ?? undefined}
              alt={item.name}
              sizes="64px"
              containerClassName="w-16 shrink-0 rounded-lg bg-muted"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <p className="truncate text-base font-medium leading-snug">{item.name}</p>
                {item.insured ? <InsuredProductShield label={t("insuredProductTooltip")} /> : null}
              </div>
              <p className="text-xs text-muted-foreground">
                {t("quantityLabel")}: {item.quantity}
              </p>
            </div>
            <Price currency={currency} amount={item.totalPrice} size="sm" />
          </li>
        ))}
      </ul>

      <dl className="flex flex-col gap-2 border-t pt-4 text-sm">
        {rows.map((row, index) =>
          row.kind === "total" ? (
            <div
              key={row.kind}
              className={cn(
                "flex items-baseline justify-between gap-4",
                index > 0 && "border-t pt-2",
              )}
            >
              <dt className="text-base font-medium">{labels.total}</dt>
              <dd>
                <Price currency={currency} amount={row.amount} size="lg" tone="primary" />
              </dd>
            </div>
          ) : (
            <div
              key={row.kind}
              className={cn(
                "flex justify-between gap-4",
                ROW_CLASS_NAMES[row.kind],
                // The sum before tax closes the rows above it, when there are any.
                row.kind === "totalExclTax" && index > 0 && "border-t pt-2",
              )}
            >
              <dt>{labels[row.kind]}</dt>
              <dd>
                <Price
                  currency={currency}
                  amount={row.amount}
                  size="sm"
                  className={AMOUNT_CLASS_NAMES[row.kind]}
                />
              </dd>
            </div>
          ),
        )}
        {amountPaid > 0 ? (
          <div className="flex justify-between gap-4 text-success">
            <dt>{t("amountPaid")}</dt>
            <dd>
              <Price currency={currency} amount={amountPaid} size="sm" className="text-success" />
            </dd>
          </div>
        ) : null}
        {amountPaid > 0 && remainingDue > 0 ? (
          <div className="flex justify-between gap-4 text-warning">
            <dt>{t("remainingDue")}</dt>
            <dd>
              <Price currency={currency} amount={remainingDue} size="sm" className="text-warning" />
            </dd>
          </div>
        ) : null}
        {deposit > 0 ? (
          <div className="flex justify-between gap-4 border-t pt-2">
            <dt className="text-muted-foreground">
              {t("deposit")}
              {depositLabel ? (
                <>
                  <span aria-hidden> · </span>
                  {depositLabel}
                </>
              ) : null}
            </dt>
            <dd>
              <Price currency={currency} amount={deposit} size="sm" />
            </dd>
          </div>
        ) : null}
        {damageFees > 0 ? (
          <div className="flex justify-between gap-4 text-destructive">
            <dt>{t("damageFees")}</dt>
            <dd>
              <Price
                currency={currency}
                amount={damageFees}
                size="sm"
                className="text-destructive"
              />
            </dd>
          </div>
        ) : null}
      </dl>

      {isUnsettled ? (
        <p className="text-xs text-muted-foreground">{t("nothingChargedYet")}</p>
      ) : null}

      {notes ? (
        <div className="rounded-lg bg-muted p-3">
          <p className="text-xs font-medium text-muted-foreground">{t("notes")}</p>
          <p className="mt-1 whitespace-pre-line text-sm">{notes}</p>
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
  includedExclTax: "pl-3 text-xs text-muted-foreground",
  includedTax: "pl-3 text-xs text-muted-foreground",
  deposit: "text-muted-foreground",
};

const AMOUNT_CLASS_NAMES: Partial<Record<AmountRowKind, string>> = {
  discount: "text-success",
  includedExclTax: "text-muted-foreground",
  includedTax: "text-muted-foreground",
};
