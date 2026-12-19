"use client";

import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { useTranslations } from "next-intl";

import { Button, toastManager } from "@louez/ui";

import { ConnectAgentDialog } from "@/components/agent-connections/connect-agent-dialog";
import { apiErrorKey } from "@/lib/orpc/errors";
import { accountMutations } from "@/lib/queries/account.queries";

import { HomeOfferDismiss } from "./home-offer-dismiss";
import { HomeOfferTile } from "./home-offer-tile";
import { AssistantVignette } from "./home-offer-vignettes";
import { AGENT_ASSISTANT_NOTICE_ID } from "./util.agent-assistant";

interface AgentAssistantNoticeProps {
  mcpUrl: string;
  oauthAvailable: boolean;
}

/**
 * The home's offer to connect an AI assistant, as an offer tile: the
 * assistants' marks on the Prune sky and what one does for the store; its
 * button opens the connect guide. Closed for good by the user; it stays
 * until the close is saved, and a failed save keeps it and says so.
 */
export const AgentAssistantNotice = ({ mcpUrl, oauthAvailable }: AgentAssistantNoticeProps) => {
  const t = useTranslations("agentConnections.assistantCard");
  const tErrors = useTranslations("errors");
  const [guideOpen, setGuideOpen] = useState(false);
  const dismissal = useMutation({
    ...accountMutations.dismissNotice(),
    onError: (error) => {
      const key = apiErrorKey(error);
      toastManager.add({
        title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
        type: "error",
      });
    },
  });
  if (dismissal.isSuccess) return null;

  return (
    <>
      <HomeOfferTile
        tone="agent"
        vignette={<AssistantVignette />}
        title={t("tileTitle")}
        text={t("tileText")}
        actions={
          <Button size="sm" onClick={() => setGuideOpen(true)}>
            {t("action")}
          </Button>
        }
        dismiss={
          <HomeOfferDismiss
            label={t("dismiss")}
            disabled={dismissal.isPending}
            onDismiss={() => dismissal.mutate({ noticeId: AGENT_ASSISTANT_NOTICE_ID })}
          />
        }
      />
      <ConnectAgentDialog
        open={guideOpen}
        onOpenChange={setGuideOpen}
        mcpUrl={mcpUrl}
        oauthAvailable={oauthAvailable}
      />
    </>
  );
};
