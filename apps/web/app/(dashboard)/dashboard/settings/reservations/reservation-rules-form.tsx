"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";

import { DEPOSIT_RETURN_DEADLINE_DAYS_MAX } from "@louez/api/contracts/deposit-returns";
import {
  CONTRACT_SIGNATURE_MODES,
  DEFAULT_CONTRACT_SIGNATURE_MODE,
  DEFAULT_PICKUP_DAY_UNBILLED_CUTOFF,
  type StoreSettings,
} from "@louez/types";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  toastManager,
} from "@louez/ui";
import {
  DEFAULT_CANCELLATION_POLICY,
  LATE_FEE_GRACE_MAX_MINUTES,
  cancellationPolicySchema,
  durationRoundingSchema,
  pickupCutoffTimeSchema,
} from "@louez/validations";

import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";
import { RootError } from "@/components/form/root-error";
import { useAppForm } from "@/hooks/form/form";
import { useUnsavedChanges } from "@/hooks/form/use-unsaved-changes";
import { apiErrorKey } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import { getMaxRentalMinutes, getMinRentalMinutes } from "@louez/utils";
import {
  StoreSettingsBookingSection,
  StoreSettingsTimingSection,
} from "../components/store-settings-rental-rules-section";
import { StripeRequiredDialog } from "../components/stripe-required-dialog";
import { useStoreSettingsUnits } from "../hooks/use-store-settings-units";
import { CancellationPolicyCard } from "./cancellation-policy-card";
import { DepositReturnDeadlineCard } from "./deposit-return-deadline-card";
import { LateFeesCard } from "./late-fees-card";
import { LATE_FEE_SETTINGS_METHODS, lateFeeSettingsValue } from "./util.late-fee-settings";
import { buildReservationRulesUpdate } from "./util.reservation-rules";

const reservationRulesSchema = z.object({
  reservationMode: z.enum(["payment", "request"]),
  pendingBlocksAvailability: z.boolean(),
  automaticExtensions: z.boolean(),
  maxExtensionDays: z.number().int().min(1).max(365).nullable(),
  onlinePaymentDepositPercentage: z.number().int().min(10).max(100),
  minRentalMinutes: z.number().int().min(0),
  maxRentalMinutes: z.number().int().min(1).nullable(),
  advanceNoticeMinutes: z.number().int().min(0),
  turnoverBufferMinutes: z.number().int().min(0).max(10080),
  requireCustomerAddress: z.boolean(),
  contractSignatureMode: z.enum(CONTRACT_SIGNATURE_MODES),
  reservationPreparationEnabled: z.boolean(),
  cancellationPolicy: cancellationPolicySchema,
  durationRounding: durationRoundingSchema,
  pickupDayUnbilled: z.object({ enabled: z.boolean(), cutoffTime: pickupCutoffTimeSchema }),
  depositReturnDeadlineDays: z
    .number()
    .int()
    .min(1)
    .max(DEPOSIT_RETURN_DEADLINE_DAYS_MAX)
    .nullable(),
  lateFees: z
    .object({
      method: z.enum(LATE_FEE_SETTINGS_METHODS),
      amount: z.number().min(0).nullable(),
      graceMinutes: z.number().int().min(0).max(LATE_FEE_GRACE_MAX_MINUTES),
      cap: z.number().min(0).nullable(),
    })
    .refine((lateFees) => lateFees.method !== "fixed_per_day" || Boolean(lateFees.amount)),
});

interface ReservationRulesFormProps {
  settings: StoreSettings | null;
  stripeChargesEnabled: boolean;
}

