"use client";

import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import { toastManager } from "@louez/ui";
import type { ReservationStatus } from "@louez/validations";

import { triggerExportDownload } from "@/lib/export/download";
import { contractExportStatuses, type ExportFormat } from "@/lib/export/types";
import type { DayRange } from "@/lib/utils/util.day-range";

import type { ExportKind } from "./export-kinds";

interface ExportRequest {
  kind: ExportKind;
  format: ExportFormat | "zip";
  /** Days in the store's calendar; `null` exports everything. */
  range: DayRange | null;
  statuses: Set<ReservationStatus>;
  includeSensitive: boolean;
}

/**
 * Asks the server for one file and hands it to the browser. The picker keeps
 * the period whole, ordered and within a year: only an empty status list is
 * refused here.
 */
export const useExportDownload = () => {
  const t = useTranslations("dashboard.settings.export");
  const locale = useLocale();

  const mutation = useMutation({
    mutationFn: async ({ kind, format, range, statuses, includeSensitive }: ExportRequest) => {
      const params = new URLSearchParams();
      if (range) {
        params.set("startDate", range.from);
        params.set("endDate", range.to);
      }
      if (kind === "contracts") {
        params.set("locale", locale === "en" ? "en" : "fr");
        for (const status of contractExportStatuses) {
          if (statuses.has(status)) params.append("status", status);
        }
      } else {
        params.set("type", kind);
        params.set("format", format);
        if (kind === "customers" && includeSensitive) params.set("includeSensitive", "true");
      }

      const url = kind === "contracts" ? "/api/export/contracts" : "/api/export";
      const response = await fetch(`${url}?${params.toString()}`);
      if (kind === "contracts" && response.status === 404) {
        toastManager.add({ title: t("errors.noContracts"), type: "info" });
        return;
      }
      if (!response.ok) throw new Error(response.statusText);
      await triggerExportDownload(
        response,
        kind === "contracts" ? "contracts.zip" : `export.${format}`,
      );
    },
    onError: () => {
      toastManager.add({ title: t("errors.exportFailed"), type: "error" });
    },
  });

  const download = (request: ExportRequest) => {
    if (request.kind === "contracts" && request.statuses.size === 0) {
      toastManager.add({ title: t("errors.statusRequired"), type: "error" });
      return;
    }
    mutation.mutate(request);
  };

  /** The file being prepared, if any: its button spins, the others wait. */
  const pending = mutation.isPending ? mutation.variables : undefined;

  return { download, pending };
};
