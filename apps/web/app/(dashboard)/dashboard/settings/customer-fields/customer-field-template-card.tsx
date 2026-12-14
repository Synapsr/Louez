"use client";

import { Check, Package, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import { CountryFlag } from "@louez/ui/icons/flags";

import type { ResolvedCustomerFieldTemplate } from "@/lib/customers/customer-field-templates";

import { CUSTOMER_FIELD_TYPE_ICONS } from "./customer-field-type-icon";

interface CustomerFieldTemplateCardProps {
  template: ResolvedCustomerFieldTemplate;
  isAdopted: boolean;
  isPending: boolean;
  compact?: boolean;
  onAdopt: (template: ResolvedCustomerFieldTemplate) => void;
}

/** One template: what it is for, the fields it brings, one button to take it. */
export const CustomerFieldTemplateCard = ({
  template,
  isAdopted,
  isPending,
  compact = false,
  onAdopt,
}: CustomerFieldTemplateCardProps) => {
  const t = useTranslations("dashboard.settings.customerFields.templates");

  // A light card: the name and its "Ajouter" on one line, then what it brings.
  return (
    <div className="flex h-full flex-col gap-m corner-l edge-s p-l">
      <div className="flex items-start gap-m">
        {template.country && (
          <CountryFlag
            country={template.country}
            countryName={template.name}
            className="mt-xxs h-4 w-6 shrink-0 corner-s [&_img]:size-full [&_svg]:size-full"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-m gap-y-xs">
            <p className="text-body-m font-heavy">{template.name}</p>
            {/* Its values go on each rented unit: worth knowing before adding it. */}
            {template.scope === "item" && (
              <Badge variant="secondary" size="sm">
                <Package aria-hidden />
                {t("perItem")}
              </Badge>
            )}
          </div>
          <p className="text-muted-foreground text-body-s">
            {compact ? t("fieldsCount", { count: template.fields.length }) : template.description}
          </p>
        </div>
        <Button
          type="button"
          size="xs"
          variant={isAdopted ? "ghost" : "secondary"}
          disabled={isAdopted || isPending}
          className="shrink-0"
          onClick={() => onAdopt(template)}
        >
          {isAdopted ? <Check aria-hidden /> : <Plus aria-hidden />}
          {isAdopted ? t("adopted") : t("adopt")}
        </Button>
      </div>
      {!compact && (
        <ul className="text-muted-foreground flex flex-wrap gap-x-l gap-y-xxs text-body-s">
          {template.fields.map((field) => {
            const Icon = CUSTOMER_FIELD_TYPE_ICONS[field.type];
            return (
              <li key={field.key} className="flex min-w-0 items-center gap-s">
                <Icon className="size-3.5 shrink-0" />
                <span className="truncate">{field.label}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
