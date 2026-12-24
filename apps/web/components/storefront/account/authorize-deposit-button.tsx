"use client";

import { useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { ShieldCheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

import type { OnlineDepositWay } from "@/lib/reservations/util.customer-deposit";
import { createDepositAuthorizationLink } from "@/app/(storefront)/[slug]/account/reservations/[reservationId]/actions";

export interface AuthorizeDepositButtonProps {
  storeSlug: string;
  reservationId: string;
  way: OnlineDepositWay;
  /** Who blocks or takes the deposit, by its name. */
  processorName: string;
}

const HELP = {
  hold: "authorizeHelp",
  imprint: "imprintHelp",
  pay: "payHelp",
} as const satisfies Record<OnlineDepositWay, string>;

/**
 * Mints a short-lived link to the store's deposit page and follows it. The page
 * itself owns the card form, or leads to the processor's: this stays a plain redirect.
 */
export const AuthorizeDepositButton = ({
  storeSlug,
  reservationId,
  way,
  processorName,
}: AuthorizeDepositButtonProps) => {
  const t = useTranslations("storefront.account.depositCard");
  const [failed, setFailed] = useState(false);

  const authorize = useMutation({
    mutationFn: async () => {
      const result = await createDepositAuthorizationLink(storeSlug, reservationId);
      if ("url" in result) return result.url;
      throw new Error(result.error);
    },
    onMutate: () => setFailed(false),
    onSuccess: (url) => window.location.assign(url),
    onError: () => setFailed(true),
  });

  return (
    <div className="flex flex-col gap-m">
      <Button
        size="xl"
        className="w-full"
        isPending={authorize.isPending}
        onClick={() => authorize.mutate()}
      >
        <ShieldCheckIcon data-slot="icon" />
        {way === "pay" ? t("pay") : t("authorize")}
      </Button>
      <p className="text-center text-body-s text-muted-foreground">
        {t(HELP[way], { processor: processorName })}
      </p>
      {failed ? <FieldError role="alert">{t("authorizeError")}</FieldError> : null}
    </div>
  );
};
