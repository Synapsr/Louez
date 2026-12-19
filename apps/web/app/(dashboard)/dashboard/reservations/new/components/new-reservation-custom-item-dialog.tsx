"use client";

import { useState } from "react";

import { revalidateLogic, useStore } from "@tanstack/react-form";
import { AlertTriangle, Check, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PricingMode } from "@louez/types";
import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toastManager,
} from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import { cn, getCurrencySymbol } from "@louez/utils";

import { useAppForm } from "@/hooks/form/form";

import { usePricingModeLabels } from "../hooks/use-pricing-mode-labels";
import type { CustomItem } from "../types";
import {
  createCustomItemFormSchema,
  customItemFormFromItem,
  type CustomItemFormError,
  type CustomItemFormOrigin,
  type CustomItemFormValues,
  type CustomItemValues,
  customItemPeriods,
  emptyCustomItemForm,
  followingPrice,
  resolveCustomItemForm,
  totalFromUnitPrice,
  unitPriceFromTotal,
} from "../utils/custom-item-form";

const PRICING_MODES: PricingMode[] = ["hour", "day", "week"];

interface NewReservationCustomItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The item to edit, or null to add one. */
  item: CustomItem | null;
  startDate: Date | undefined;
  endDate: Date | undefined;
  calculateDurationForMode: (startDate: Date, endDate: Date, mode: PricingMode) => number;
  currency?: string;
  onSave: (values: CustomItemValues) => void;
}

/**
 * Adds a custom item to a reservation, new or being edited (the same dialog on
 * both pages), or edits one already added: name, description, quantity,
 * deposit, and a price as on a product, per period or one amount whatever the
 * length. The parent keys it by opening, so each one starts from the item or
 * empty, and closing it leaves the reservation as it was.
 */
