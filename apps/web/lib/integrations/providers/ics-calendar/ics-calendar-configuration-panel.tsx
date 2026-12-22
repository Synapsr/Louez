"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Input, toastManager } from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { orpc } from "@/lib/orpc/react";
import { calendarFeedQueries, integrationsMutations } from "@/lib/queries/integrations.queries";

export const IcsCalendarConfigurationPanel = () => {
  const t = useTranslations("dashboard.settings.integrationsHub.providers.icsCalendar");
  const queryClient = useQueryClient();
  const tokenQuery = useQuery(calendarFeedQueries.icsToken());
  const token = tokenQuery.data?.token ?? null;
  const { copy, copied } = useCopyToClipboard();
  const regenerateToken = useMutation(integrationsMutations.regenerateIcsToken());
  const stateQuery = useQuery(
    orpc.dashboard.integrations.getCalendarState.queryOptions({ input: {} }),
  );
  const storeId = stateQuery.data && !("error" in stateQuery.data) ? stateQuery.data.storeId : null;

  const url =
    typeof window !== "undefined" && token && storeId
      ? `${window.location.origin}/api/calendar/ics?store=${storeId}&token=${token}`
      : "";

  const copyUrl = async () => {
    if (!url) return;
    await copy(url);
  };

  const regenerate = () =>
    regenerateToken.mutate(undefined, {
      onSuccess: async (renewed) => {
        queryClient.setQueryData(calendarFeedQueries.icsToken().queryKey, renewed);
        toastManager.add({
          type: "success",
          title: t("panel.toasts.regenerated"),
        });
        // The calendar's dialog holds the old one.
        await queryClient.invalidateQueries({ queryKey: calendarFeedQueries.syncState().queryKey });
      },
    });

  return (
    <SettingsSection>
      {/* The link is the whole integration: it comes first, ready to copy. */}
      <SettingsRow
        layout="stack"
        label={t("panel.urlLabel")}
        description={t("panel.description")}
        htmlFor="ics-url"
        control={
          <div className="flex gap-m">
            <Input
              id="ics-url"
              readOnly
              value={tokenQuery.isPending ? t("panel.loading") : url}
              className="min-w-0 font-data text-body-s"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="shrink-0"
              aria-label={t("panel.copyAction")}
              title={t("panel.copyAction")}
              disabled={!url}
              onClick={copyUrl}
            >
              {copied ? <Check className="text-success h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
        }
      >
        <p className="text-muted-foreground text-body-m">{t("panel.refreshNote")}</p>
      </SettingsRow>

      <SettingsRow
        layout="stack"
        label={t("panel.regenerateLabel")}
        description={t("panel.regenerateDescription")}
      >
        <div>
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            disabled={regenerateToken.isPending}
            onClick={regenerate}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t("panel.regenerateAction")}
          </Button>
        </div>
      </SettingsRow>
    </SettingsSection>
  );
};
