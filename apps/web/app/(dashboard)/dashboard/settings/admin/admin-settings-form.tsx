"use client";

import { useRouter } from "next/navigation";
import { type ComponentProps, useId, useState, useTransition } from "react";

import { useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { z } from "zod";

import {
  Button,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  Label,
  toastManager,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";
import { RootError } from "@/components/form/root-error";
import { getFieldError } from "@/hooks/form/form-context";
import { useAppForm } from "@/hooks/form/form";
import { useUnsavedChanges } from "@/hooks/form/use-unsaved-changes";
import { apiErrorText } from "@/lib/orpc/errors";
import {
  buildPayAsYouGoConfig,
  graduatedTotalCents,
  resolvePayAsYouGoConfig,
  summarizePayAsYouGoBands,
} from "@/lib/pay-as-you-go/config";
import { settingsMutations } from "@/lib/queries/settings.queries";

type BillingMode = "subscription" | "pay_as_you_go";

// The month used for the worked example under the pricing.
const EXAMPLE_MONTH_RENTALS = 100;

const CURRENCY_SYMBOLS: Record<string, string> = { eur: "€", usd: "$" };

const tierSchema = z.object({
  id: z.string(),
  upToCount: z.number().int().positive().nullable(),
  priceEuros: z.number().min(0),
});

const adminSettingsSchema = z.object({
  trialDays: z.number().int().min(0).max(365),
  discountPercent: z.number().int().min(0).max(100),
  discountDurationMonths: z.number().int().min(0).max(120),
  billingMode: z.enum(["subscription", "pay_as_you_go"]),
  useFlatRate: z.boolean(),
  flatRateEuros: z.number().min(0),
  tiers: z.array(tierSchema),
  freeReservationsGranted: z.number().int().min(0).max(100000),
});

type AdminSettingsFormValues = z.infer<typeof adminSettingsSchema>;

interface AdminSettingsFormProps {
  trialDays: number;
  discountPercent: number;
  discountDurationMonths: number;
  billingMode: BillingMode;
  flatRateCents: number | null;
  tiers: { upToCount: number | null; priceCents: number }[];
  currency: string;
  freeReservationsGranted: number;
  freeReservationsRemaining: number;
}

export function AdminSettingsForm({
  trialDays,
  discountPercent,
  discountDurationMonths,
  billingMode,
  flatRateCents,
  tiers,
  currency,
  freeReservationsGranted,
  freeReservationsRemaining,
}: AdminSettingsFormProps) {
  const router = useRouter();
  const t = useTranslations("dashboard.settings.admin");
  const tErrors = useTranslations("errors");
  const updateSettings = useMutation(settingsMutations.updatePlatformAdmin());
  const [isPending, startTransition] = useTransition();
  const [rootError, setRootError] = useState<string | null>(null);

  const symbol = CURRENCY_SYMBOLS[currency] ?? currency.toUpperCase();

  // The last saved values, initially the loaded ones (tier row ids are generated on mount,
  // not on every render). Kept in state so the form shows them after a save, and each
  // save is compared with them.
  const [saved, setSaved] = useState<AdminSettingsFormValues>(() => ({
    trialDays,
    discountPercent,
    discountDurationMonths,
    billingMode,
    useFlatRate: flatRateCents !== null,
    flatRateEuros: flatRateCents !== null ? flatRateCents / 100 : 0,
    tiers:
      tiers.length > 0
        ? tiers.map((tier) => ({
            id: crypto.randomUUID(),
            upToCount: tier.upToCount,
            priceEuros: tier.priceCents / 100,
          }))
        : [{ id: crypto.randomUUID(), upToCount: null, priceEuros: 0 }],
    freeReservationsGranted,
  }));

  const form = useAppForm({
    defaultValues: saved,
    validators: { onSubmit: adminSettingsSchema },
    onSubmit: async ({ value }) => {
      setRootError(null);
      const payAsYouGoConfig = buildPayAsYouGoConfig(value, currency);
      // The server only writes the billing fields that differ from the last saved values.
      const loaded = saved;

      startTransition(async () => {
        try {
          await updateSettings.mutateAsync({
            trialDays: value.trialDays,
            discountPercent: value.discountPercent,
            discountDurationMonths: value.discountDurationMonths,
            billingMode: value.billingMode,
            payAsYouGoConfig,
            freeReservationsGranted: value.freeReservationsGranted,
            loaded: {
              billingMode: loaded.billingMode,
              payAsYouGoConfig: buildPayAsYouGoConfig(loaded, currency),
              freeReservationsGranted: loaded.freeReservationsGranted,
            },
          });
        } catch (error) {
          setRootError(apiErrorText(error, tErrors));
          return;
        }
        toastManager.add({ title: t("saved"), type: "success" });
        setSaved(value);
        form.reset(value);
        startTransition(() => router.refresh());
      });
    },
  });

  const { isDirty, changeCount } = useUnsavedChanges(form);
  const useFlatRate = useStore(form.store, (s) => s.values.useFlatRate);
  const tierRows = useStore(form.store, (s) => s.values.tiers);
  const currentBillingMode = useStore(form.store, (s) => s.values.billingMode);
  const flatRateEuros = useStore(form.store, (s) => s.values.flatRateEuros);
  const currentDiscount = useStore(form.store, (s) => s.values.discountPercent);
  const format = useFormatter();
  // Tier row ids are random (crypto.randomUUID) and differ between the server and the
  // client render: field ids use the row's position instead.
  const tierFieldId = useId();

  // The pricing as it will be billed (sorted, with a catch-all band), read back in
  // plain words with a worked month, so the tiers read as money.
  const money = (cents: number) =>
    format.number(cents / 100, { style: "currency", currency: currency.toUpperCase() });
  const resolvedPricing = resolvePayAsYouGoConfig(
    buildPayAsYouGoConfig({ useFlatRate, flatRateEuros, tiers: tierRows }, currency),
  );
  const pricingBands = summarizePayAsYouGoBands(resolvedPricing)
    .map((band) =>
      band.to === null
        ? t("payAsYouGo.bandOpen", { from: band.from, price: money(band.priceCents) })
        : t("payAsYouGo.bandRange", {
            from: band.from,
            to: band.to,
            price: money(band.priceCents),
          }),
    )
    .join(" · ");
  const exampleTotal = graduatedTotalCents(resolvedPricing, EXAMPLE_MONTH_RENTALS);
  const pricingExample = t("payAsYouGo.example", {
    count: EXAMPLE_MONTH_RENTALS,
    total: money(exampleTotal),
    average: money(exampleTotal / EXAMPLE_MONTH_RENTALS),
  });

  // A number field with its unit, as used by every row of this page.
  const numberInput = (id: string, unit: string, props: ComponentProps<typeof InputGroupInput>) => (
    <InputGroup className="w-full @md/section:w-48">
      <InputGroupInput id={id} type="number" {...props} />
      <InputGroupAddon align="inline-end">
        <InputGroupText>{unit}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );

  const fieldError = (errors: unknown[]) =>
    errors.length > 0 ? <FieldError>{getFieldError(errors[0])}</FieldError> : null;

  return (
    <form.AppForm>
      <form.Form className="space-y-xl sm:space-y-xxl">
        <RootError error={rootError} />

        {/* How the platform bills this store: decides which settings below apply. */}
        <SettingsSection
          title={t("payAsYouGo.title")}
          titleId="admin-billing-mode-title"
          description={t("payAsYouGo.description")}
        >
          <form.Field name="billingMode">
            {(field) => (
              <div>
                <FormRadioCardGroup
                  value={field.state.value}
                  onChange={field.handleChange}
                  labelledBy="admin-billing-mode-title"
                  options={[
                    {
                      value: "subscription",
                      label: t("payAsYouGo.modeSubscription"),
                      description: t("payAsYouGo.modeSubscriptionDescription"),
                    },
                    {
                      value: "pay_as_you_go",
                      label: t("payAsYouGo.modePayAsYouGo"),
                      description: t("payAsYouGo.modePayAsYouGoDescription"),
                    },
                  ]}
                  columns={2}
                />
              </div>
            )}
          </form.Field>
        </SettingsSection>

        {/* The per-rental pricing only bills a pay-as-you-go store; its values are kept
            while another mode is chosen. */}
        {currentBillingMode === "pay_as_you_go" && (
          <SettingsSection
            title={t("payAsYouGo.pricingTitle")}
            description={t("payAsYouGo.pricingDescription")}
          >
            <form.AppField name="useFlatRate">
              {(field) => (
                <field.Switch
                  variant="row"
                  label={t("payAsYouGo.flatRateLabel")}
                  description={t("payAsYouGo.flatRateDescription")}
                />
              )}
            </form.AppField>

            {useFlatRate ? (
              <form.Field name="flatRateEuros">
                {(field) => (
                  <SettingsRow
                    label={t("payAsYouGo.flatRatePrice")}
                    htmlFor="payg-flat-rate"
                    control={numberInput(
                      "payg-flat-rate",
                      `${symbol} ${t("payAsYouGo.perLocation")}`,
                      {
                        min: 0,
                        step: "0.01",
                        value: Number.isFinite(field.state.value) ? field.state.value : 0,
                        onChange: (e) =>
                          field.handleChange(e.target.value === "" ? 0 : Number(e.target.value)),
                      },
                    )}
                  />
                )}
              </form.Field>
            ) : (
              <SettingsRow
                layout="stack"
                label={t("payAsYouGo.tiersLabel")}
                labelId="payg-tiers-label"
                description={t("payAsYouGo.tiersDescription")}
                control={
                  <div className="space-y-l">
                    <div
                      className="space-y-l @md/section:space-y-m"
                      role="group"
                      aria-labelledby="payg-tiers-label"
                    >
                      {tierRows.map((row, index) => (
                        <div key={row.id} className="flex flex-wrap items-end gap-m">
                          <form.Field name={`tiers[${index}].upToCount`}>
                            {(field) => (
                              <div className="grid min-w-0 flex-1 gap-xs @md/section:flex-none">
                                <Label
                                  htmlFor={`${tierFieldId}-${index}-up-to`}
                                  className="text-muted-foreground font-regular"
                                >
                                  {t("payAsYouGo.tierUpTo")}
                                </Label>
                                <Input
                                  id={`${tierFieldId}-${index}-up-to`}
                                  type="number"
                                  min={1}
                                  placeholder={t("payAsYouGo.tierUnlimited")}
                                  value={
                                    field.state.value === null || field.state.value === undefined
                                      ? ""
                                      : field.state.value
                                  }
                                  onChange={(e) =>
                                    field.handleChange(
                                      e.target.value === ""
                                        ? null
                                        : Math.max(1, Math.round(Number(e.target.value))),
                                    )
                                  }
                                  className="w-full @md/section:w-32"
                                />
                              </div>
                            )}
                          </form.Field>
                          <form.Field name={`tiers[${index}].priceEuros`}>
                            {(field) => (
                              <div className="grid min-w-0 flex-1 gap-xs @md/section:flex-none">
                                <Label
                                  htmlFor={`${tierFieldId}-${index}-price`}
                                  className="text-muted-foreground font-regular"
                                >
                                  {t("payAsYouGo.tierPrice")} ({symbol})
                                </Label>
                                <Input
                                  id={`${tierFieldId}-${index}-price`}
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={Number.isFinite(field.state.value) ? field.state.value : 0}
                                  onChange={(e) =>
                                    field.handleChange(
                                      e.target.value === "" ? 0 : Number(e.target.value),
                                    )
                                  }
                                  className="w-full @md/section:w-28"
                                />
                              </div>
                            )}
                          </form.Field>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => form.removeFieldValue("tiers", index)}
                            disabled={tierRows.length <= 1}
                            aria-label={t("payAsYouGo.tierRemove")}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                          {index === tierRows.length - 1 &&
                            (row.upToCount === null || row.upToCount === undefined) && (
                              <span className="text-muted-foreground basis-full text-body-m @md/section:basis-auto @md/section:pb-m">
                                {t("payAsYouGo.tierAndAbove")}
                              </span>
                            )}
                        </div>
                      ))}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        form.pushFieldValue("tiers", {
                          id: crypto.randomUUID(),
                          upToCount: null,
                          priceEuros: 0,
                        })
                      }
                    >
                      <Plus className="mr-m h-4 w-4" />
                      {t("payAsYouGo.tierAdd")}
                    </Button>
                  </div>
                }
              />
            )}

            {/* The pricing read back as it will be billed (the wrapper takes the row spacing). */}
            <div>
              <div className="bg-muted text-foreground/80 space-y-xs corner-m px-l py-m text-body-m tabular-nums">
                <p>{pricingBands}</p>
                <p>{pricingExample}</p>
              </div>
            </div>
          </SettingsSection>
        )}

        <SettingsSection
          title={t("subscriptionSection")}
          description={t("subscriptionSectionDescription")}
        >
          <form.Field name="trialDays">
            {(field) => (
              <SettingsRow
                label={t("trialDays")}
                description={t("trialDaysDescription")}
                htmlFor={field.name}
                control={numberInput(field.name, t("days"), {
                  min: 0,
                  max: 365,
                  value: field.state.value,
                  onChange: (e) => field.handleChange(parseInt(e.target.value) || 0),
                  onBlur: field.handleBlur,
                  "aria-invalid": field.state.meta.errors.length > 0,
                })}
              >
                {fieldError(field.state.meta.errors)}
              </SettingsRow>
            )}
          </form.Field>

          <form.Field name="discountPercent">
            {(field) => (
              <SettingsRow
                label={t("discountPercent")}
                description={t("discountPercentDescription")}
                htmlFor={field.name}
                control={numberInput(field.name, "%", {
                  min: 0,
                  max: 100,
                  value: field.state.value,
                  onChange: (e) => field.handleChange(parseInt(e.target.value) || 0),
                  onBlur: field.handleBlur,
                  "aria-invalid": field.state.meta.errors.length > 0,
                })}
              >
                {fieldError(field.state.meta.errors)}
              </SettingsRow>
            )}
          </form.Field>

          {/* A duration only means something once there is a discount; its value is kept. */}
          {currentDiscount > 0 && (
            <form.Field name="discountDurationMonths">
              {(field) => (
                <SettingsRow
                  label={t("discountDuration")}
                  description={t("discountDurationDescription")}
                  htmlFor={field.name}
                  control={numberInput(field.name, t("months"), {
                    min: 0,
                    max: 120,
                    value: field.state.value,
                    onChange: (e) => field.handleChange(parseInt(e.target.value) || 0),
                    onBlur: field.handleBlur,
                    "aria-invalid": field.state.meta.errors.length > 0,
                  })}
                >
                  {fieldError(field.state.meta.errors)}
                </SettingsRow>
              )}
            </form.Field>
          )}
        </SettingsSection>

        <SettingsSection>
          <form.Field name="freeReservationsGranted">
            {(field) => (
              <SettingsRow
                label={t("freeReservations.grantedLabel")}
                description={t("freeReservations.description")}
                htmlFor={field.name}
                control={numberInput(field.name, t("freeReservations.unit"), {
                  min: 0,
                  step: "1",
                  value: Number.isFinite(field.state.value) ? field.state.value : 0,
                  onChange: (e) =>
                    field.handleChange(
                      e.target.value === "" ? 0 : Math.max(0, Math.round(Number(e.target.value))),
                    ),
                  onBlur: field.handleBlur,
                  "aria-invalid": field.state.meta.errors.length > 0,
                })}
              >
                {fieldError(field.state.meta.errors)}
                <p className="text-muted-foreground text-body-m">
                  {t("freeReservations.remaining", {
                    remaining: freeReservationsRemaining,
                    granted: freeReservationsGranted,
                  })}
                </p>
              </SettingsRow>
            )}
          </form.Field>
        </SettingsSection>

        <FloatingSaveBar
          isDirty={isDirty}
          changeCount={changeCount}
          isLoading={isPending}
          onReset={() => form.reset()}
        />
      </form.Form>
    </form.AppForm>
  );
}
