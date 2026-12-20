"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { DEPOSIT_RETURN_DEADLINE_DAYS_MAX } from "@louez/api/contracts/deposit-returns";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  Switch,
  useControlsDisabled,
} from "@louez/ui";

import { SettingsRow } from "@/components/dashboard/settings-section";

/** The deadline a store starts from when it turns the follow-up on. */
export const DEFAULT_DEPOSIT_RETURN_DEADLINE_DAYS = 14;

interface DepositReturnDeadlineCardProps {
  /** Calendar days after a return; null: no deadline, nothing followed. */
  value: number | null;
  onChange: (next: number | null) => void;
}

/**
 * The store's deposit return deadline (`StoreSettings.depositReturnDeadlineDays`),
 * as rows of the booking rules' "During and after the rental" section: off by
 * default. Turning it off only hides the follow-up and its alerts.
 */
export const DepositReturnDeadlineCard = ({ value, onChange }: DepositReturnDeadlineCardProps) => {
  const t = useTranslations("dashboard.settings.depositReturn");
  const tCommon = useTranslations("common");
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
    <>
      <SettingsRow
        layout="inline"
        label={t("title")}
        description={t("description")}
        control={
          <Switch
            checked={value !== null}
            disabled={controlsDisabled}
            onCheckedChange={(checked) => {
              setDraft(null);
              onChange(checked ? lastDays : null);
            }}
            aria-label={t("enableLabel")}
          />
        }
      >
        <p className="text-muted-foreground max-w-prose text-body-s">{t("offHelp")}</p>
      </SettingsRow>
      {value !== null && (
        <SettingsRow
          label={t("daysLabel")}
          description={t("daysHelp", { max: DEPOSIT_RETURN_DEADLINE_DAYS_MAX })}
          htmlFor="deposit-return-deadline-days"
          control={
            // Figures only, the unit on the right (no browser up/down arrows).
            <InputGroup>
              <InputGroupInput
                id="deposit-return-deadline-days"
                inputMode="numeric"
                autoComplete="off"
                className="tabular-nums"
                disabled={controlsDisabled}
                value={draft ?? String(value)}
                onChange={(event) => handleDaysChange(event.target.value.replace(/\D/g, ""))}
                onBlur={() => setDraft(null)}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>{tCommon("dayUnit", { count: value })}</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
          }
        />
      )}
    </>
  );
};
