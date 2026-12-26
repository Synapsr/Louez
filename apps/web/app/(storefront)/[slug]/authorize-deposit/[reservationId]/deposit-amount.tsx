"use client";

import { useTranslations } from "next-intl";

import { Price } from "@/components/storefront/ui/price";

/** The deposit asked, above what the customer does about it. */
export const DepositAmount = ({ amount }: { amount: number }) => {
  const t = useTranslations("storefront.authorizeDeposit");
  return (
    <div className="flex flex-col items-center gap-xs corner-xl bg-muted p-xl text-center">
      <span className="text-body-s text-muted-foreground">{t("depositAmount")}</span>
      <Price amount={amount} size="xl" />
    </div>
  );
};
