"use client";

import { useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, toastManager } from "@louez/ui";

import { AgentLogos } from "@/components/agent-connections/agent-logos";
import { ConnectAgentDialog } from "@/components/agent-connections/connect-agent-dialog";
import { apiErrorKey } from "@/lib/orpc/errors";
import { accountMutations } from "@/lib/queries/account.queries";

import { HomeOfferTile } from "./home-offer-tile";
import { HomeOfferDismiss } from "./home-offer-dismiss";
import { AGENT_ASSISTANT_NOTICE_ID } from "./util.agent-assistant";

interface AgentAssistantNoticeProps {
  mcpUrl: string;
  oauthAvailable: boolean;
}

/**
 * The home's offer to connect an AI assistant, as an offer tile: the
 * assistants' marks on a Louez-blue panel, what one does for the store, and
 * a link that opens the connect guide. Closed for good by the user; it stays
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
        mark={<AgentLogos className="grid grid-cols-2 gap-1 space-x-0" />}
        title={t("tileTitle")}
        text={t("tileText")}
        action={
          <Button
            variant="link"
            size="sm"
            onClick={() => setGuideOpen(true)}
            className="text-primary-ink h-auto px-0 font-bold in-[.theme-lagon]:h-auto in-[.theme-lagon]:px-0 [&_svg]:transition-transform hover:[&_svg]:translate-x-0.5"
          >
            {t("action")}
            <ArrowRight />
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
