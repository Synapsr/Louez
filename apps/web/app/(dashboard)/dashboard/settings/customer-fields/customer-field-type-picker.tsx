"use client";

import { useState } from "react";

import { LayoutTemplate, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { CUSTOMER_FIELD_TYPES } from "@louez/types";
import { Button, DialogPanel } from "@louez/ui";

import { SearchInput } from "@/components/ui/search-input";

import { CustomerFieldTemplateCard } from "./customer-field-template-card";
import { CustomerFieldTypeCard } from "./customer-field-type-card";
import { useCustomerFieldsBuilder } from "./customer-fields-builder-context";
import { useCustomerFieldTemplates } from "./use-customer-field-templates";
import { matchesPickerQuery } from "./util.customer-field-picker-search";

/** Templates shown while searching: the best few, the gallery holds the rest. */
const MAX_TEMPLATE_RESULTS = 3;

/**
 * The first step of "Ajouter un champ": a search on top that reads what a
 * field is for, not only its name ("taille" finds a number, "décharge" a
 * yes/no, "ski" its template), then the types as rows and the templates that
 * fit. Nothing found: the words typed become a text field's name, in one click.
 */
export const CustomerFieldTypePicker = () => {
  const t = useTranslations("dashboard.settings.customerFields");
  const tCommon = useTranslations("common");
  const { tab, startDraft, setGalleryOpen, setPickerOpen, actions } = useCustomerFieldsBuilder();
  const { templates, suggestions, isAdopted } = useCustomerFieldTemplates(tab);
  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;

  const types = CUSTOMER_FIELD_TYPES.filter((type) =>
    matchesPickerQuery(query, [
      t(`dialog.types.${type}`),
      t(`builder.picker.examples.${tab}.${type}`),
      t(`builder.picker.keywords.${type}`),
    ]),
  );
  const shownTemplates = searching
    ? templates
        .filter((template) =>
          matchesPickerQuery(query, [
            template.name,
            template.description,
            ...template.fields.map((field) => field.label),
          ]),
        )
        .slice(0, MAX_TEMPLATE_RESULTS)
    : suggestions;
  const nothingFound = searching && types.length === 0 && shownTemplates.length === 0;

  return (
    <DialogPanel className="flex flex-col gap-xl">
      <SearchInput
        autoFocus
        value={query}
        placeholder={t("builder.picker.searchPlaceholder")}
        clearLabel={tCommon("search")}
        onChange={(event) => setQuery(event.target.value)}
        onClear={() => setQuery("")}
      />

      {nothingFound ? (
        <div className="flex flex-col items-start gap-m py-l">
          <p className="text-muted-foreground text-body-m">
            {t("builder.picker.noResults", { query: query.trim() })}
          </p>
          <Button type="button" variant="outline" onClick={() => startDraft("text", query.trim())}>
            <Plus aria-hidden />
            {t("builder.picker.createNamed", { query: query.trim() })}
          </Button>
        </div>
      ) : (
        <>
          {types.length > 0 && (
            <section className="flex flex-col gap-s">
              <h3 className="text-muted-foreground px-m text-body-s font-medium">
                {t("builder.picker.types")}
              </h3>
              <div className="grid gap-xxs sm:grid-cols-2">
                {types.map((type) => (
                  <CustomerFieldTypeCard
                    key={type}
                    type={type}
                    scope={tab}
                    onPick={() => startDraft(type)}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="flex flex-col gap-m edge-t-s pt-xl">
            <div className="flex flex-wrap items-center justify-between gap-x-l gap-y-xs">
              <h3 className="text-muted-foreground px-m text-body-s font-medium">
                {suggestions.length > 0 && !searching
                  ? t("builder.picker.suggested")
                  : t("builder.picker.templates")}
              </h3>
              <Button type="button" variant="ghost" size="sm" onClick={() => setGalleryOpen(true)}>
                <LayoutTemplate />
                {t("builder.templates.all")}
              </Button>
            </div>
            {shownTemplates.length > 0 && (
              <div className="grid gap-m sm:grid-cols-3">
                {shownTemplates.map((template) => (
                  <CustomerFieldTemplateCard
                    key={template.id}
                    template={template}
                    compact
                    isAdopted={isAdopted(template)}
                    isPending={actions.isAdopting}
                    onAdopt={(adopted) => {
                      actions.adoptTemplate(adopted);
                      setPickerOpen(false);
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </DialogPanel>
  );
};
