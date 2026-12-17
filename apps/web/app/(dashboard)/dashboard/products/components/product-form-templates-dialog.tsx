"use client";

import { useState } from "react";

import {
  BatteryCharging,
  Bike,
  Camera,
  Castle,
  Flame,
  GraduationCap,
  LayoutTemplate,
  type LucideIcon,
  Map as MapIcon,
  MountainSnow,
  Sailboat,
  Speaker,
  Sun,
  Truck,
} from "lucide-react";
import { useTranslations } from "next-intl";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogTitle,
  Button,
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { TriangleAlertIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import type { ProductFormComponentApi, ProductFormValues } from "../types";
import { getStockOption, getStockOptionFields } from "../utils/util.product-kind-choices";
import {
  PRODUCT_TEMPLATES,
  type ProductTemplate,
  type ProductTemplateId,
  matchProductTemplate,
} from "../utils/util.product-templates";

interface ProductFormTemplatesDialogProps {
  form: ProductFormComponentApi;
  watchedValues: ProductFormValues;
  disabled?: boolean;
  onOpened: () => void;
  onApplied: (id: ProductTemplateId) => void;
}

/**
 * The products each template is for, drawn: what the rental company rents
 * speaks before any word. Numbered items repeat one product, each with its
 * number.
 */
const TEMPLATE_PRODUCTS: Record<ProductTemplate["id"], readonly LucideIcon[]> = {
  identical_items: [Bike, Sailboat, MountainSnow],
  numbered_items: [Bike, Bike, Bike],
  flat_rate: [Castle, Camera, Speaker],
  service: [GraduationCap, MapIcon, Truck],
  consumable: [Sun, Flame, BatteryCharging],
};

/**
 * « Modèles », beside a new product's title: what the rental company rents, in
 * its own words and drawn, rather than « suivi par unité » or « forfait »: the
 * example products lead each tile, how it is priced and counted follows in
 * one quiet line. Picking one
 * sets the pricing kind (by the day when it turns a flat price into a
 * duration) and the stock option; the name, the photos, the description and
 * the price stay as they are. Leaving unit tracking with units entered asks
 * first.
 */
export const ProductFormTemplatesDialog = ({
  form,
  watchedValues,
  disabled = false,
  onOpened,
  onApplied,
}: ProductFormTemplatesDialogProps) => {
  const t = useTranslations("dashboard.products.form.templates");
  const tForm = useTranslations("dashboard.products.form");
  const [open, setOpen] = useState(false);
  // A template leaving unit tracking, with units entered: confirmed first,
  // as the stock options ask (`useStockOptionChooser`).
  const [pendingTemplate, setPendingTemplate] = useState<ProductTemplate | null>(null);
  const current = matchProductTemplate(watchedValues.pricingKind, getStockOption(watchedValues));
  const unitCount = watchedValues.units?.length ?? 0;

  const apply = (template: ProductTemplate) => {
    const fields = getStockOptionFields(template.stock);
    // Into duration pricing from a flat price: by the day. A product already
    // priced by duration keeps the base period chosen.
    if (template.pricingKind === "duration" && watchedValues.pricingKind !== "duration") {
      form.setFieldValue("basePriceDuration", {
        ...watchedValues.basePriceDuration,
        duration: 1,
        unit: "day",
      });
    }
    form.setFieldValue("pricingKind", template.pricingKind);
    // Leaving unit tracking drops the units entered so far, as the stock menu does.
    if (template.stock !== "units") {
      form.setFieldValue("units", []);
      form.setFieldValue("bookingAttributeAxes", []);
    }
    form.setFieldValue("stockKind", fields.stockKind);
    form.setFieldValue("trackUnits", fields.trackUnits);
    onApplied(template.id);
    setOpen(false);
  };

  const choose = (template: ProductTemplate) => {
    if (template.stock !== "units" && unitCount > 0) {
      setPendingTemplate(template);
      return;
    }
    apply(template);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => {
          setOpen(true);
          onOpened();
        }}
      >
        <LayoutTemplate data-slot="icon" />
        {t("button")}
      </Button>
      <DialogPopup className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div role="radiogroup" aria-label={t("title")} className="grid gap-m sm:grid-cols-3">
            {PRODUCT_TEMPLATES.map((template) => {
              const isCurrent = current?.id === template.id;
              return (
                <button
                  key={template.id}
                  type="button"
                  role="radio"
                  aria-checked={isCurrent}
                  onClick={() => choose(template)}
                  className={cn(
                    "group bg-card shadow-hairline hover:shadow-hairline-hover focus-visible:ring-ring/50 flex flex-col gap-l corner-l p-m text-start outline-none focus-visible:ring-2",
                    isCurrent && "ring-foreground ring-2",
                  )}
                >
                  {/* The example products, on the stone: 8px inset, concentric. */}
                  <span
                    aria-hidden
                    className="bg-muted text-foreground flex items-center justify-center gap-l corner-m py-l"
                  >
                    {TEMPLATE_PRODUCTS[template.id].map((Icon, index) => (
                      <span key={index} className="relative">
                        <Icon className="size-7" strokeWidth={1.5} />
                        {template.id === "numbered_items" ? (
                          <span className="bg-card text-foreground shadow-card absolute -end-2 -bottom-1 grid size-4 place-items-center corner-full text-body-xs font-heavy tabular-nums">
                            {index + 1}
                          </span>
                        ) : null}
                      </span>
                    ))}
                  </span>
                  <span className="flex flex-col gap-xxs px-xs pb-xs">
                    <span className="text-body-m font-heavy">
                      {t(`items.${template.id}.title`)}
                    </span>
                    <span className="text-muted-foreground text-body-s">
                      {t(`items.${template.id}.description`)}
                    </span>
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                onApplied("blank");
                setOpen(false);
              }}
              className="text-muted-foreground hover:text-foreground hover:bg-accent/50 focus-visible:ring-ring/50 flex flex-col items-center justify-center gap-xxs corner-l border border-dashed px-xl py-l text-center outline-none focus-visible:ring-2"
            >
              <span className="text-foreground text-body-m font-medium">{t("blankTitle")}</span>
              <span className="text-body-s">{t("blankDescription")}</span>
            </button>
          </div>
        </DialogPanel>
      </DialogPopup>

      <AlertDialog
        open={pendingTemplate !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingTemplate(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogIcon tone="warning">
              <TriangleAlertIcon />
            </AlertDialogIcon>
            <AlertDialogTitle>{tForm("unitTracking.disableConfirm")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tForm("stockOptionRemovesUnits", { count: unitCount })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
              {tForm("unitTracking.cancel")}
            </AlertDialogClose>
            <AlertDialogClose
              render={<Button size="xl" />}
              onClick={() => {
                if (pendingTemplate) apply(pendingTemplate);
              }}
            >
              {tForm("unitTracking.confirm")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
};