export const ReservationRulesForm = ({
  settings,
  stripeChargesEnabled,
}: ReservationRulesFormProps) => {
  const router = useRouter();
  const t = useTranslations("dashboard.settings");
  const tErrors = useTranslations("errors");
  const tCommon = useTranslations("common");
  const updateRules = useMutation(orpc.dashboard.settings.updateReservationRules.mutationOptions());
  const [isStripeRequiredDialogOpen, setIsStripeRequiredDialogOpen] = useState(false);
  const [rootError, setRootError] = useState<string | null>(null);

  const units = useStoreSettingsUnits({
    minRentalMinutes: getMinRentalMinutes(settings),
    advanceNoticeMinutes: settings?.advanceNoticeMinutes ?? 0,
  });

  const form = useAppForm({
    defaultValues: {
      reservationMode: settings?.reservationMode ?? "payment",
      pendingBlocksAvailability: settings?.pendingBlocksAvailability ?? true,
      automaticExtensions: settings?.automaticExtensions ?? true,
      maxExtensionDays: settings?.maxExtensionDays ?? null,
      onlinePaymentDepositPercentage: settings?.onlinePaymentDepositPercentage ?? 100,
      minRentalMinutes: getMinRentalMinutes(settings),
      maxRentalMinutes: getMaxRentalMinutes(settings),
      advanceNoticeMinutes: settings?.advanceNoticeMinutes ?? 1440,
      turnoverBufferMinutes: settings?.turnoverBufferMinutes ?? 0,
      requireCustomerAddress: settings?.requireCustomerAddress ?? false,
      contractSignatureMode: settings?.contractSignatureMode ?? DEFAULT_CONTRACT_SIGNATURE_MODE,
      reservationPreparationEnabled: settings?.reservationPreparationEnabled ?? false,
      cancellationPolicy: settings?.cancellationPolicy
        ? {
            enabled: settings.cancellationPolicy.enabled,
            freeCancellationHours: settings.cancellationPolicy.freeCancellationHours ?? null,
            tiers: settings.cancellationPolicy.tiers ?? [],
            customNote: settings.cancellationPolicy.customNote ?? null,
          }
        : DEFAULT_CANCELLATION_POLICY,
      durationRounding: settings?.durationRounding ?? "exact",
      pickupDayUnbilled: {
        enabled: settings?.pickupDayUnbilled?.enabled ?? false,
        cutoffTime: settings?.pickupDayUnbilled?.cutoffTime || DEFAULT_PICKUP_DAY_UNBILLED_CUTOFF,
      },
      depositReturnDeadlineDays: settings?.depositReturnDeadlineDays ?? null,
      lateFees: lateFeeSettingsValue(settings?.lateFees),
    },
    validators: { onSubmit: reservationRulesSchema },
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    onSubmit: async ({ value }) => {
      setRootError(null);
      try {
        await updateRules.mutateAsync(
          buildReservationRulesUpdate(value, {
            depositReturnDeadlineDays: settings?.depositReturnDeadlineDays ?? null,
            lateFees: settings?.lateFees ?? null,
          }),
        );
      } catch (error) {
        const key = apiErrorKey(error);
        setRootError(key && tErrors.has(key) ? tErrors(key) : tErrors("generic"));
        return;
      }
      toastManager.add({ title: t("settingsSaved"), type: "success" });
      form.reset();
      router.refresh();
    },
  });

  const { isDirty, changeCount } = useUnsavedChanges(form);
  const reservationMode = useStore(form.store, (state) => state.values.reservationMode);
  const pendingBlocksAvailability = useStore(
    form.store,
    (state) => state.values.pendingBlocksAvailability,
  );

  return (
    <div className="space-y-xl sm:space-y-xxl">
      <form.AppForm>
        <form.Form className="space-y-xl sm:space-y-xxl">
          <RootError error={rootError} />

          {/* Four sections, in the order a rental happens: booking, its
              timing, the pickup, then during and after. */}
          <StoreSettingsBookingSection
            form={form}
            stripeChargesEnabled={stripeChargesEnabled}
            reservationMode={reservationMode}
            pendingBlocksAvailability={pendingBlocksAvailability}
            onStripeRequired={() => setIsStripeRequiredDialogOpen(true)}
          />

          <StoreSettingsTimingSection form={form} units={units} />

          <SettingsSection
            title={t("reservationSettings.sections.pickup.title")}
            description={t("reservationSettings.sections.pickup.description")}
          >
            <form.AppField name="requireCustomerAddress">
              {(field) => (
                <field.Switch
                  variant="row"
                  label={t("reservationSettings.requireAddress")}
                  description={t("reservationSettings.requireAddressDescription")}
                />
              )}
            </form.AppField>
            <form.Field name="contractSignatureMode">
              {(field) => (
                <SettingsRow
                  layout="stack"
                  label={t("contractSignature.title")}
                  labelId="contract-signature-title"
                  description={t("contractSignature.description")}
                  control={
                    <FormRadioCardGroup
                      value={field.state.value}
                      onChange={field.handleChange}
                      labelledBy="contract-signature-title"
                      options={CONTRACT_SIGNATURE_MODES.map((mode) => ({
                        value: mode,
                        label: t(`contractSignature.${mode}`),
                        description: t(`contractSignature.${mode}Description`),
                      }))}
                      columns={1}
                      errors={field.state.meta.errors}
                    />
                  }
                />
              )}
            </form.Field>
            <form.AppField name="reservationPreparationEnabled">
              {(field) => (
                <field.Switch
                  variant="row"
                  label={t("reservationPreparation.title")}
                  description={`${t("reservationPreparation.description")} ${t("reservationPreparation.enabledDescription")}`}
                />
              )}
            </form.AppField>
          </SettingsSection>

          <SettingsSection
            title={t("reservationSettings.sections.after.title")}
            description={t("reservationSettings.sections.after.description")}
          >
            <form.AppField name="automaticExtensions">
              {(field) => (
                <field.Switch
                  variant="row"
                  label={t("extensions.title")}
                  description={t("extensions.description")}
                />
              )}
            </form.AppField>
            {/* Always shown, as in prod: the cap is checked on every extension
                request, automatic or asked by hand (lib/reservations/extension-quote.ts). */}
            <form.AppField name="maxExtensionDays">
              {(field) => (
                <SettingsRow
                  label={t("extensions.maxDays")}
                  htmlFor={field.name}
                  control={
                    // Figures only, the unit on the right like the other
                    // durations; empty is no limit.
                    <InputGroup>
                      <InputGroupInput
                        id={field.name}
                        inputMode="numeric"
                        autoComplete="off"
                        className="tabular-nums"
                        value={field.state.value ?? ""}
                        aria-invalid={field.state.meta.errors.length > 0}
                        onChange={(event) => {
                          const digits = event.target.value.replace(/\D/g, "").slice(0, 3);
                          field.handleChange(
                            digits === "" ? null : Math.min(365, Math.max(1, Number(digits))),
                          );
                        }}
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupText>{tCommon("dayUnit", { count: 2 })}</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                  }
                />
              )}
            </form.AppField>
            <form.Field name="lateFees">
              {(field) => (
                <LateFeesCard
                  value={field.state.value}
                  onChange={field.handleChange}
                  amountInvalid={field.state.meta.errors.length > 0}
                />
              )}
            </form.Field>
            <form.Field name="cancellationPolicy">
              {(field) => (
                <CancellationPolicyCard
                  value={field.state.value}
                  onChange={(next) => field.handleChange(next)}
                />
              )}
            </form.Field>
            <form.Field name="depositReturnDeadlineDays">
              {(field) => (
                <DepositReturnDeadlineCard
                  value={field.state.value}
                  onChange={(next) => field.handleChange(next)}
                />
              )}
            </form.Field>
          </SettingsSection>

          <FloatingSaveBar
            isDirty={isDirty}
            changeCount={changeCount}
            isLoading={updateRules.isPending}
            onReset={() => form.reset()}
          />
        </form.Form>
      </form.AppForm>

      <StripeRequiredDialog
        open={isStripeRequiredDialogOpen}
        onOpenChange={setIsStripeRequiredDialogOpen}
      />
    </div>
  );
};
