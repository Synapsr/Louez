"use client";

import { useFormatter, useTranslations } from "next-intl";

import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";

import type { SigningSummary } from "@/lib/signing/signing-summary";

/** What the document says, at a glance: the contract's terms, or the report's findings. */
export const SigningSummaryList = ({ summary }: { summary: SigningSummary }) => {
  const t = useTranslations("signing");
  const format = useFormatter();
  const timeZone = summary.timezone ?? undefined;

  if (summary.kind === "contract") {
    const money = (value: number) =>
      format.number(value, { style: "currency", currency: summary.currency });
    const date = (value: Date) =>
      format.dateTime(value, { dateStyle: "medium", timeStyle: "short", timeZone });
    return (
      <DescriptionList>
        <DescriptionItem>
          <DescriptionTerm>{t("period")}</DescriptionTerm>
          <DescriptionDetails>
            {date(summary.startDate)} → {date(summary.endDate)}
          </DescriptionDetails>
        </DescriptionItem>
        {summary.items.map((item) => (
          <DescriptionItem key={item.id}>
            <DescriptionTerm>
              {item.quantity > 1 ? `${item.quantity} × ${item.name}` : item.name}
            </DescriptionTerm>
            <DescriptionDetails>{money(item.totalPrice)}</DescriptionDetails>
          </DescriptionItem>
        ))}
        <DescriptionItem>
          <DescriptionTerm>{t("total")}</DescriptionTerm>
          <DescriptionDetails>{money(summary.total)}</DescriptionDetails>
        </DescriptionItem>
        {summary.deposit > 0 && (
          <DescriptionItem>
            <DescriptionTerm>{t("deposit")}</DescriptionTerm>
            <DescriptionDetails>{money(summary.deposit)}</DescriptionDetails>
          </DescriptionItem>
        )}
      </DescriptionList>
    );
  }

  return (
    <DescriptionList>
      {summary.items.map((item) => (
        <DescriptionItem key={item.id}>
          <DescriptionTerm>
            {item.name}
            {item.notes && (
              <span className="block text-body-s text-muted-foreground">{item.notes}</span>
            )}
          </DescriptionTerm>
          <DescriptionDetails>
            {item.condition ? t(`conditions.${item.condition}`) : "—"}
          </DescriptionDetails>
        </DescriptionItem>
      ))}
      <DescriptionItem>
        <DescriptionTerm>{t("damage")}</DescriptionTerm>
        <DescriptionDetails>
          {summary.hasDamage ? (summary.damageDescription ?? t("damageFound")) : t("noDamage")}
        </DescriptionDetails>
      </DescriptionItem>
    </DescriptionList>
  );
};
