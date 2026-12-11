import { useTranslations } from "next-intl";

import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";

import { ProductImage } from "@/components/product/product-image";
import { AccountCard } from "@/components/storefront/account/account-card";
import { InsuredProductShield } from "@/components/storefront/ui/insured-product-shield";
import { Price } from "@/components/storefront/ui/price";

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
  subtotal: number;
  deposit: number;
  /** Where the deposit stands, in two words ("Held", "Charged"); null when unknown. */
  depositLabel: string | null;
  /** Damage fees charged on top of the rental, refunds subtracted. */
  damageFees: number;
  total: number;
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
 * Lines, then subtotal, deposit (separate: never in the total, but tagged
 * with its state), damage fees, total, what was paid and what remains.
 */
export const ReservationItemsCard = ({
  items,
  subtotal,
  deposit,
  depositLabel,
  damageFees,
  total,
  amountPaid,
  remainingDue,
  isUnsettled,
  notes,
  currency,
}: ReservationItemsCardProps) => {
  const t = useTranslations("storefront.account");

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
        <DescriptionItem>
          <DescriptionTerm>{t("subtotalRental")}</DescriptionTerm>
          <DescriptionDetails>
            <Price currency={currency} amount={subtotal} size="sm" />
          </DescriptionDetails>
        </DescriptionItem>
        {deposit > 0 ? (
          <DescriptionItem>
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
        <DescriptionItem emphasis="total">
          <DescriptionTerm className="text-body-l">{t("total")}</DescriptionTerm>
          <DescriptionDetails>
            <Price currency={currency} amount={total} size="lg" tone="primary" />
          </DescriptionDetails>
        </DescriptionItem>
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
