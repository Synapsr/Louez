import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";

import {
  resolveReceivedInvoiceActionVariant,
  type ReceivedInvoiceAction,
} from "./util.purchase-invoices";

type PurchaseInvoiceActionBadgeProps = {
  ourAction: ReceivedInvoiceAction;
};

/** What the store itself has already declared to the PDP network. */
export const PurchaseInvoiceActionBadge = ({ ourAction }: PurchaseInvoiceActionBadgeProps) => {
  const t = useTranslations("dashboard.purchaseInvoices.ourActions");

  return <Badge variant={resolveReceivedInvoiceActionVariant(ourAction)}>{t(ourAction)}</Badge>;
};
