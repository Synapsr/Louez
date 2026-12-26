"use client";

import { useTranslations } from "next-intl";

import type { PaymentInstructions } from "@louez/types";
import { WalletIcon } from "@louez/ui/icons";

import { CatalogTile } from "@/components/dashboard/catalog-tile";

import { INSTRUCTIONS_HREF } from "./util.payment-processors";

interface DirectPaymentTileProps {
  instructions: PaymentInstructions | null;
}

/** How customers pay with no processor at all: a transfer, cash, the store's own link. */
export const DirectPaymentTile = ({ instructions }: DirectPaymentTileProps) => {
  const t = useTranslations("dashboard.settings.payments.instructions");
  return (
    <CatalogTile
      href={INSTRUCTIONS_HREF}
      icon={WalletIcon}
      name={t("title")}
      description={t("summary")}
      status={instructions?.text || instructions?.link ? { label: t("on") } : undefined}
    />
  );
};
