"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { LATE_FEE_WAIVE_REASONS } from "@louez/api/contracts/late-fees";
import { Button, Menu, MenuItem, MenuPopup, MenuTrigger } from "@louez/ui";

interface LateFeeWaiveMenuProps {
  /** One of the offered reasons, or null for the store's own words. */
  onWaive: (reason: string | null) => void;
  disabled?: boolean;
}

/** "Cancel the fees": the reasons, one tap each, then the store's own words. */
export const LateFeeWaiveMenu = ({ onWaive, disabled = false }: LateFeeWaiveMenuProps) => {
  const t = useTranslations("dashboard.reservations.lateFee");
  return (
    <Menu>
      <MenuTrigger
        disabled={disabled}
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            touch
            className="-me-m text-muted-foreground"
            data-attr="reservation-detail.late-fee-waive"
          />
        }
      >
        {t("waive")}
        <ChevronDown data-slot="icon" />
      </MenuTrigger>
      <MenuPopup align="end">
        {LATE_FEE_WAIVE_REASONS.map((reason) => (
          <MenuItem key={reason} onClick={() => onWaive(reason)}>
            {t(`waiveReasons.${reason}`)}
          </MenuItem>
        ))}
        <MenuItem onClick={() => onWaive(null)}>{t("waiveReasons.other")}</MenuItem>
      </MenuPopup>
    </Menu>
  );
};
