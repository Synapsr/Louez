"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { DEPOSIT_RETURN_DEADLINE_DAYS_MAX } from "@louez/api/contracts/deposit-returns";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Switch,
  useControlsDisabled,
} from "@louez/ui";
import { WalletIcon } from "@louez/ui/icons";

/** The deadline a store starts from when it turns the follow-up on. */
export const DEFAULT_DEPOSIT_RETURN_DEADLINE_DAYS = 14;

interface DepositReturnDeadlineCardProps {
  /** Calendar days after a return; null: no deadline, nothing followed. */
  value: number | null;
  onChange: (next: number | null) => void;
}

/**
 * The store's deposit return deadline (`StoreSettings.depositReturnDeadlineDays`):
 * off by default. Turning it off only hides the follow-up and its alerts.
 */
export const DepositReturnDeadlineCard = ({ value, onChange }: DepositReturnDeadlineCardProps) => {
  const t = useTranslations("dashboard.settings.depositReturn");
  const controlsDisabled = useControlsDisabled();
  // The days as typed, kept while they are not a deadline yet (empty, 0).
  const [draft, setDraft] = useState<string | null>(null);
  const [lastDays, setLastDays] = useState(value ?? DEFAULT_DEPOSIT_RETURN_DEADLINE_DAYS);

  const handleDaysChange = (raw: string) => {
    setDraft(raw);
    const days = Number(raw);
    if (!Number.isInteger(days) || days < 1) return;
    const next = Math.min(DEPOSIT_RETURN_DEADLINE_DAYS_MAX, days);
    setLastDays(next);
    onChange(next);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <WalletIcon className="h-5 w-5 shrink-0" />
              {t("title")}
            </CardTitle>
            <CardDescription>{t("description")}</CardDescription>
          </div>
          <Switch
            checked={value !== null}
            disabled={controlsDisabled}
            onCheckedChange={(checked) => {
              setDraft(null);
              onChange(checked ? lastDays : null);
            }}
            aria-label={t("enableLabel")}
          />
        </div>
      </CardHeader>

      <CardContent className="grid gap-2">
        {value !== null && (
          <div className="grid max-w-xs gap-2">
            <Label htmlFor="deposit-return-deadline-days">{t("daysLabel")}</Label>
            <Input
              id="deposit-return-deadline-days"
              type="number"
              inputMode="numeric"
              min={1}
              max={DEPOSIT_RETURN_DEADLINE_DAYS_MAX}
              step={1}
              disabled={controlsDisabled}
              value={draft ?? String(value)}
              onChange={(event) => handleDaysChange(event.target.value)}
              onBlur={() => setDraft(null)}
            />
            <p className="text-muted-foreground text-xs">
              {t("daysHelp", { max: DEPOSIT_RETURN_DEADLINE_DAYS_MAX })}
            </p>
          </div>
        )}
        <p className="text-muted-foreground text-xs">{t("offHelp")}</p>
      </CardContent>
    </Card>
  );
};
