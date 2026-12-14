"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@louez/ui";

import { InfoCallout } from "@/components/dashboard/info-callout";
import type { CustomerFieldTemplateGroup } from "@/lib/customers/customer-field-templates";

import { CustomerFieldTemplateCard } from "./customer-field-template-card";
import { useCustomerFieldsBuilder } from "./customer-fields-builder-context";
import { useCustomerFieldTemplates } from "./use-customer-field-templates";

const GROUPS: CustomerFieldTemplateGroup[] = ["general", "country", "activity"];

/** Every template of the tab shown, by group; the store's country opens first when it has one. */
export const CustomerFieldTemplatesDialog = () => {
  const t = useTranslations("dashboard.settings.customerFields.templates");
  const tPicker = useTranslations("dashboard.settings.customerFields.builder.picker");
  const { tab, galleryOpen, setGalleryOpen, setPickerOpen, actions } = useCustomerFieldsBuilder();
  const { templates, suggestions, isAdopted } = useCustomerFieldTemplates(tab);
  const groups = GROUPS.filter((group) => templates.some((template) => template.group === group));
  const defaultGroup =
    suggestions.find((template) => template.group === "country")?.group ?? groups[0];

  return (
    <Dialog open={galleryOpen} onOpenChange={setGalleryOpen}>
      <DialogPopup className="sm:max-w-5xl">
        <DialogHeader>
          {/* Back to "Ajouter un champ": a template is not the only way on. */}
          <button
            type="button"
            onClick={() => {
              setGalleryOpen(false);
              setPickerOpen(true);
            }}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -ms-xs inline-flex w-fit items-center gap-s corner-s px-xs text-body-s font-medium outline-none focus-visible:ring-2"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            {tPicker("title")}
          </button>
          <DialogTitle>{t("dialogTitle")}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-xl">
          {/* Mounted per opening, so it starts on the right group for the tab shown. */}
          <Tabs key={tab} defaultValue={defaultGroup}>
            {groups.length > 1 && (
              <TabsList variant="underline">
                {groups.map((group) => (
                  <TabsTab key={group} value={group}>
                    {t(`groups.${group}`)}
                  </TabsTab>
                ))}
              </TabsList>
            )}
            {groups.map((group) => (
              <TabsPanel key={group} value={group} className="pt-xl">
                <div className="grid gap-l sm:grid-cols-2 lg:grid-cols-3">
                  {templates
                    .filter((template) => template.group === group)
                    .map((template) => (
                      <CustomerFieldTemplateCard
                        key={template.id}
                        template={template}
                        isPending={actions.isAdopting}
                        isAdopted={isAdopted(template)}
                        onAdopt={actions.adoptTemplate}
                      />
                    ))}
                </div>
              </TabsPanel>
            ))}
          </Tabs>
          <InfoCallout>{t("privacyNote")}</InfoCallout>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
};
