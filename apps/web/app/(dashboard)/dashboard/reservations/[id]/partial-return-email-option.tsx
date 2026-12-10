"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Checkbox, Label } from "@louez/ui";

import type { PartialReturnEmailOption as EmailOption } from "./util.partial-returns";

interface PartialReturnEmailOptionProps {
  option: EmailOption;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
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
}: PartialReturnEmailOptionProps) => {
  const t = useTranslations("dashboard.reservations.partialReturn");
  const available = option === "available";

  return (
    <div className="space-y-1 rounded-lg border p-3" data-email-option={option}>
      <Label className="flex min-h-9 items-center gap-3">
        <Checkbox
          checked={available && checked}
          disabled={!available || disabled}
          onCheckedChange={(next) => onCheckedChange(next === true)}
        />
        <span className="text-sm font-medium">{t("notifyCustomer")}</span>
      </Label>
      <p className="text-muted-foreground pl-7 text-xs">
        {option === "turned_off" ? (
          <>
            {t("notifyTurnedOff")}{" "}
            <Link
              href="/dashboard/settings/notifications"
              className="text-primary underline-offset-2 hover:underline"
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