export const NewReservationCustomItemDialog = ({
  open,
  onOpenChange,
  item,
  startDate,
  endDate,
  calculateDurationForMode,
  currency,
  onSave,
}: NewReservationCustomItemDialogProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");
  const tProduct = useTranslations("dashboard.products.form");
  const tPricing = useTranslations("dashboard.settings.reservationSettings");
  const { units } = usePricingModeLabels();
  // Pricing units in full words, as the store's settings name them ("Par jour", "€/jour").
  const modeLabel = (mode: PricingMode) =>
    tPricing(mode === "hour" ? "pricingHour" : mode === "week" ? "pricingWeek" : "pricingDay");
  const currencySymbol = getCurrencySymbol(currency);

  const getDuration = (mode: PricingMode) =>
    startDate && endDate ? calculateDurationForMode(startDate, endDate, mode) : 0;

  const [origin] = useState<CustomItemFormOrigin | undefined>(() =>
    item ? { item, form: customItemFormFromItem(item, getDuration(item.pricingMode)) } : undefined,
  );

  const messages: Record<CustomItemFormError, string> = {
    priceRequired: t("customItem.priceRequired"),
    selectPeriodFirst: t("customItem.selectPeriodFirst"),
    nameRequired: t("customItem.nameRequired"),
  };

  const form = useAppForm({
    defaultValues: origin?.form ?? emptyCustomItemForm,
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    validators: { onSubmit: createCustomItemFormSchema({ getDuration, origin, messages }) },
    // The price fields are hidden until there is a period: the toast says what is missing.
    onSubmitInvalid: ({ value }) => {
      const result = resolveCustomItemForm(value, getDuration(value.pricingMode), origin);
      if (!result.ok) toastManager.add({ title: messages[result.errors[0]], type: "error" });
    },
    onSubmit: ({ value }) => {
      const result = resolveCustomItemForm(value, getDuration(value.pricingMode), origin);
      if (result.ok) onSave(result.values);
    },
  });

  const pricingMode = useStore(form.store, (state) => state.values.pricingMode);
  const pricingKind = useStore(form.store, (state) => state.values.pricingKind);
  const quantity = useStore(form.store, (state) => state.values.quantity);
  const isFixed = pricingKind === "fixed";
  // The periods the price counts: the rental's length, or once for a flat price.
  const periods = customItemPeriods(pricingKind, getDuration(pricingMode));

  // The price that follows is set without its own listener, which would follow back.
  const setFollowingPrice = (field: "unitPrice" | "totalPrice", value: string) =>
    form.setFieldValue(field, value, { dontRunListeners: true });

  const followPrice = (change: Partial<CustomItemFormValues>) => {
    const values = { ...form.state.values, ...change };
    const next = followingPrice(values, getDuration(values.pricingMode));
    setFollowingPrice(next.field, next.value);
  };

  const currentPeriods = () =>
    customItemPeriods(form.state.values.pricingKind, getDuration(form.state.values.pricingMode));

  // The unit a price per period counts in; hidden with a flat price.
  const pricingModeSelect = (
    <form.AppField
      name="pricingMode"
      listeners={{ onChange: ({ value }) => followPrice({ pricingMode: value }) }}
    >
      {(field) => (
        <Select
          value={field.state.value}
          onValueChange={(value) => {
            const mode = PRICING_MODES.find((candidate) => candidate === value);
            if (mode) field.handleChange(mode);
          }}
        >
          <SelectTrigger id="custom-item-pricing-mode" className="w-36">
            <SelectValue>{modeLabel(field.state.value)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {PRICING_MODES.map((mode) => (
              <SelectItem key={mode} value={mode} label={modeLabel(mode)}>
                {modeLabel(mode)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </form.AppField>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-md">
        {/* A plain header: the form is the dialog's subject. */}
        <DialogHeader>
          <DialogTitle>
            {origin ? t("customItem.editDialogTitle") : t("customItem.dialogTitle")}
          </DialogTitle>
          <DialogDescription>
            {origin ? t("customItem.editDialogDescription") : t("customItem.dialogDescription")}
          </DialogDescription>
        </DialogHeader>
        <form.AppForm>
          {/* The schema is the only check, as it was: the browser's own number
              checks would refuse a total or a deposit the dialog accepts. */}
          <form.Form className="contents" formName="custom-item" noValidate>
            <DialogPanel>
              <div className="space-y-xl">
                <form.AppField name="name">
                  {(field) => (
                    <field.Input
                      label={`${t("customItem.name")} *`}
                      placeholder={t("customItem.namePlaceholder")}
                    />
                  )}
                </form.AppField>
                <form.AppField name="description">
                  {(field) => (
                    <field.Textarea
                      label={t("customItem.description")}
                      placeholder={t("customItem.descriptionPlaceholder")}
                      className="resize-none"
                      rows={2}
                    />
                  )}
                </form.AppField>
                <div className="grid grid-cols-2 gap-xl">
                  <form.AppField
                    name="quantity"
                    listeners={{ onChange: ({ value }) => followPrice({ quantity: value }) }}
                  >
                    {(field) => (
                      <field.Input label={t("customItem.quantity")} inputMode="numeric" />
                    )}
                  </form.AppField>
                  <form.AppField name="deposit">
                    {(field) => (
                      <field.Input
                        label={t("customItem.deposit")}
                        inputMode="decimal"
                        placeholder="0.00"
                        suffix={currencySymbol}
                      />
                    )}
                  </form.AppField>
                </div>

                {/* The price, as on a product: per period (its unit beside it) or
                    one amount per unit whatever the length. The unit price and the
                    total each follow the other; one quiet line says how it counts. */}
                <div className="space-y-l">
                  <div className="flex flex-wrap items-center justify-between gap-m">
                    <Label render={<span />}>{t("customItem.pricingPeriod")}</Label>
                    <SegmentedControl
                      size="sm"
                      value={pricingKind}
                      onValueChange={(next) => {
                        const kind = next === "fixed" ? "fixed" : "duration";
                        form.setFieldValue("pricingKind", kind);
                        followPrice({ pricingKind: kind });
                      }}
                    >
                      <SegmentedControlItem value="duration">
                        {t("customItem.priceDuration")}
                      </SegmentedControlItem>
                      <SegmentedControlItem value="fixed">
                        {t("customItem.priceFixed")}
                      </SegmentedControlItem>
                    </SegmentedControl>
                  </div>
                  <div
                    hidden={isFixed}
                    className="flex flex-wrap items-center justify-between gap-m"
                  >
                    <Label htmlFor="custom-item-pricing-mode">{t("pricingMode")}</Label>
                    {pricingModeSelect}
                  </div>
                  {periods > 0 ? (
                    <>
                      <div className="grid grid-cols-2 gap-xl">
                        <form.AppField
                          name="unitPrice"
                          listeners={{
                            onChange: ({ value }) =>
                              setFollowingPrice(
                                "totalPrice",
                                totalFromUnitPrice(
                                  value,
                                  form.state.values.quantity,
                                  currentPeriods(),
                                ),
                              ),
                          }}
                        >
                          {(field) => (
                            <field.Input
                              label={isFixed ? tProduct("fixedPrice") : t("customItem.unitPrice")}
                              inputMode="decimal"
                              placeholder="0.00"
                              suffix={
                                isFixed
                                  ? currencySymbol
                                  : `${currencySymbol}/${units(pricingMode, 1)}`
                              }
                              // Room for the « €/jour » suffix inside the field.
                              className={cn(
                                !isFixed &&
                                  "[--suffix-clearance:calc(var(--space-xxl)*10/3)] pr-(--suffix-clearance)",
                              )}
                              onFocus={() => form.setFieldValue("priceField", "unit")}
                            />
                          )}
                        </form.AppField>
                        <form.AppField
                          name="totalPrice"
                          listeners={{
                            onChange: ({ value }) =>
                              setFollowingPrice(
                                "unitPrice",
                                unitPriceFromTotal(
                                  value,
                                  form.state.values.quantity,
                                  currentPeriods(),
                                ),
                              ),
                          }}
                        >
                          {(field) => (
                            <field.Input
                              label={`${t("customItem.totalPrice")} *`}
                              inputMode="decimal"
                              placeholder="0.00"
                              suffix={currencySymbol}
                              onFocus={() => form.setFieldValue("priceField", "total")}
                            />
                          )}
                        </form.AppField>
                      </div>
                      <p className="text-muted-foreground text-body-s tabular-nums">
                        {isFixed
                          ? tProduct("pricingKindFixedDescription")
                          : `${periods} ${units(pricingMode, periods)} × ${quantity || 1} ${t("customItem.units")}`}
                      </p>
                    </>
                  ) : (
                    <p className="text-warning-ink flex items-start gap-m text-body-m">
                      <AlertTriangle className="mt-xxs size-4 shrink-0" />
                      {t("customItem.selectPeriodFirst")}
                    </p>
                  )}
                </div>
              </div>
            </DialogPanel>
            <DialogFooter>
              <Button
                data-dismiss
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
              >
                {tCommon("cancel")}
              </Button>
              <form.SubscribeButton>
                {origin ? <Check data-slot="icon" /> : <Plus data-slot="icon" />}
                {origin ? tCommon("save") : t("customItem.addButton")}
              </form.SubscribeButton>
            </DialogFooter>
          </form.Form>
        </form.AppForm>
      </DialogPopup>
    </Dialog>
  );
};
