"use client";

import { useState, type FormEvent } from "react";

import { CreditCard, RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Input,
  Label,
  Radio,
  RadioGroup,
  StepContent,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { LOW_BALANCE_CREDITS } from "@/components/dashboard/ai-credits/util.ai-credits";
import {
  packSavingsPercent,
  packUnitCents,
  popularPackIndex,
} from "@/components/dashboard/ai-credits/util.ai-credits-packs";
import type { AiCreditPackage } from "@/lib/plans";

import { AutoTopupSummary } from "./ai-credits-auto-topup-summary";

const THRESHOLD_ID = "ai-credits-auto-threshold";
const THRESHOLD_ERROR_ID = "ai-credits-auto-threshold-error";
const THRESHOLD_HINT_ID = "ai-credits-auto-threshold-hint";
/** The input's own `min`: a threshold of 0 would never trigger a recharge. */
export const MIN_AUTO_TOPUP_THRESHOLD = 1;

/*
 * The controls' resting strokes, a shade firmer than their defaults, so the
 * empty radios and the field's edge keep 3:1 against the dialog (measured in
 * both themes).
 */
const FIRM_RADIO = "not-data-checked:border-muted-foreground";
const FIRM_FIELD = "not-has-aria-invalid:not-has-focus-visible:border-muted-foreground";

const STEPS = ["threshold", "pack", "confirm"] as const;

/** What the dialog saves: the recharge on, its threshold and its pack. */
export interface AutoTopupChoice {
  threshold: number;
  pack: number;
}

interface AiCreditsAutoTopupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The values the dialog opens on (the saved ones, or the defaults). */
  initial: { threshold: string; pack: number };
  packages: AiCreditPackage[];
  /** Without a billing customer, the first recharge's card is the one charged. */
  hasBillingCustomer: boolean;
  /** Saves the choice; resolves false when the server refused it. */
  onSave: (choice: AutoTopupChoice) => Promise<boolean>;
}

/** The threshold field's own rule, as the card always checked it. */
export const autoTopupThresholdError = (
  value: string,
  t: { required: string; minValue: string },
): string | null =>
  value.trim() === "" ? t.required : Number(value) < MIN_AUTO_TOPUP_THRESHOLD ? t.minValue : null;

/**
 * Automatic recharge, set up one decision at a time: the threshold, the pack
 * to add, then the sentence that says exactly what will happen and what it
 * costs, saved from there. A bar per step shows the progress (named for
 * assistive technologies). The card gives it a new `key` each time it opens,
 * so it always starts on the first step with the values it is given.
 */
