"use client";

import { useId } from "react";

import { useTranslations } from "next-intl";

import { Button, Checkbox, Label } from "@louez/ui";
import type { ReservationStatus } from "@louez/validations";

import { contractExportStatuses } from "@/lib/export/types";

interface ContractStatusesFieldProps {
  selected: Set<ReservationStatus>;
  onChange: (selected: Set<ReservationStatus>) => void;
}

/**
 * The reservation statuses whose contracts go in the archive, all ticked at
 * first: the title with « clear all » facing it, then two even columns.
 */
export const ContractStatusesField = ({ selected, onChange }: ContractStatusesFieldProps) => {
  const t = useTranslations("dashboard");
  const labelId = useId();
  const allSelected = selected.size === contractExportStatuses.length;

  const toggle = (status: ReservationStatus) => {
    const next = new Set(selected);
    if (next.has(status)) next.delete(status);
    else next.add(status);
    onChange(next);
  };

  return (
    <div className="space-y-m">
      <div className="flex items-center justify-between gap-l">
        <p id={labelId} className="text-body-m font-medium">
          {t("settings.export.contracts.statusesLabel")}
        </p>
        <Button
          type="button"
          variant="link"
          size="xs"
          className="text-muted-foreground h-auto p-zero font-regular"
          onClick={() => onChange(allSelected ? new Set() : new Set(contractExportStatuses))}
        >
          {allSelected
            ? t("settings.export.contracts.clearAll")
            : t("settings.export.contracts.selectAll")}
        </Button>
      </div>
      <div role="group" aria-labelledby={labelId} className="grid grid-cols-2 gap-x-xl gap-y-s">
        {contractExportStatuses.map((status) => (
          <Label
            key={status}
            className="flex min-h-7 cursor-pointer items-center gap-m font-regular pointer-coarse:min-h-10"
          >
            <Checkbox checked={selected.has(status)} onCheckedChange={() => toggle(status)} />
            <span className="min-w-0">{t(`calendar.status.${status}`)}</span>
          </Label>
        ))}
      </div>
    </div>
  );
};
