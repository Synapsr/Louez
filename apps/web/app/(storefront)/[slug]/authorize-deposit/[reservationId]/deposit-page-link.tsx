"use client";

import { useMutation } from "@tanstack/react-query";
import { InfoIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, Button } from "@louez/ui";

import type { OnlineDepositWay } from "@/lib/reservations/util.customer-deposit";

import { type DepositAuthorizationError, openDepositCheckout } from "./actions";
import { DepositAmount } from "./deposit-amount";
import { DEPOSIT_ERROR_KEYS } from "./util.deposit-error-keys";

interface DepositPageLinkProps {
  slug: string;
  reservationId: string;
  token: string;
  depositAmount: number;
  way: OnlineDepositWay;
  processorName: string;
}

const INFO = {
  hold: "infoBox",
  imprint: "imprintInfo",
  pay: "payInfo",
} as const satisfies Record<OnlineDepositWay, string>;

/** What happens to the deposit, then the way to the page of the store's own processor. */
export const DepositPageLink = ({
  slug,
  reservationId,
  token,
  depositAmount,
  way,
  processorName,
}: DepositPageLinkProps) => {
  const t = useTranslations("storefront.authorizeDeposit");
  const checkout = useMutation({
    mutationFn: async (): Promise<DepositAuthorizationError | null> => {
      const opened = await openDepositCheckout({ slug, reservationId, token });
      if (!opened.ok) return opened.error;
      window.location.assign(opened.url);
      return null;
    },
  });
  const refusal = checkout.data ?? (checkout.isError ? "payment_intent_creation_failed" : null);
  // Kept busy until the browser leaves.
  const leaving = checkout.isPending || checkout.data === null;

  return (
    <div className="flex flex-col gap-xl">
      <DepositAmount amount={depositAmount} />
      <Alert>
        <InfoIcon className="size-4" />
        <AlertDescription>{t(INFO[way], { processor: processorName })}</AlertDescription>
      </Alert>
      {refusal ? (
        <Alert variant="error">
          <AlertDescription>{t(DEPOSIT_ERROR_KEYS[refusal])}</AlertDescription>
        </Alert>
      ) : null}
      <Button size="xl" className="w-full" isPending={leaving} onClick={() => checkout.mutate()}>
        {t("continueTo", { name: processorName })}
      </Button>
    </div>
  );
};
