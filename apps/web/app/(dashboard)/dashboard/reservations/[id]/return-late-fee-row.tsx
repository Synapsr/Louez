"use client";

import { useEffect, useId, useRef } from "react";
import { useTranslations } from "next-intl";

import { Button, Input, Label, Skeleton } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { getCurrencySymbol } from "@louez/utils";

import { DecimalInput } from "@/components/dashboard/decimal-input";
import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";
import { useLateFeeWords } from "@/hooks/use-late-fee-words";

import { LateFeeHelp } from "./late-fee-help";
import { LateFeeWaiveMenu } from "./late-fee-waive-menu";
import { useReservationMoney } from "./use-reservation-money";
import type { ReturnLateFeeField } from "./use-return-late-fee";
import { LATE_FEE_BY_RULE, lateFeeWaiveReasonOf } from "./util.return-late-fee";

interface ReturnLateFeeRowProps {
  field: ReturnLateFeeField;
  currency: string;
  disabled?: boolean;
}

/**
 * The late fee of a return being recorded: how late, the amount the return
 * records, corrected in place, and its cancellation with a reason. Nothing
 * for a return on time.
 */
export const ReturnLateFeeRow = ({ field, currency, disabled = false }: ReturnLateFeeRowProps) => {
  const t = useTranslations("dashboard.reservations.lateFee");
  const tTerms = useTranslations("common.lateFee");
  const money = useReservationMoney(currency);
  const { late } = useLateFeeWords(currency);
  const amountId = useId();
  const reasonId = useId();
  const { fee, choice, rule, choose, reading, failed, retry } = field;
  const customReason = choice.kind === "waived" && choice.custom;
  const reasonInput = useRef<HTMLInputElement>(null);
  // Once the menu it was chosen from is gone, which takes the focus back as it closes.
  useEffect(() => {
    if (!customReason) return;
    const frame = requestAnimationFrame(() => reasonInput.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [customReason]);

  // Unread, the return would record an amount nobody saw: the dialog waits for it.
  if (failed) return <QueryErrorState variant="inline" onRetry={retry} />;
  if (fee.state === "none") {
    return reading ? (
      <div className="flex min-h-8 items-center justify-between gap-l text-body-m">
        <span className="text-muted-foreground">{tTerms("title")}</span>
        <Skeleton className="h-4 w-16" />
      </div>
    ) : null;
  }

  const title = `${tTerms("title")} · ${late(fee.lateMinutes)}`;
  const offered = choice.kind === "waived" ? lateFeeWaiveReasonOf(choice.reason) : null;

  return (
    <div className="space-y-xs" aria-busy={reading}>
      <div className="flex min-h-8 items-center justify-between gap-l text-body-m">
        <div className="flex min-w-0 items-center gap-xs">
          {fee.state === "charged" ? (
            <Label
              htmlFor={amountId}
              className="text-body-m font-regular text-muted-foreground sm:text-body-m"
            >
              {title}
            </Label>
          ) : (
            <span className="text-muted-foreground">{title}</span>
          )}
          {rule ? (
            <LateFeeHelp
              rule={rule}
              currency={currency}
              suggestedOnly={fee.state === "suggested"}
            />
          ) : null}
        </div>
        {fee.state === "charged" ? (
          <div className="w-28 shrink-0">
            <DecimalInput
              id={amountId}
              value={fee.amount}
              onChange={(amount) => choose({ kind: "amount", amount: amount ?? 0 })}
              invalid={fee.aboveCap !== null || fee.zeroTyped}
              suffix={getCurrencySymbol(currency)}
            />
          </div>
        ) : fee.state === "suggested" ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            touch
            className="shrink-0 tabular-nums"
            disabled={disabled || reading}
            onClick={() => choose({ kind: "amount", amount: fee.computed })}
          >
            {t("add", { amount: money(fee.computed) })}
          </Button>
        ) : (
          <span className="shrink-0 text-muted-foreground">{t("waived")}</span>
        )}
      </div>

      {fee.aboveCap !== null ? (
        <FieldError className="text-end text-body-s">
          {t("aboveCap", { amount: money(fee.aboveCap) })}
        </FieldError>
      ) : fee.zeroTyped ? (
        <FieldError className="text-end text-body-s">{t("zeroNeedsReason")}</FieldError>
      ) : null}

      {fee.state === "suggested" ? (
        <p className="text-body-s text-muted-foreground">{t("suggested")}</p>
      ) : fee.state === "charged" ? (
        fee.computed > 0 || fee.amount > 0 ? (
          <div className="flex justify-end">
            <LateFeeWaiveMenu
              disabled={disabled}
              onWaive={(reason) =>
                choose({ kind: "waived", reason: reason ?? "", custom: reason === null })
              }
            />
          </div>
        ) : null
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-m">
          {customReason ? (
            <>
              <Label htmlFor={reasonId} className="sr-only">
                {t("reason")}
              </Label>
              <Input
                id={reasonId}
                ref={reasonInput}
                autoComplete="off"
                maxLength={255}
                placeholder={t("reasonPlaceholder")}
                value={choice.reason}
                disabled={disabled}
                onChange={(event) =>
                  choose({ kind: "waived", reason: event.target.value, custom: true })
                }
                className="min-w-0 flex-1"
              />
            </>
          ) : (
            <span className="text-body-s text-muted-foreground">
              {offered ? t(`waiveReasons.${offered}`) : null}
            </span>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            touch
            className="-me-m text-muted-foreground"
            disabled={disabled}
            onClick={() => choose(LATE_FEE_BY_RULE)}
          >
            {t("restore")}
          </Button>
        </div>
      )}
    </div>
  );
};
