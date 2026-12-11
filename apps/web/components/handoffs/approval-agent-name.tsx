import { useTranslations } from "next-intl";

import type { ApprovalAgent } from "@louez/api/services/approval-page";

import { AgentClientIdentity } from "@/components/agent-connections/agent-client-identity";

/** Who asks for an approval: an OAuth client as the consent page names it, the API key by its name, or Louez's in-app assistant. */
export const ApprovalAgentName = ({ agent }: { agent: ApprovalAgent }) => {
  const t = useTranslations("handoff.operation_approval");
  if (agent.kind === "oauth" && agent.client) return <AgentClientIdentity client={agent.client} />;
  const name =
    agent.kind === "assistant"
      ? t("inAppAssistant")
      : agent.kind === "api_key"
        ? agent.name
          ? t("apiKey", { name: agent.name })
          : t("apiKeyUnnamed")
        : (agent.name ?? t("unnamedAgent"));
  return <p className="text-body-m font-medium wrap-break-word">{name}</p>;
};
