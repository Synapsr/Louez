"use client";

import { useState } from "react";

import { Check, CreditCard, RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Button, Input, Radio, RadioGroup, Switch } from "@louez/ui";

import { updateAiCreditsAutoTopup } from "@/app/(dashboard)/dashboard/ai-assistant/credit-actions";
import { LOW_BALANCE_CREDITS } from "@/components/dashboard/ai-credits/util.ai-credits";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { useLeaveGuard } from "@/hooks/use-leave-guard";
import type { AiCreditPackage } from "@/lib/plans";

import { RechargeButton } from "./recharge-button";

/** Where the balance card's "Turn on automatic recharge" takes the reader. */
export const AUTO_TOPUP_SECTION_ID = "ai-credits-auto-topup";

const THRESHOLD_ID = "ai-credits-auto-threshold";
const THRESHOLD_ERROR_ID = "ai-credits-auto-threshold-error";
/** The input's own `min`: a threshold of 0 would never trigger a recharge. */
const MIN_THRESHOLD = 1;
const LABEL_ID = "ai-credits-auto-label";
const PACK_LABEL_ID = "ai-credits-auto-pack-label";

interface AiCreditsAutoTopupProps {
  enabled: boolean;
  thresholdCredits: number;
  /** Index into `packages`, -1 when the saved pack no longer exists. */
  packIndex: number;
  packages: AiCreditPackage[];
  /**
   * The store already has a billing customer (read from the database, never
   * from Stripe). Without one, the first recharge's card is the one charged.
   */
  hasBillingCustomer: boolean;
}

type AutoTopupForm = { enabled: boolean; threshold: string; pack: number };

/**
 * Off-session refill, as a settings card: off, one row and its switch; on,
 * the threshold, the pack (as radio cards), and a live sentence that says
 * exactly what will happen and what it costs. "Save" shows only once
 * something changed.
 */