export const AiCreditsAutoTopupDialog = ({
  open,
  onOpenChange,
  initial,
  packages,
  hasBillingCustomer,
  onSave,
}: AiCreditsAutoTopupDialogProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const tCommon = useTranslations("common");
  const tValidation = useTranslations("validation");
  const format = useFormatter();
  const formatPrice = (cents: number) =>
    format.number(cents / 100, { style: "currency", currency: "EUR" });
  const formatUnitPrice = (cents: number) =>
    format.number(cents / 100, {
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    });

  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<"forward" | "backward">("forward");
  const [threshold, setThreshold] = useState(initial.threshold);
  const [pack, setPack] = useState(initial.pack);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const stepId = STEPS[step];
  const stepTitles = [t("autoTopup.thresholdTitle"), t("autoTopup.packLabel"), tCommon("confirm")];
  const popular = popularPackIndex(packages.length);
  const selected = packages[pack];
  const thresholdError = autoTopupThresholdError(threshold, {
    required: tValidation("required"),
    minValue: tValidation("minValue", { min: MIN_AUTO_TOPUP_THRESHOLD }),
  });

  const goTo = (next: number) => {
    setDirection(next < step ? "backward" : "forward");
    setStep(next);
    setError(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (stepId === "threshold") {
      if (!thresholdError) goTo(1);
      return;
    }
    if (stepId === "pack") {
      if (selected) goTo(2);
      return;
    }
    setSaving(true);
    setError(false);
    const ok = await onSave({ threshold: Math.trunc(Number(threshold)), pack }).catch(() => false);
    setSaving(false);
    if (!ok) setError(true);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogPopup className="sm:max-w-lg">
        <form onSubmit={handleSubmit} className="contents" noValidate>
          <DialogHeader sky="pink" className="gap-4">
            <DialogIcon tone="ai">
              <RefreshCw />
            </DialogIcon>
            <DialogTitle>{t("autoTopup.title")}</DialogTitle>
            <DialogDescription>{t("autoTopup.description")}</DialogDescription>
            {/* One bar per step, lit up to the current one; the steps are
                named for assistive technologies, the current one marked. */}
            <ol className="flex gap-1.5 self-stretch">
              {STEPS.map((id, index) => (
                <li
                  key={id}
                  aria-current={index === step ? "step" : undefined}
                  className={cn(
                    "h-1 flex-1 rounded-full transition-colors duration-500 motion-reduce:transition-none",
                    index <= step ? "bg-foreground" : "bg-muted-foreground/70",
                  )}
                >
                  <span className="sr-only">{stepTitles[index]}</span>
                </li>
              ))}
            </ol>
          </DialogHeader>

          <DialogPanel>
            <StepContent key={step} direction={direction} className="space-y-4">
              {stepId === "threshold" && (
                <div className="space-y-2">
                  <Label htmlFor={THRESHOLD_ID} className="text-[15px] leading-snug font-medium">
                    {stepTitles[0]}
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id={THRESHOLD_ID}
                      type="number"
                      inputMode="numeric"
                      min={MIN_AUTO_TOPUP_THRESHOLD}
                      step={1}
                      autoFocus
                      value={threshold}
                      onChange={(event) => {
                        setThreshold(event.target.value);
                        setError(false);
                      }}
                      aria-invalid={thresholdError ? true : undefined}
                      aria-describedby={
                        thresholdError
                          ? `${THRESHOLD_ERROR_ID} ${THRESHOLD_HINT_ID}`
                          : THRESHOLD_HINT_ID
                      }
                      className={cn("w-28 tabular-nums", FIRM_FIELD)}
                    />
                    <span className="text-muted-foreground text-sm">{t("creditsUnit")}</span>
                  </div>
                  {thresholdError && (
                    <p id={THRESHOLD_ERROR_ID} role="alert" className="text-destructive text-sm">
                      {thresholdError}
                    </p>
                  )}
                  <p id={THRESHOLD_HINT_ID} className="text-muted-foreground text-sm tabular-nums">
                    {t("autoTopup.thresholdHint", { count: LOW_BALANCE_CREDITS })}
                  </p>
                </div>
              )}

              {stepId === "pack" && (
                <div className="space-y-3">
                  <p
                    id="ai-credits-auto-pack-label"
                    className="text-[15px] leading-snug font-medium"
                  >
                    {stepTitles[1]}
                  </p>
                  <RadioGroup
                    aria-labelledby="ai-credits-auto-pack-label"
                    value={String(pack)}
                    onValueChange={(value) => setPack(Number(value))}
                    className="gap-2"
                  >
                    {packages.map((item, index) => {
                      const savings = packSavingsPercent(item, packages);
                      return (
                        <label
                          key={`${item.credits}-${item.priceCents}`}
                          className="bg-card ring-border not-has-data-checked:hover:ring-foreground/20 has-data-checked:ring-primary has-focus-visible:ring-ring/50 flex min-h-14 cursor-pointer items-center gap-3 rounded-xl px-3.5 py-3 ring-1 transition-[box-shadow] duration-150 ring-inset has-data-checked:ring-2 has-focus-visible:ring-[3px]"
                        >
                          <Radio value={String(index)} className={FIRM_RADIO} />
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-sm font-semibold tabular-nums">
                                {format.number(item.credits)}{" "}
                                <span className="text-muted-foreground font-normal">
                                  {t("topup.credits")}
                                </span>
                              </span>
                              {index === popular && packages.length > 1 && (
                                <Badge variant="tertiary" className="text-muted-foreground">
                                  {t("topup.popular")}
                                </Badge>
                              )}
                            </span>
                            <span className="text-muted-foreground text-xs tabular-nums">
                              {t("topup.perCredit", {
                                amount: formatUnitPrice(packUnitCents(item)),
                              })}
                              {savings !== null && (
                                <> · {t("topup.savings", { percent: savings })}</>
                              )}
                            </span>
                          </span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums">
                            {formatPrice(item.priceCents)}
                          </span>
                        </label>
                      );
                    })}
                  </RadioGroup>
                </div>
              )}

              {stepId === "confirm" && selected && (
                <div className="space-y-4">
                  <p aria-live="polite" className="text-base leading-relaxed text-pretty">
                    <AutoTopupSummary threshold={Math.trunc(Number(threshold))} pack={selected} />
                  </p>
                  {!hasBillingCustomer && (
                    <p className="text-muted-foreground flex items-start gap-2 text-sm">
                      <CreditCard aria-hidden className="mt-0.5 size-4 shrink-0" />
                      {t("autoTopup.noCard")}
                    </p>
                  )}
                  {error && (
                    <p role="alert" className="text-destructive text-sm">
                      {t("topup.errors.generic")}
                    </p>
                  )}
                </div>
              )}
            </StepContent>
          </DialogPanel>

          <DialogFooter>
            {step === 0 ? (
              <DialogClose render={<Button type="button" variant="ghost" className="sm:mr-auto" />}>
                {tCommon("cancel")}
              </DialogClose>
            ) : (
              <Button
                type="button"
                variant="ghost"
                className="sm:mr-auto"
                disabled={saving}
                onClick={() => goTo(step - 1)}
              >
                {tCommon("back")}
              </Button>
            )}
            {stepId === "confirm" ? (
              <Button type="submit" isPending={saving}>
                {t("autoTopup.save")}
              </Button>
            ) : (
              <Button
                type="submit"
                disabled={stepId === "threshold" ? thresholdError !== null : !selected}
              >
                {tCommon("next")}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
};
