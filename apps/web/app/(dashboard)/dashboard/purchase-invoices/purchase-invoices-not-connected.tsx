import Link from "next/link";

import { getTranslations } from "next-intl/server";

import { Button } from "@louez/ui";
import { InvoiceLineIcon, StatusConfirmedLineIcon } from "@louez/ui/icons";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";

/**
 * Without a Super PDP enrollment no supplier invoice can ever land here, so
 * the inbox shows the one thing that changes that instead of an empty table:
 * the dashboard's empty state with its button, then, quietly, the deadline
 * (the one Réglages → Facturation gives too) and what happens once connected.
 */
export const PurchaseInvoicesNotConnected = async () => {
  const t = await getTranslations("dashboard.purchaseInvoices.notConnected");

  const notes = [
    { icon: StatusConfirmedLineIcon, title: t("deadlineTitle"), text: t("deadlineDescription") },
    { icon: InvoiceLineIcon, title: null, text: t("howItWorks") },
  ];

  return (
    <div className="space-y-xl">
      <HomeEmptyState
        illustration="invoices"
        title={t("title")}
        description={t("description")}
        action={
          <Button render={<Link href="/dashboard/settings/invoicing" />} touch>
            {t("connectAction")}
          </Button>
        }
      />
      <ul className="divide-border/70 mx-auto max-w-lg divide-y edge-t-s border-border/70">
        {notes.map((note) => (
          <li key={note.text} className="flex gap-l py-l text-body-m">
            <note.icon aria-hidden className="text-muted-foreground mt-xxs size-4.5 shrink-0" />
            <p className="text-muted-foreground text-pretty">
              {note.title && <span className="text-foreground font-medium">{note.title}. </span>}
              {note.text}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
};
