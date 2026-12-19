"use client";

import { useState } from "react";

import { CreditCardIcon, DownloadIcon, PenLineIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

import { ReservationConfirmDialog } from "@/components/storefront/account/reservation-confirm-dialog";
import { useReservationActions } from "@/components/storefront/account/use-reservation-actions";
import type { ReservationActions as ReservationActionSet } from "@/lib/reservations/util.reservation-actions";

interface ReservationActionsProps {
  storeSlug: string;
  reservationId: string;
  hasPayment?: boolean;
  /** Part of the rental is paid: the pay button settles the balance. */
  paysBalance?: boolean;
  readOnly?: boolean;
  onAcceptQuote?: () => void;
  actions: ReservationActionSet;
  /** Absolute contract URL; a plain link so the browser handles the PDF. */
  contractHref: string;
}

type PendingDialog = "accept" | "decline" | "cancel" | "sign" | null;

/**
 * The single actions zone of a reservation: one primary button (accept
 * the quote, pay, else sign) and its secondaries, sitting in the page's status bar.
 * Nothing renders when the customer has nothing to do and no contract to
 * download.
 */
export const ReservationActions = ({
  storeSlug,
  reservationId,
  actions,
  contractHref,
  hasPayment = false,
  paysBalance = false,
  readOnly = false,
  onAcceptQuote,
}: ReservationActionsProps) => {
  const t = useTranslations("storefront.account");
  const tCommon = useTranslations("common");
  const [dialog, setDialog] = useState<PendingDialog>(null);
  const { pay, accept, decline, cancel, sign, error } = useReservationActions({
    storeSlug,
    reservationId,
    hasPayment,
    readOnly,
    onAcceptQuote,
  });

  const hasAnything =
    actions.canCancelRequest ||
    actions.canAcceptQuote ||
    actions.canPay ||
    actions.canSign ||
    actions.canDownloadContract;
  if (!hasAnything && !error) return null;

  const isBusy =
    pay.isPending || accept.isPending || decline.isPending || cancel.isPending || sign.isPending;
  const closeDialog = () => setDialog(null);

  return (
    <div className="flex flex-col gap-m sm:shrink-0 sm:items-end">
      <div className="flex flex-col gap-m sm:flex-row sm:flex-wrap">
        {actions.canCancelRequest ? (
          <Button
            size="xl"
            variant="outline"
            className="w-full sm:h-10 sm:w-auto"
            disabled={isBusy}
            onClick={() => setDialog("cancel")}
          >
            {t("cancellation.action")}
          </Button>
        ) : null}
        {actions.canAcceptQuote ? (
          <>
            <Button
              size="xl"
              className="w-full sm:h-10 sm:w-auto"
              disabled={isBusy}
              data-demo-target="portal-accept-quote"
              onClick={() => setDialog("accept")}
            >
              {t("quote.accept")}
            </Button>
            <Button
              size="xl"
              variant="outline"
              className="w-full sm:h-10 sm:w-auto"
              disabled={isBusy}
              onClick={() => setDialog("decline")}
            >
              {t("quote.decline")}
            </Button>
          </>
        ) : null}

        {actions.canPay ? (
          <Button
            size="xl"
            className="w-full sm:h-10 sm:w-auto"
            isPending={pay.isPending}
            disabled={isBusy}
            data-demo-target="portal-pay"
            onClick={() => pay.mutate()}
          >
            <CreditCardIcon data-slot="icon" />
            {t(paysBalance ? "payBalance" : "payNow")}
          </Button>
        ) : null}

        {actions.canSign ? (
          <Button
            size="xl"
            variant={actions.canPay || actions.canAcceptQuote ? "outline" : "default"}
            className="w-full sm:h-10 sm:w-auto"
            disabled={isBusy}
            onClick={() => setDialog("sign")}
          >
            <PenLineIcon data-slot="icon" />
            {t("signContract")}
          </Button>
        ) : null}

        {actions.canDownloadContract ? (
          <Button
            size="xl"
            variant={actions.canPay ? "ghost" : "outline"}
            className="w-full sm:h-10 sm:w-auto"
            data-demo-target="portal-contract"
            render={
              <a
                href={contractHref}
                onClick={readOnly ? (event) => event.preventDefault() : undefined}
              />
            }
          >
            <DownloadIcon data-slot="icon" />
            {t("downloadContract")}
          </Button>
        ) : null}
      </div>

      {error ? (
        <FieldError role="alert" className="max-w-sm">
          {error}
        </FieldError>
      ) : null}

      <ReservationConfirmDialog
        modal={!readOnly}
        open={dialog === "cancel"}
        onOpenChange={(open) => {
          if (!cancel.isPending) setDialog(open ? "cancel" : null);
        }}
        title={t("cancellation.title")}
        description={t(hasPayment ? "cancellation.paymentDescription" : "cancellation.description")}
        cancelLabel={t("cancellation.keep")}
        confirmLabel={t("cancellation.confirm")}
        destructive
        isPending={cancel.isPending}
        onConfirm={() => cancel.mutate(undefined, { onSettled: closeDialog })}
      />
      <ReservationConfirmDialog
        modal={!readOnly}
        open={dialog === "sign"}
        onOpenChange={(open) => {
          if (!sign.isPending) setDialog(open ? "sign" : null);
        }}
        title={t("signContractTitle")}
        description={t.rich("signContractConfirmation", {
          contract: (chunks) => (
            <a
              href={contractHref}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2"
            >
              {chunks}
            </a>
          ),
        })}
        cancelLabel={tCommon("cancel")}
        confirmLabel={t("confirmSign")}
        isPending={sign.isPending}
        onConfirm={() => sign.mutate(undefined, { onSettled: closeDialog })}
      />
      <ReservationConfirmDialog
        modal={!readOnly}
        open={dialog === "accept"}
        onOpenChange={(open) => (open ? setDialog("accept") : closeDialog())}
        title={t("quote.acceptTitle")}
        description={t("quote.acceptDescription")}
        cancelLabel={t("quote.cancel")}
        confirmLabel={t("quote.confirmAccept")}
        isPending={accept.isPending}
        onConfirm={() => accept.mutate(undefined, { onSettled: closeDialog })}
      />
      <ReservationConfirmDialog
        modal={!readOnly}
        open={dialog === "decline"}
        onOpenChange={(open) => (open ? setDialog("decline") : closeDialog())}
        title={t("quote.declineTitle")}
        description={t("quote.declineDescription")}
        cancelLabel={t("quote.cancel")}
        confirmLabel={t("quote.confirmDecline")}
        destructive
        isPending={decline.isPending}
        onConfirm={() => decline.mutate(undefined, { onSettled: closeDialog })}
      />
    </div>
  );
};
