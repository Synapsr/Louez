"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import type { CancellationPolicy } from "@louez/types";
import {
  InputGroup,
  InputGroupInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
  useControlsDisabled,
} from "@louez/ui";

import { SettingsRow } from "@/components/dashboard/settings-section";

type WindowUnit = "hours" | "days";

interface CancellationPolicyCardProps {
  value: CancellationPolicy;
  onChange: (next: CancellationPolicy) => void;
}

const inferInitialUnit = (hours: number | null): WindowUnit =>
  hours !== null && hours >= 72 && hours % 24 === 0 ? "days" : "hours";

/**
 * The store's structured cancellation policy
 * (`StoreSettings.cancellationPolicy`), as rows of the booking rules'
 * "During and after the rental" section.
 */
export const CancellationPolicyCard = ({ value, onChange }: CancellationPolicyCardProps) => {
  const t = useTranslations("dashboard.settings.cancellationPolicy");
  const tCommon = useTranslations("common");
  const controlsDisabled = useControlsDisabled();
  const [unit, setUnit] = useState<WindowUnit>(() => inferInitialUnit(value.freeCancellationHours));

  const displayAmount =
    value.freeCancellationHours === null
      ? ""
      : unit === "days"
        ? String(Math.round(value.freeCancellationHours / 24))
        : String(value.freeCancellationHours);

  const handleAmountChange = (raw: string) => {
    if (raw === "") {
      onChange({ ...value, freeCancellationHours: null });
      return;
    }
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed < 0) return;
    const hours = unit === "days" ? parsed * 24 : parsed;
    onChange({ ...value, freeCancellationHours: Math.min(8760, hours) });
  };

  const handleUnitChange = (nextUnit: WindowUnit) => {
    setUnit(nextUnit);
    if (value.freeCancellationHours === null) return;
    if (nextUnit === "days") {
      const days = Math.max(1, Math.round(value.freeCancellationHours / 24));
      onChange({ ...value, freeCancellationHours: Math.min(8760, days * 24) });
    }
  };

  const unitOptions: { value: WindowUnit; label: string }[] = [
    { value: "hours", label: tCommon("hourUnit", { count: 2 }) },
    { value: "days", label: tCommon("dayUnit", { count: 2 }) },
  ];

  return (
    <>
      <SettingsRow
        layout="inline"
        label={t("title")}
        description={t("description")}
        control={
          <Switch
            checked={value.enabled}
            disabled={controlsDisabled}
            onCheckedChange={(checked) => onChange({ ...value, enabled: Boolean(checked) })}
            aria-label={t("enableLabel")}
          />
        }
      />

      {value.enabled ? (
        <SettingsRow
          label={t("freeWindowLabel")}
          description={t("freeWindowHelp")}
          htmlFor="free-cancellation-window"
          control={
            // The amount and its unit in one field, drawn like InputDuration
            // (an empty amount stays "no window", not 0).
            <InputGroup className="w-full">
              <InputGroupInput
                id="free-cancellation-window"
                type="number"
                min={0}
                max={unit === "days" ? 365 : 8760}
                step={1}
                disabled={controlsDisabled}
                value={displayAmount}
                onChange={(event) => handleAmountChange(event.target.value)}
                className="min-w-12 [appearance:textfield] tabular-nums [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <Select
                value={unit}
                onValueChange={(next) => {
                  if (next !== null) handleUnitChange(next as WindowUnit);
                }}
                disabled={controlsDisabled}
              >
                <SelectTrigger
                  data-slot="input-group-control"
                  className="bg-muted/50 text-muted-foreground min-h-0 w-auto min-w-0 shrink gap-s self-stretch corner-zero rounded-r-[calc(var(--radius-lg)-1px)] edge-none edge-l-s px-l text-body-m before:hidden focus-visible:ring-0 sm:text-body-m [&_svg]:me-zero [&_svg]:size-3.5"
                >
                  <SelectValue>
                    {unitOptions.find((option) => option.value === unit)?.label}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {unitOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value} label={option.label}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </InputGroup>
          }
        />
      ) : null}

      {value.enabled ? (
        <SettingsRow
          layout="stack"
          label={t("customNoteLabel")}
          description={t("customNoteHelp")}
          htmlFor="cancellation-custom-note"
          control={
            <Textarea
              id="cancellation-custom-note"
              rows={2}
              maxLength={500}
              disabled={controlsDisabled}
              value={value.customNote ?? ""}
              placeholder={t("customNotePlaceholder")}
              onChange={(event) =>
                onChange({
                  ...value,
                  customNote: event.target.value.length > 0 ? event.target.value : null,
                })
              }
            />
          }
        />
      ) : null}
    </>
  );
};
