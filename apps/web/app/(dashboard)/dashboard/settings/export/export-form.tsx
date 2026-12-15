"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { ButtonGroup } from "@louez/ui/components/button-group";
import { DownloadIcon } from "@louez/ui/icons";
import type { ReservationStatus } from "@louez/validations";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { formatExportCalendarDate } from "@/lib/export/date-range";
import { contractExportStatuses } from "@/lib/export/types";
import type { DayRange } from "@/lib/utils/util.day-range";

import { ContractStatusesField } from "./contract-statuses-field";
import { CustomerExportOptions } from "./customer-export-options";
import { EXPORT_ROWS, type PeriodPreset, presetRange } from "./export-kinds";
import { ExportOptionsPopover } from "./export-options-popover";
import { ExportPeriodBar } from "./export-period-bar";
import { useExportDownload } from "./use-export-download";

interface ExportFormProps {
  timezone?: string;
}

/**
 * The period first, chosen once (last month by default: the accountant's
 * folder), then one line per export that downloads its file in a click. The
 * rare settings (the contracts' statuses, which customers, their sensitive
 * fields) wait behind « Options ».
 */
export const ExportForm = ({ timezone }: ExportFormProps) => {
  const t = useTranslations("dashboard.settings.export");
  const today = formatExportCalendarDate(new Date(), timezone);
  const [preset, setPreset] = useState<PeriodPreset | null>("lastMonth");
  const [range, setRange] = useState<DayRange>(() => presetRange("lastMonth", today));
  const [statuses, setStatuses] = useState<Set<ReservationStatus>>(
    () => new Set(contractExportStatuses),
  );
  const [customersOnlyPeriod, setCustomersOnlyPeriod] = useState(false);
  const [includeSensitive, setIncludeSensitive] = useState(false);
  const { download, pending } = useExportDownload();

  const descriptionOf = (kind: (typeof EXPORT_ROWS)[number]["kind"]) =>
    kind === "customers"
      ? `${customersOnlyPeriod ? t("customers.scopePeriod") : t("customers.scopeAll")} · ${t("customers.description")}`
      : t(`${kind}.description`);

  const rangeOf = (kind: (typeof EXPORT_ROWS)[number]["kind"]) =>
    kind === "products" || (kind === "customers" && !customersOnlyPeriod) ? null : range;

  return (
    <div className="space-y-l">
      <ExportPeriodBar
        preset={preset}
        range={range}
        today={today}
        onPresetChange={(value) => {
          setPreset(value);
          setRange(presetRange(value, today));
        }}
        onRangeChange={(value) => {
          setPreset(null);
          setRange(value);
        }}
      />

      <SettingsSection>
        {EXPORT_ROWS.map(({ kind, formats }) => (
          <SettingsRow
            key={kind}
            label={
              <span className="inline-flex flex-wrap items-baseline gap-x-s">
                {t(`${kind}.title`)}
                {kind === "contracts" && (
                  <ExportOptionsPopover>
                    <ContractStatusesField selected={statuses} onChange={setStatuses} />
                  </ExportOptionsPopover>
                )}
                {kind === "customers" && (
                  <ExportOptionsPopover>
                    <CustomerExportOptions
                      onlyPeriod={customersOnlyPeriod}
                      onOnlyPeriodChange={setCustomersOnlyPeriod}
                      includeSensitive={includeSensitive}
                      onIncludeSensitiveChange={setIncludeSensitive}
                    />
                  </ExportOptionsPopover>
                )}
              </span>
            }
            description={descriptionOf(kind)}
            control={
              <div className="flex @md/section:justify-end">
                <ButtonGroup aria-label={t(`${kind}.button`)}>
                  {formats.map((format) => (
                    <Button
                      key={format}
                      type="button"
                      variant="outline"
                      size="sm"
                      isPending={pending?.kind === kind && pending.format === format}
                      disabled={pending !== undefined}
                      aria-label={`${t(`${kind}.button`)} (${format.toUpperCase()})`}
                      onClick={() =>
                        download({
                          kind,
                          format,
                          range: rangeOf(kind),
                          statuses,
                          includeSensitive,
                        })
                      }
                    >
                      {formats.length === 1 && <DownloadIcon data-slot="icon" />}
                      {format.toUpperCase()}
                    </Button>
                  ))}
                </ButtonGroup>
              </div>
            }
          />
        ))}
      </SettingsSection>
    </div>
  );
};
