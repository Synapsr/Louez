"use client";

import type { ReactNode } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Checkbox, Label } from "@louez/ui";

import type { PartialReturnEmailOption as EmailOption } from "./util.partial-returns";

interface PartialReturnEmailOptionProps {
  option: EmailOption;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  /** "See the e-mail", beside the option while it is ticked. */
  emailPreview?: ReactNode;
}

/**
 * "Notify the customer by email": on by default when the store's partial
 * return e-mail is on and the customer has an address; greyed out with why
 * otherwise. The store unticks it when the customer, at the counter, wants none.
 */
export const PartialReturnEmailOption = ({
  option,
  checked,
  onCheckedChange,
  disabled = false,
  emailPreview,
}: PartialReturnEmailOptionProps) => {
  const t = useTranslations("dashboard.reservations.partialReturn");
  const available = option === "available";

  return (
    <div className="space-y-xxs corner-m edge-s p-l" data-email-option={option}>
      <div className="flex items-center gap-m">
        <Label className="flex min-h-9 flex-1 items-center gap-l">
          <Checkbox
            checked={available && checked}
            disabled={!available || disabled}
            onCheckedChange={(next) => onCheckedChange(next === true)}
          />
          <span className="text-body-m font-medium">{t("notifyCustomer")}</span>
        </Label>
        {available && checked ? emailPreview : null}
      </div>
      <p className="ps-[calc(1.125rem+var(--space-l))] text-body-s text-muted-foreground sm:ps-[calc(1rem+var(--space-l))]">
        {option === "turned_off" ? (
          <>
            {t("notifyTurnedOff")}{" "}
            <Link
              href="/dashboard/settings/notifications"
              className="text-foreground underline underline-offset-2"
            >
              {t("notifySettingsLink")}
            </Link>
          </>
        ) : option === "no_email" ? (
          t("notifyNoEmail")
        ) : (
          t("notifyHelp")
        )}
      </p>
    </div>
  );
};
