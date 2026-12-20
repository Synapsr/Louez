"use client";

import { useTranslations } from "next-intl";

import type { CustomerFieldScope, CustomerFieldType } from "@louez/types";
import { IconTile } from "@louez/ui/components/icon-tile";

import { CUSTOMER_FIELD_TYPE_ICONS } from "./customer-field-type-icon";

interface CustomerFieldTypeCardProps {
  type: CustomerFieldType;
  /** The example reads differently for a customer and for a rented unit. */
  scope: CustomerFieldScope;
  onPick: () => void;
}

/** One field type in the picker: its icon, its name and what it is typically used for. */
export const CustomerFieldTypeCard = ({ type, scope, onPick }: CustomerFieldTypeCardProps) => {
  const t = useTranslations("dashboard.settings.customerFields");
  const Icon = CUSTOMER_FIELD_TYPE_ICONS[type];

  return (
    <button
      type="button"
      // A row, no frame of its own: the list reads as one, the hover marks the line.
      className="hover:bg-accent focus-visible:bg-accent focus-visible:ring-ring flex min-w-0 items-center gap-l corner-l p-m text-left outline-none transition-colors focus-visible:ring-2"
      onClick={onPick}
    >
      <IconTile size="sm" tone="muted">
        <Icon />
      </IconTile>
      <span className="flex min-w-0 flex-col">
        <span className="text-body-m font-heavy">{t(`dialog.types.${type}`)}</span>
        <span className="text-muted-foreground truncate text-body-s">
          {t(`builder.picker.examples.${scope}.${type}`)}
        </span>
      </span>
    </button>
  );
};
