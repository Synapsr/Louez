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
    <div className="mx-auto flex max-w-xl flex-col items-center gap-5 py-6 text-center sm:py-10">
      <AiMascot
        role="advisor"
        state={advisorEnabled || voiceEnabled ? "idle" : "sleep"}
        size={64}
      />
      <div className="space-y-1.5">
        <h2 className="text-lg font-semibold">{t("empty")}</h2>
        <p className="text-muted-foreground text-sm text-balance">{t("emptyDescription")}</p>
      </div>

      <ul className="w-full divide-y border-y text-left">
        {sources.map((source) => (
          <li key={source.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <DashboardIconTile icon={source.icon} size="sm" />
            <div className="min-w-0 flex-1 basis-48">
              <p className="text-sm font-medium">{source.title}</p>
              <p className="text-muted-foreground text-xs">{source.description}</p>
            </div>
            <div className="ml-11 flex items-center gap-2 sm:ml-0">
              <Badge variant={source.enabled ? "success" : "tertiary"}>
                {source.enabled ? t("sourceActive") : t("sourceInactive")}
              </Badge>
              <Button
                variant="outline"
                className="h-11 sm:h-9"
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
