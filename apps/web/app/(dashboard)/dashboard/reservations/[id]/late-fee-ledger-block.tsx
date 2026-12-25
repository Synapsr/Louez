"use client";

import { MoreHorizontal, Pencil, PiggyBank, Send, ShieldCheck, Wallet, X } from "lucide-react";
import { useTranslations } from "next-intl";

import type { LateFee } from "@louez/api/contracts/late-fees";
import {
  Button,
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";

import { BlockedMenuItem } from "./blocked-menu-item";
import { LateFeeHelp } from "./late-fee-help";
import { PaymentTotalRow } from "./payment-total-row";
import { useReservationMoney } from "./use-reservation-money";
import { lateFeeWaiveReasonOf, type LateFeeStanding } from "./util.return-late-fee";

interface LateFeeLedgerBlockProps {
  lateFee: LateFee;
  standing: LateFeeStanding;
  currency: string;
  readOnly: boolean;
  /** Each way to be paid, absent when it cannot be used now. */
  onCapture?: () => void;
  onKeepFromDeposit?: () => void;
  onRequestLink?: () => void;
  onRecord: () => void;
  onEdit: () => void;
  onWaive: () => void;
  /** Adds what was only proposed (due seven days ago or more). */
  onAddSuggested: () => void;
  isPending: boolean;
}

/**
 * The late fees among the payments: owed apart from the rental, so with their
 * own total and what is left of it, the ways to be paid, and their correction
 * in the row's menu, where nothing cancels what the customer already paid.
 * Nothing is collected without one of these buttons.
 */
export const LateFeeLedgerBlock = ({
  lateFee,
  standing,
  currency,
  readOnly,
  onCapture,
  onKeepFromDeposit,
  onRequestLink,
  onRecord,
  onEdit,
  onWaive,
  onAddSuggested,
  isPending,
}: LateFeeLedgerBlockProps) => {
  const t = useTranslations("dashboard.reservations");
  const tTerms = useTranslations("common.lateFee");
  const money = useReservationMoney(currency);
  const { applied, paid, due, suggested, waived } = standing;
  const offered = waived?.reason ? lateFeeWaiveReasonOf(waived.reason) : null;
  const waivedFor = offered ? t(`lateFee.waiveReasons.${offered}`) : waived?.reason;

  const menu = (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              disabled={readOnly}
              render={
                <Button
                  size="icon-xs"
                  touch
                  variant="ghost"
                  className="text-muted-foreground"
                  aria-label={t("lateFee.actions")}
                  data-attr="reservation-detail.late-fee-actions"
                />
              }
            />
          }
        >
          <MoreHorizontal className="size-4" />
        </TooltipTrigger>
        <TooltipContent>{t("lateFee.actions")}</TooltipContent>
      </Tooltip>
      <MenuPopup align="end">
        <MenuItem onClick={onEdit}>
          <Pencil />
          {t("lateFee.edit")}
        </MenuItem>
        {applied <= 0 ? null : paid > 0 ? (
          <BlockedMenuItem
            icon={<X />}
            label={t("lateFee.waive")}
            reason={t("lateFee.waiveBlocked")}
            hint={t("lateFee.belowPaid", { amount: money(paid) })}
          />
        ) : (
          <MenuItem variant="destructive" onClick={onWaive}>
            <X />
            {t("lateFee.waive")}
          </MenuItem>
        )}
      </MenuPopup>
    </Menu>
  );

  return (
    <div id="payment-late-fee" className="min-w-0 scroll-mt-xl space-y-m pt-xl edge-t-s">
      <div className="min-w-0">
        <PaymentTotalRow
          label={
            <span className="inline-flex items-center gap-xs">
              {tTerms("title")}
              <LateFeeHelp
                rule={lateFee.ruleSnapshot}
                currency={currency}
                suggestedOnly={suggested > 0}
              />
            </span>
          }
          value={money(applied)}
          strong
          action={menu}
        />
        {paid > 0 ? (
          <PaymentTotalRow label={t("payment.paid")} value={money(paid)} tone="success" />
        ) : null}
        {applied > 0 ? (
          <PaymentTotalRow
            label={t("counter.money.due")}
            value={money(due)}
            tone={due > 0 ? "warning" : "muted"}
          />
        ) : null}
        {waived ? (
          <p className="text-body-s text-muted-foreground">
            {waivedFor ? t("lateFee.waivedFor", { reason: waivedFor }) : t("lateFee.waived")}
          </p>
        ) : null}
      </div>

      {suggested > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-m corner-l bg-muted p-l text-body-m">
          <span className="min-w-0 flex-1 text-muted-foreground">{t("lateFee.suggested")}</span>
          <Button
            type="button"
            size="sm"
            touch
            variant="outline"
            className="shrink-0 tabular-nums"
            disabled={readOnly}
            isPending={isPending}
            data-attr="reservation-detail.late-fee-add"
            onClick={onAddSuggested}
          >
            {t("lateFee.add", { amount: money(suggested) })}
          </Button>
        </div>
      ) : null}

      {due > 0 ? (
        <div className="flex flex-wrap justify-end gap-m">
          {onCapture ? (
            <Button
              size="sm"
              touch
              variant="outline"
              disabled={readOnly}
              data-attr="reservation-detail.late-fee-capture"
              onClick={onCapture}
            >
              <ShieldCheck data-slot="icon" />
              {t("lateFee.capture")}
            </Button>
          ) : onKeepFromDeposit ? (
            <Button
              size="sm"
              touch
              variant="outline"
              disabled={readOnly}
              data-attr="reservation-detail.late-fee-keep"
              onClick={onKeepFromDeposit}
            >
              <PiggyBank data-slot="icon" />
              {t("lateFee.keep")}
            </Button>
          ) : null}
          {onRequestLink ? (
            <Button
              size="sm"
              touch
              variant="outline"
              disabled={readOnly}
              data-attr="reservation-detail.late-fee-link"
              onClick={onRequestLink}
            >
              <Send data-slot="icon" />
              {t("lateFee.sendLink")}
            </Button>
          ) : null}
          <Button
            size="sm"
            touch
            variant="outline"
            disabled={readOnly}
            data-attr="reservation-detail.late-fee-record"
            onClick={onRecord}
          >
            <Wallet data-slot="icon" />
            {t("payment.record")}
          </Button>
        </div>
      ) : null}
    </div>
  );
};
