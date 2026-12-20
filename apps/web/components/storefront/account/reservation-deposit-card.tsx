"use client";

import {
  BanknoteIcon,
  CircleAlertIcon,
  CreditCardIcon,
  ShieldCheckIcon,
  ShieldIcon,
  ShieldOffIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { IconTile, type IconTileProps } from "@louez/ui/components/icon-tile";

import { AccountCard } from "@/components/storefront/account/account-card";
import { AuthorizeDepositButton } from "@/components/storefront/account/authorize-deposit-button";
import { Price } from "@/components/storefront/ui/price";
import { useFormatMoney } from "@/hooks/use-format-money";

/** Dates already formatted in the store timezone. */
export type ReservationDepositView =
  | { kind: "to_provide"; amount: number; online: boolean }
  | { kind: "card_saved"; amount: number }
  | { kind: "held"; amount: number; expiresLabel: string | null }
  | { kind: "hold_expired"; amount: number }
  | { kind: "released"; amount: number }
  | {
      kind: "captured";
      amount: number;
      capturedAmount: number;
      releasedAmount: number;
      reason: string | null;
      capturedLabel: string | null;
    }
  | { kind: "failed"; amount: number }
  | { kind: "collected"; amount: number; method: string; receivedLabel: string | null }
  | {
      kind: "returned";
      amount: number;
      returnedAmount: number;
      method: string;
      returnedLabel: string | null;
      partial: boolean;
    };

interface ReservationDepositCardProps {
  deposit: ReservationDepositView;
  /** Set when the customer can place the card hold now. */
  authorize: { storeSlug: string; reservationId: string } | null;
}

type Tone = "neutral" | "info" | "success" | "warning" | "failed";

const TONE: Record<ReservationDepositView["kind"], Tone> = {
  to_provide: "neutral",
  card_saved: "info",
  held: "success",
  hold_expired: "warning",
  released: "success",
  captured: "warning",
  failed: "failed",
  collected: "info",
  returned: "success",
};

const BADGE_VARIANT: Record<Tone, "tertiary" | "info" | "success" | "warning" | "failed"> = {
  neutral: "tertiary",
  info: "info",
  success: "success",
  warning: "warning",
  failed: "failed",
};

const TILE_TONE: Record<Tone, IconTileProps["tone"]> = {
  neutral: "muted",
  info: "info",
  success: "success",
  warning: "warning",
  failed: "error",
};

const ICON: Record<ReservationDepositView["kind"], typeof ShieldIcon> = {
  to_provide: ShieldIcon,
  card_saved: CreditCardIcon,
  held: ShieldCheckIcon,
  hold_expired: CircleAlertIcon,
  released: ShieldCheckIcon,
  captured: ShieldOffIcon,
  failed: CircleAlertIcon,
  collected: BanknoteIcon,
  returned: ShieldCheckIcon,
};

/**
 * Where the deposit stands, in the customer's words: what is blocked, taken
 * or given back, when, and why. The card hold can be placed from here once
 * pickup is close enough for the hold to still be live.
 */
export const ReservationDepositCard = ({ deposit, authorize }: ReservationDepositCardProps) => {
  const t = useTranslations("storefront.account.depositCard");
  const tMethods = useTranslations("storefront.account.paymentHistory.methods");
  const formatMoney = useFormatMoney();

  const tone = TONE[deposit.kind];
  const Icon = ICON[deposit.kind];
  const amount = formatMoney(deposit.amount);

  const stateKey =
    deposit.kind === "to_provide" && deposit.online
      ? "to_provide_online"
      : deposit.kind === "returned" && deposit.partial
        ? "partially_returned"
        : deposit.kind;

  const description = (() => {
    switch (deposit.kind) {
      case "captured":
        return t(`states.${stateKey}.description`, {
          amount,
          captured: formatMoney(deposit.capturedAmount),
        });
      case "collected":
        return t(`states.${stateKey}.description`, {
          amount,
          method: tMethods(deposit.method),
          date: deposit.receivedLabel ?? "",
        });
      case "returned":
        return t(`states.${stateKey}.description`, {
          amount,
          returned: formatMoney(deposit.returnedAmount),
          date: deposit.returnedLabel ?? "",
        });
      default:
        return t(`states.${stateKey}.description`, { amount });
    }
  })();

  const detail =
    deposit.kind === "held" && deposit.expiresLabel
      ? t("heldUntil", { date: deposit.expiresLabel })
      : deposit.kind === "captured" && deposit.releasedAmount > 0
        ? t("restReleased", { amount: formatMoney(deposit.releasedAmount) })
        : null;

  return (
    <AccountCard
      title={t("title")}
      aside={
        <Badge variant={BADGE_VARIANT[tone]} size="sm">
          {t(`states.${stateKey}.badge`)}
        </Badge>
      }
    >
      <div className="flex items-start gap-l">
        <IconTile size="lg" shape="round" tone={TILE_TONE[tone]}>
          <Icon />
        </IconTile>
        <div className="min-w-0 flex flex-col gap-xs">
          <p className="font-medium">{t(`states.${stateKey}.title`)}</p>
          <p className="text-pretty text-body-m text-muted-foreground">{description}</p>
          {detail ? <p className="text-body-m text-muted-foreground">{detail}</p> : null}
        </div>
      </div>

      <DescriptionList className="edge-t-s pt-xl">
        <DescriptionItem>
          <DescriptionTerm>{t("amount")}</DescriptionTerm>
          <DescriptionDetails>
            <Price amount={deposit.amount} size="sm" />
          </DescriptionDetails>
        </DescriptionItem>
        {deposit.kind === "captured" ? (
          <DescriptionItem>
            <DescriptionTerm className="text-destructive">
              {t("capturedAmount")}
              {deposit.capturedLabel ? (
                <span className="text-muted-foreground">
                  <span aria-hidden> · </span>
                  {deposit.capturedLabel}
                </span>
              ) : null}
            </DescriptionTerm>
            <DescriptionDetails>
              <Price amount={-deposit.capturedAmount} size="sm" className="text-destructive" />
            </DescriptionDetails>
          </DescriptionItem>
        ) : null}
        {deposit.kind === "returned" ? (
          <DescriptionItem>
            <DescriptionTerm className="text-[color-mix(in_oklch,var(--success)_75%,black)] dark:text-success">
              {t("returnedAmount")}
            </DescriptionTerm>
            <DescriptionDetails>
              <Price
                amount={deposit.returnedAmount}
                size="sm"
                className="text-[color-mix(in_oklch,var(--success)_75%,black)] dark:text-success"
              />
            </DescriptionDetails>
          </DescriptionItem>
        ) : null}
      </DescriptionList>

      {deposit.kind === "captured" && deposit.reason ? (
        <div className="corner-m bg-muted p-l">
          <p className="text-body-s font-medium text-muted-foreground">{t("reason")}</p>
          <p className="mt-xs whitespace-pre-line text-body-m">{deposit.reason}</p>
        </div>
      ) : null}

      {authorize ? (
        <AuthorizeDepositButton
          storeSlug={authorize.storeSlug}
          reservationId={authorize.reservationId}
        />
      ) : null}
    </AccountCard>
  );
};
