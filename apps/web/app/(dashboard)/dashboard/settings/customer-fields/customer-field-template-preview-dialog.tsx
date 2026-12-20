"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";

import type { ResolvedCustomerFieldTemplate } from "@/lib/customers/customer-field-templates";

import { CUSTOMER_FIELD_TYPE_ICONS } from "./customer-field-type-icon";

interface CustomerFieldTemplatePreviewDialogProps {
  template: ResolvedCustomerFieldTemplate;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isPending: boolean;
  onAdopt: (template: ResolvedCustomerFieldTemplate) => void;
}

/** The fields a template brings, seen before they land in the form: one click to take them. */
export const CustomerFieldTemplatePreviewDialog = ({
  template,
  open,
  onOpenChange,
  isPending,
  onAdopt,
}: CustomerFieldTemplatePreviewDialogProps) => {
  const t = useTranslations("dashboard.settings.customerFields");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{template.name}</DialogTitle>
          <DialogDescription>{template.description}</DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-l">
          <ul className="flex flex-col corner-l edge-s">
            {template.fields.map((field) => {
              const Icon = CUSTOMER_FIELD_TYPE_ICONS[field.type];
              return (
                <li
                  key={field.key}
                  className="flex min-w-0 items-center gap-m px-l py-m not-first:edge-t-s"
                >
                  <span className="bg-muted text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-full">
                    <Icon aria-hidden className="size-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body-m font-medium">{field.label}</p>
                    <p className="text-muted-foreground truncate text-body-s">
                      {field.options && field.options.length > 0
                        ? field.options.join(", ")
                        : [t(`dialog.types.${field.type}`), field.unit].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
          {template.scope === "item" && (
            <p className="text-muted-foreground text-body-s">{t("templates.itemNote")}</p>
          )}
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="ghost" />}>
            {t("deleteDialog.cancel")}
          </DialogClose>
          <Button
            type="button"
            isPending={isPending}
            onClick={() => {
              onAdopt(template);
              onOpenChange(false);
            }}
          >
            <Plus aria-hidden />
            {t("templates.adoptCount", { count: template.fields.length })}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