export const AiCreditsAutoTopup = ({
  enabled,
  thresholdCredits,
  packIndex,
  packages,
  hasBillingCustomer,
}: AiCreditsAutoTopupProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const tValidation = useTranslations("validation");
  const format = useFormatter();
  const formatPrice = (cents: number) =>
    format.number(cents / 100, { style: "currency", currency: "EUR" });

  // The saved settings; an unset threshold starts at the "Low" one.
  const [baseline, setBaseline] = useState<AutoTopupForm>({
    enabled,
    threshold: String(thresholdCredits || LOW_BALANCE_CREDITS),
    pack: packIndex >= 0 ? packIndex : packages.length > 0 ? 0 : -1,
  });
  const [form, setForm] = useState(baseline);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(false);

  const dirty =
    form.enabled !== baseline.enabled ||
    (form.enabled && (form.threshold !== baseline.threshold || form.pack !== baseline.pack));

  // Leaving with unsaved settings asks first, as every other settings page does.
  const { dialog: leaveDialog } = useLeaveGuard(dirty);

  // Only the shown field is checked: with the recharge off the threshold is
  // hidden and not used. An empty or 0 threshold used to be saved as 0.
  const thresholdError = !form.enabled
    ? null
    : form.threshold.trim() === ""
      ? tValidation("required")
      : Number(form.threshold) < MIN_THRESHOLD
        ? tValidation("minValue", { min: MIN_THRESHOLD })
        : null;

  const update = (patch: Partial<AutoTopupForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setSaved(false);
    setError(false);
  };

  const handleSave = async () => {
    if (thresholdError) return;
    setSaving(true);
    setError(false);
    try {
      const result = await updateAiCreditsAutoTopup({
        enabled: form.enabled,
        thresholdCredits: Number(form.threshold) || 0,
        packIndex: form.pack,
      });
      if (result.success) {
        setBaseline(form);
        setSaved(true);
        setTimeout(() => setSaved(false), 2500);
      } else {
        setError(true);
      }
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  const threshold = Math.trunc(Number(form.threshold));
  const pack = packages[form.pack];

  return (
    <SettingsSection id={AUTO_TOPUP_SECTION_ID} className="scroll-mt-24">
      {/* The same icon tile as the page's other cards, before the switch's row. */}
      <div className="flex items-center gap-3">
        <DashboardIconTile icon={RefreshCw} accent="progress" />
        <SettingsRow
          layout="inline"
          labelId={LABEL_ID}
          label={t("autoTopup.title")}
          description={t("autoTopup.description")}
          className="flex-1"
          control={
            <Switch
              aria-labelledby={LABEL_ID}
              checked={form.enabled}
              onCheckedChange={(checked) => update({ enabled: Boolean(checked) })}
            />
          }
        />
      </div>

      {form.enabled && (
        <>
          <SettingsRow
            htmlFor={THRESHOLD_ID}
            label={t("autoTopup.thresholdTitle")}
            description={t("autoTopup.thresholdHint", { count: LOW_BALANCE_CREDITS })}
            control={
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 @md/section:justify-end">
                  <Input
                    id={THRESHOLD_ID}
                    type="number"
                    inputMode="numeric"
                    min={MIN_THRESHOLD}
                    step={1}
                    value={form.threshold}
                    onChange={(event) => update({ threshold: event.target.value })}
                    aria-invalid={thresholdError ? true : undefined}
                    aria-describedby={thresholdError ? THRESHOLD_ERROR_ID : undefined}
                    className="w-24"
                  />
                  <span className="text-muted-foreground text-sm">{t("creditsUnit")}</span>
                </div>
                {thresholdError && (
                  <p
                    id={THRESHOLD_ERROR_ID}
                    role="alert"
                    className="text-destructive text-sm @md/section:text-right"
                  >
                    {thresholdError}
                  </p>
                )}
              </div>
            }
          />

          <SettingsRow
            layout="stack"
            labelId={PACK_LABEL_ID}
            label={t("autoTopup.packLabel")}
            control={
              <RadioGroup
                aria-labelledby={PACK_LABEL_ID}
                value={String(form.pack)}
                onValueChange={(value) => update({ pack: Number(value) })}
                className="grid grid-cols-2 gap-2 @md/section:grid-cols-3"
              >
                {packages.map((item, index) => (
                  <label
                    key={`${item.credits}-${item.priceCents}`}
                    className="bg-muted/40 hover:bg-muted/70 has-data-checked:bg-primary/5 has-data-checked:ring-primary flex min-h-14 cursor-pointer items-center gap-3 rounded-xl px-3.5 py-3 ring-1 ring-transparent transition-[background-color,box-shadow] ring-inset"
                  >
                    <Radio value={String(index)} />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-sm font-semibold tabular-nums">
                        {item.credits} {t("topup.credits")}
                      </span>
                      <span className="text-muted-foreground text-sm tabular-nums">
                        {formatPrice(item.priceCents)}
                      </span>
                    </span>
                  </label>
                ))}
              </RadioGroup>
            }
          />

          <div className="space-y-3">
            {pack && threshold >= 1 && (
              <p
                aria-live="polite"
                className="bg-primary/5 text-foreground rounded-xl px-3.5 py-3 text-sm leading-relaxed"
              >
                {t.rich("autoTopup.summary", {
                  threshold,
                  credits: pack.credits,
                  amount: formatPrice(pack.priceCents),
                  strong: (chunks) => <span className="font-semibold">{chunks}</span>,
                })}
              </p>
            )}
            {hasBillingCustomer ? (
              <p className="text-muted-foreground text-xs">{t("autoTopup.cardNote")}</p>
            ) : (
              <div className="bg-muted/40 flex flex-col gap-3 rounded-xl px-3.5 py-3 @md/section:flex-row @md/section:items-center">
                <p className="text-muted-foreground flex min-w-0 flex-1 items-start gap-2 text-sm">
                  <CreditCard aria-hidden className="mt-0.5 size-4 shrink-0" />
                  {t("autoTopup.noCard")}
                </p>
                <RechargeButton
                  label={t("recharge")}
                  variant="outline"
                  size="sm"
                  className="self-start max-sm:h-11 @md/section:self-auto"
                />
              </div>
            )}
          </div>
        </>
      )}

      {(dirty || saved || error) && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {t("topup.errors.generic")}
            </p>
          )}
          {saved && !dirty ? (
            <p role="status" className="text-success flex items-center gap-1.5 text-sm font-medium">
              <Check aria-hidden className="size-4" />
              {t("autoTopup.saved")}
            </p>
          ) : (
            <Button
              type="button"
              onClick={handleSave}
              isPending={saving}
              disabled={thresholdError !== null}
              className="max-sm:h-11"
            >
              {t("autoTopup.save")}
            </Button>
          )}
        </div>
      )}
      {leaveDialog}
    </SettingsSection>
  );
};
