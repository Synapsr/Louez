"use client";

import { useTranslations } from "next-intl";
import { useMutation } from "@tanstack/react-query";
import { ExternalLink, MoreHorizontal, Undo2 } from "lucide-react";

import {
  Button,
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  toastManager,
} from "@louez/ui";
import type { StripeDashboardKind } from "@louez/api/adapters/stripe-connect";

import { stripeRefundsMutations } from "@/lib/queries/stripe-refunds.queries";

import { useStripeRefundRefusalText } from "./use-stripe-refund-refusal-text";
import {
  type StripeRefundAvailability,
  type StripeRefundBlock,
  stripeRefundRefusalOf,
} from "./util.stripe-refund";
import { hasNativeBridge } from "@/lib/native/bridge";

interface StripePaymentRowActionsProps {
  paymentId: string;
  refund: StripeRefundAvailability;
  /** Stripe holds a payment for the row: its dashboard can open it. */
  opensInStripe: boolean;
  /** The member may open the store's Stripe dashboard (`manage_settings`). */
  canOpenStripe: boolean;
  /**
   * The dashboard Stripe gives the account the payment was taken on; null when it could not
   * be read. An account Stripe gives none (`none`) has no page to open the payment on.
   */
  dashboardKind: StripeDashboardKind | null;
  /** The payment was taken on an account the store left for its own. */
  legacyAccount: boolean;
  readOnly: boolean;
  onRefund: () => void;
}

const BLOCK_KEYS: Record<StripeRefundBlock, string> = {
  disputed: "disputed",
  not_settled: "notSettled",
  no_permission: "noPermission",
};

/** The Stripe link's label: honest about where it leads, for each kind of account. */
const OPEN_LABELS: Record<Exclude<StripeDashboardKind, "none"> | "unknown", string> = {
  full: "viewInStripe",
  express: "openStripeSpace",
  unknown: "openInStripe",
};

/** The Stripe link's words: an Express account the store left is its former space. */
const useOpenLabel = (
  dashboardKind: Exclude<StripeDashboardKind, "none"> | null,
  legacyAccount: boolean,
) => {
  const t = useTranslations("dashboard.reservations.payment.stripeRefund");
  const tMigration = useTranslations("dashboard.stripeAccountMigration.legacy");
  return legacyAccount && dashboardKind === "express"
    ? tMigration("open")
    : t(OPEN_LABELS[dashboardKind ?? "unknown"]);
};

/**
 * A Stripe payment row's actions, behind the row's "⋯" button, as every row of the
 * payment history has its own: refund it, and open it in Stripe, on the account it
 * was taken on (the server reads it from the payment). A refund that cannot be sent
 * yet stays in the menu, disabled, with why.
 */
export const StripePaymentRowActions = ({
  paymentId,
  refund,
  opensInStripe,
  canOpenStripe,
  dashboardKind,
  legacyAccount,
  readOnly,
  onRefund,
}: StripePaymentRowActionsProps) => {
  const t = useTranslations("dashboard.reservations.payment.stripeRefund");
  const opens = opensInStripe && dashboardKind !== "none";
  const openLabel = useOpenLabel(dashboardKind === "none" ? null : dashboardKind, legacyAccount);
  const refusalText = useStripeRefundRefusalText();
  const openMutation = useMutation(stripeRefundsMutations.openInStripe());

  if (refund.state === "hidden" && !opens) return null;

  const openInStripe = async () => {
    // Opened at once, from the click: a tab opened once the answer is back is blocked.
    // Inside the Louez app no blank tab: the link opens in its browser once known.
    const tab = hasNativeBridge() ? null : window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    try {
      const { url } = await openMutation.mutateAsync({ paymentId });
      if (tab) tab.location.href = url;
      else window.open(url, "_blank", "noopener");
    } catch (error) {
      tab?.close();
      toastManager.add({ title: refusalText(stripeRefundRefusalOf(error)), type: "error" });
    }
  };

  return (
    <Menu>
      {/* An icon button names itself on hover (R4). */}
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <Button
                  size="icon-xs"
                  touch
                  variant="ghost"
                  disabled={readOnly}
                  aria-label={t("actions")}
                  className="shrink-0 text-muted-foreground"
                  data-attr="reservation-detail.stripe-payment-row-actions"
                />
              }
            />
          }
        >
          <MoreHorizontal className="size-4" />
        </TooltipTrigger>
        <TooltipContent>{t("actions")}</TooltipContent>
      </Tooltip>
      <MenuPopup align="end">
        {refund.state === "available" && (
          <MenuItem onClick={onRefund}>
            <Undo2 />
            {t("action")}
          </MenuItem>
        )}
        {refund.state === "disabled" && (
          <Tooltip>
            <TooltipTrigger
              render={<MenuItem disabled className="data-disabled:pointer-events-auto" />}
            >
              <Undo2 />
              <span className="flex flex-col">
                <span>{t("action")}</span>
                <span className="text-body-s font-regular">
                  {t(`blocked.${BLOCK_KEYS[refund.reason]}`)}
                </span>
              </span>
            </TooltipTrigger>
            <TooltipContent>{t(`blockedHint.${BLOCK_KEYS[refund.reason]}`)}</TooltipContent>
          </Tooltip>
        )}
        {opens &&
          (canOpenStripe ? (
            <MenuItem onClick={openInStripe} disabled={openMutation.isPending}>
              <ExternalLink />
              {openLabel}
            </MenuItem>
          ) : (
            <Tooltip>
              <TooltipTrigger
                render={<MenuItem disabled className="data-disabled:pointer-events-auto" />}
              >
                <ExternalLink />
                {openLabel}
              </TooltipTrigger>
              <TooltipContent>{t("blockedHint.stripePermission")}</TooltipContent>
            </Tooltip>
          ))}
      </MenuPopup>
    </Menu>
  );
};
