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
  type StoreSettings,
} from "@louez/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, toastManager } from "@louez/ui";
import { FileCheckIcon, PackageIcon } from "@louez/ui/icons";
import {
  DEFAULT_CANCELLATION_POLICY,
  cancellationPolicySchema,
  durationRoundingSchema,
} from "@louez/validations";

import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";
import { RootError } from "@/components/form/root-error";
import { useAppForm } from "@/hooks/form/form";
import { apiErrorKey } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import { getMaxRentalMinutes, getMinRentalMinutes } from "@louez/utils";
import { StoreSettingsRentalRulesSection } from "../components/store-settings-rental-rules-section";
import { StripeRequiredDialog } from "../components/stripe-required-dialog";
import { useStoreSettingsUnits } from "../hooks/use-store-settings-units";
import { CancellationPolicyCard } from "./cancellation-policy-card";
import { DepositReturnDeadlineCard } from "./deposit-return-deadline-card";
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
  depositReturnDeadlineDays: z
    .number()
    .int()
    .min(1)
    .max(DEPOSIT_RETURN_DEADLINE_DAYS_MAX)
    .nullable(),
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
      depositReturnDeadlineDays: settings?.depositReturnDeadlineDays ?? null,
    },
    validators: { onSubmit: reservationRulesSchema },
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    onSubmit: async ({ value }) => {
      setRootError(null);
      try {
        await updateRules.mutateAsync(
          buildReservationRulesUpdate(value, settings?.depositReturnDeadlineDays ?? null),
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

  const isDirty = useStore(form.store, (state) => state.isDirty);
  const reservationMode = useStore(form.store, (state) => state.values.reservationMode);
  const pendingBlocksAvailability = useStore(
    form.store,
    (state) => state.values.pendingBlocksAvailability,
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      <form.AppForm>
        <form.Form className="space-y-4 sm:space-y-6">
          <RootError error={rootError} />

          <StoreSettingsRentalRulesSection
            form={form}
            stripeChargesEnabled={stripeChargesEnabled}
            reservationMode={reservationMode}
            pendingBlocksAvailability={pendingBlocksAvailability}
            onStripeRequired={() => setIsStripeRequiredDialogOpen(true)}
            units={units}
          />

          <form.Field name="cancellationPolicy">
            {(field) => (
              <CancellationPolicyCard
                value={field.state.value}
                onChange={(next) => field.handleChange(next)}
              />
            )}
          </form.Field>

          <section className="space-y-4 rounded-xl border bg-card p-6">
            <form.AppField name="automaticExtensions">
              {(field) => (
                <field.Switch
                  label={t("extensions.title")}
                  description={t("extensions.description")}
                />
              )}
            </form.AppField>
            <form.AppField name="maxExtensionDays">
              {(field) => (
                <field.Input
                  type="number"
                  min={1}
                  max={365}
                  value={field.state.value ?? ""}
                  onChange={(event) =>
                    field.handleChange(
                      event.target.value === "" ? null : Number(event.target.value),
                    )
                  }
                  label={t("extensions.maxDays")}
                />
              )}
            </form.AppField>
          </section>

          <form.Field name="depositReturnDeadlineDays">
            {(field) => (
              <DepositReturnDeadlineCard
                value={field.state.value}
                onChange={(next) => field.handleChange(next)}
              />
            )}
          </form.Field>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileCheckIcon className="h-5 w-5 shrink-0" />
                {t("contractSignature.title")}
              </CardTitle>
              <CardDescription>{t("contractSignature.description")}</CardDescription>
            </CardHeader>
            <CardContent>
              <form.Field name="contractSignatureMode">
                {(field) => (
                  <FormRadioCardGroup
                    value={field.state.value}
                    onChange={field.handleChange}
                    options={CONTRACT_SIGNATURE_MODES.map((mode) => ({
                      value: mode,
                      label: t(`contractSignature.${mode}`),
                      description: t(`contractSignature.${mode}Description`),
                    }))}
                    columns={1}
                    errors={field.state.meta.errors}
                  />
                )}
              </form.Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PackageIcon className="h-5 w-5 shrink-0" />
                {t("reservationPreparation.title")}
              </CardTitle>
              <CardDescription>{t("reservationPreparation.description")}</CardDescription>
            </CardHeader>
            <CardContent>
              <form.AppField name="reservationPreparationEnabled">
                {(field) => (
                  <field.Switch
                    label={t("reservationPreparation.enabled")}
                    description={t("reservationPreparation.enabledDescription")}
                  />
                )}
              </form.AppField>
            </CardContent>
          </Card>

          <FloatingSaveBar
            isDirty={isDirty}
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
