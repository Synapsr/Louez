"use client";

import { useState } from "react";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CancellationPolicy } from "@louez/types";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Label,
  Switch,
  Textarea,
  useControlsDisabled,
} from "@louez/ui";

type WindowUnit = "hours" | "days";

interface CancellationPolicyCardProps {
  value: CancellationPolicy;
  onChange: (next: CancellationPolicy) => void;
}

const inferInitialUnit = (hours: number | null): WindowUnit =>
  hours !== null && hours >= 72 && hours % 24 === 0 ? "days" : "hours";

/**
 * Dashboard card to configure the store's structured cancellation policy
 * (`StoreSettings.cancellationPolicy`).
 */
export const CancellationPolicyCard = ({ value, onChange }: CancellationPolicyCardProps) => {
  const t = useTranslations("dashboard.settings.cancellationPolicy");
  const tCommon = useTranslations("common");
  const controlsDisabled = useControlsDisabled();
  const [unit, setUnit] = useState<WindowUnit>(() =>
    inferInitialUnit(value.freeCancellationHours),
  );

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

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <RotateCcw className="h-5 w-5 shrink-0" />
              {t("title")}
            </CardTitle>
            <CardDescription>{t("description")}</CardDescription>
          </div>
          <Switch
            checked={value.enabled}
            disabled={controlsDisabled}
            onCheckedChange={(checked) => onChange({ ...value, enabled: Boolean(checked) })}
            aria-label={t("enableLabel")}
          />
        </div>
      </CardHeader>

      {value.enabled ? (
        <CardContent className="grid gap-4">
          <div className="grid max-w-sm gap-2">
            <Label htmlFor="free-cancellation-window">{t("freeWindowLabel")}</Label>
            <div className="border-input dark:bg-input/30 has-[:focus]:border-ring has-[:focus]:ring-ring/50 flex h-9 rounded-md border bg-transparent shadow-xs has-[:focus]:ring-[3px]">
              <input
                id="free-cancellation-window"
                type="number"
                min={0}
                max={unit === "days" ? 365 : 8760}
                step={1}
                disabled={controlsDisabled}
                value={displayAmount}
                onChange={(event) => handleAmountChange(event.target.value)}
                className="min-w-0 flex-1 [appearance:textfield] rounded-l-md bg-transparent px-3 text-base outline-none md:text-sm [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <select
                disabled={controlsDisabled}
                value={unit}
                onChange={(event) => handleUnitChange(event.target.value as WindowUnit)}
                className="border-input bg-muted/50 text-muted-foreground h-full cursor-pointer rounded-r-md border-l px-2.5 text-sm outline-none"
              >
                <option value="hours">{tCommon("hourUnit", { count: 2 })}</option>
                <option value="days">{tCommon("dayUnit", { count: 2 })}</option>
              </select>
            </div>
            <p className="text-muted-foreground text-xs">{t("freeWindowHelp")}</p>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="cancellation-custom-note">{t("customNoteLabel")}</Label>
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
            <p className="text-muted-foreground text-xs">{t("customNoteHelp")}</p>
          </div>
        </CardContent>
      ) : null}
    </Card>
  );
};
