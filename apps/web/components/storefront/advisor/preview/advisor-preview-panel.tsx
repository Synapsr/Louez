"use client";

import { useTranslations } from "next-intl";

import { AdvisorComposer } from "../advisor-composer";
import { AdvisorMessages } from "../advisor-messages";
import { AdvisorPanelHeader } from "../advisor-panel-header";
import { AdvisorSuggestions } from "../advisor-suggestions";

interface AdvisorPreviewPanelProps {
  displayName: string;
  welcomeMessage: string;
}

const noop = () => {};

/** The open panel as a customer first sees it, built from the live panel's parts. */
export const AdvisorPreviewPanel = ({ displayName, welcomeMessage }: AdvisorPreviewPanelProps) => {
  const t = useTranslations("storefront.advisor");

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-overlay">
      <AdvisorPanelHeader title={displayName.trim() || t("title")} />
      <div className="px-4 py-4">
        <AdvisorMessages
          messages={[]}
          isLoading={false}
          welcomeText={welcomeMessage.trim() || t("welcome")}
        />
        <AdvisorSuggestions intent={null} onPick={noop} />
      </div>
      <AdvisorComposer errorMessage={null} onSend={noop} isLoading={false} />
    </div>
  );
};
