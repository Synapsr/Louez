"use client";

import { useState } from "react";

import { Check, ChevronRight, LayoutTemplate, Package, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import { CountryFlag } from "@louez/ui/icons/flags";

import type { ResolvedCustomerFieldTemplate } from "@/lib/customers/customer-field-templates";

import { CustomerFieldTemplatePreviewDialog } from "./customer-field-template-preview-dialog";
import { CUSTOMER_FIELD_TYPE_ICONS } from "./customer-field-type-icon";

interface CustomerFieldTemplateCardProps {
  template: ResolvedCustomerFieldTemplate;
  isAdopted: boolean;
  isPending: boolean;
  /** A tile beside the form: its fields open in a preview before they are added. */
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
  const [previewOpen, setPreviewOpen] = useState(false);

  const flag = template.country && (
    <CountryFlag
      country={template.country}
      countryName={template.name}
      className="h-4 w-6 shrink-0 corner-s [&_img]:size-full [&_svg]:size-full"
    />
  );

  // Beside the form, a template must not read as one of its fields: a dashed,
  // tinted tile with a template glyph, whose fields open before anything is added.
  if (compact) {
    return (
      <>
        <button
          type="button"
          disabled={isAdopted}
          aria-label={t("preview", { name: template.name })}
          onClick={() => setPreviewOpen(true)}
          className="group/template bg-muted/40 hover:bg-muted focus-visible:ring-ring flex h-full w-full items-center gap-m corner-l border border-dashed border-border p-l text-start outline-none transition-colors focus-visible:ring-2 disabled:cursor-default disabled:opacity-60 disabled:hover:bg-muted/40"
        >
          <span className="bg-background text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full edge-s">
            {flag || <LayoutTemplate aria-hidden className="size-4" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-body-m font-heavy">{template.name}</span>
            <span className="text-muted-foreground block text-body-s">
              {t("fieldsCount", { count: template.fields.length })}
            </span>
          </span>
          {isAdopted ? (
            <span className="text-muted-foreground flex shrink-0 items-center gap-xs text-body-s">
              <Check aria-hidden className="size-3.5" />
              {t("adopted")}
            </span>
          ) : (
            <ChevronRight
              aria-hidden
              className="text-muted-foreground size-4 shrink-0 transition-transform group-hover/template:translate-x-0.5"
            />
          )}
        </button>
        <CustomerFieldTemplatePreviewDialog
          template={template}
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          isPending={isPending}
          onAdopt={onAdopt}
        />
      </>
    );
  }

  // The gallery's card: its fields are listed, so "Ajouter" takes it directly.
  return (
    <div className="flex h-full flex-col gap-m corner-l edge-s p-l">
      <div className="flex items-start gap-m">
        {flag && <span className="mt-xxs">{flag}</span>}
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
          <p className="text-muted-foreground text-body-s">{template.description}</p>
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
    </div>
  );
};
