"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight, MessagesSquare, Phone } from "lucide-react";

import { Badge, Button } from "@louez/ui";

import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";

interface ConversationsEmptyStateProps {
  advisorEnabled: boolean;
  voiceEnabled: boolean;
}

/**
 * No conversation yet: say what feeds this page and whether it is switched
 * on, with one click to each source's settings. The mascot sleeps while
 * neither source is on.
 */
export const ConversationsEmptyState = ({
  advisorEnabled,
  voiceEnabled,
}: ConversationsEmptyStateProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.conversations");
  const tPages = useTranslations("dashboard.aiAssistant.pages");
  const tHero = useTranslations("dashboard.aiAssistant.hero");

  const sources = [
    {
      id: "advisor",
      icon: MessagesSquare,
      title: tPages("advisor.title"),
      description: tHero("advisor.b1"),
      enabled: advisorEnabled,
      href: "/dashboard/ai-assistant/advisor",
    },
    {
      id: "voice",
      icon: Phone,
      title: tPages("voice.title"),
      description: tHero("voice.b1"),
      enabled: voiceEnabled,
      href: "/dashboard/ai-assistant/voice",
    },
  ];

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-xxl py-xxl text-center sm:py-[calc(var(--space-xxl)*5/3)]">
      <AiMascot
        role="advisor"
        state={advisorEnabled || voiceEnabled ? "idle" : "sleep"}
        size={64}
      />
      <div className="space-y-s">
        <h2 className="text-body-l font-heavy">{t("empty")}</h2>
        <p className="text-muted-foreground text-body-m text-balance">{t("emptyDescription")}</p>
      </div>

      <ul className="w-full divide-y edge-y-s text-left">
        {sources.map((source) => (
          <li key={source.id} className="flex flex-wrap items-center gap-x-l gap-y-m py-l">
            <DashboardIconTile icon={source.icon} size="sm" />
            <div className="min-w-0 flex-1 basis-48">
              <p className="text-body-m font-medium">{source.title}</p>
              <p className="text-muted-foreground text-body-s">{source.description}</p>
            </div>
            <div className="ml-[calc(var(--space-xxl)*1.75)] flex items-center gap-m sm:ml-zero">
              <Badge variant={source.enabled ? "success" : "tertiary"}>
                {source.enabled ? t("sourceActive") : t("sourceInactive")}
              </Badge>
              <Button
                variant="outline"
                touch
                render={<Link href={source.href} />}
              >
                {source.enabled ? t("sourceManage") : tHero("activate")}
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};
