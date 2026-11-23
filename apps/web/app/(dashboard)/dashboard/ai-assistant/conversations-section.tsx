"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Bot, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";

import {
  Button,
  Card,
  CardPanel,
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTab,
} from "@louez/ui";
import type { AdvisorConversationFilter } from "@louez/validations";

import { AdvisorConversationSheet } from "@/components/dashboard/advisor-conversation-sheet";
import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import { orpc } from "@/lib/orpc/react";

import { ConversationCard } from "./conversations/conversation-card";
import { ConversationRow } from "./conversations/conversation-row";
import { ConversationsEmptyState } from "./conversations/conversations-empty-state";

const PAGE_SIZE = 20;

interface AdvisorConversationsSectionProps {
  /** Whether each source that feeds this page is switched on (empty state). */
  advisorEnabled: boolean;
  voiceEnabled: boolean;
}

export const AdvisorConversationsSection = ({
  advisorEnabled,
  voiceEnabled,
}: AdvisorConversationsSectionProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.conversations");
  const tNeedsALook = useTranslations("dashboard.needsALook");
  const searchParams = useSearchParams();

  const [filter, setFilter] = useState<AdvisorConversationFilter>("all");
  const [page, setPage] = useState(1);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);

  // Deep link (e.g. from the owner callback email): ?conversation=<id> opens
  // that call directly so the owner can read it and replay the recording.
  useEffect(() => {
    const id = searchParams.get("conversation");
    if (id) setSelectedConversationId(id);
  }, [searchParams]);

  const conversationsQuery = useQuery({
    ...orpc.dashboard.aiAdvisor.listConversations.queryOptions({
      input: { filter, page, pageSize: PAGE_SIZE },
    }),
    placeholderData: (previousData) => previousData,
  });

  const conversations = conversationsQuery.data?.conversations ?? [];
  const totalCount = conversationsQuery.data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  // No conversation at all: explain what feeds the page instead of showing filters.
  const hasNoConversation = !conversationsQuery.isPending && filter === "all" && totalCount === 0;

  const handleFilterChange = (value: unknown) => {
    if (value === "all" || value === "converted" || value === "not_converted") {
      setFilter(value);
      setPage(1);
    }
  };

  const sheet = (
    <AdvisorConversationSheet
      conversationId={selectedConversationId}
      onOpenChange={(open) => {
        if (!open) setSelectedConversationId(null);
      }}
    />
  );

  if (hasNoConversation) {
    return (
      <>
        <ConversationsEmptyState advisorEnabled={advisorEnabled} voiceEnabled={voiceEnabled} />
        {sheet}
      </>
    );
  }

  // The page owns the heading; the card is just the surface the list sits on.
  return (
    <Card className="flex min-w-0 flex-col">
      <CardPanel className="flex-1 space-y-4 p-4 sm:p-5">
        {/* Filters wait for the first answer: with no conversation at all they never show. */}
        {!(filter === "all" && conversationsQuery.isPending) && (
        <Tabs value={filter} onValueChange={handleFilterChange} className="sm:items-start">
          <TabsList className="w-full sm:w-auto">
            <TabsTab value="all" className="flex-1 sm:flex-none">
              {t("filterAll")}
            </TabsTab>
            <TabsTab value="converted" className="flex-1 sm:flex-none">
              {t("filterConverted")}
            </TabsTab>
            <TabsTab value="not_converted" className="flex-1 sm:flex-none">
              {t("filterNotConverted")}
            </TabsTab>
          </TabsList>
        </Tabs>
        )}

        {conversationsQuery.isPending ? (
          <div className="flex justify-center py-10">
            <Loader2 className="text-muted-foreground h-5 w-5 animate-spin" />
          </div>
        ) : conversations.length === 0 ? (
          <div className="flex flex-col items-center pb-4">
            <DashboardEmptyState
              icon={Bot}
              title={t("empty")}
              description={t("emptyFilteredDescription")}
            />
            <Button variant="outline" className="h-11 sm:h-9" onClick={() => handleFilterChange("all")}>
              {tNeedsALook("viewAll")}
            </Button>
          </div>
        ) : (
          <>
            <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-px pe-0">
                    <span className="sr-only">{t("columnChannel")}</span>
                  </TableHead>
                  <TableHead>{t("columnDate")}</TableHead>
                  <TableHead>{t("columnFirstMessage")}</TableHead>
                  <TableHead>{t("columnExchange")}</TableHead>
                  <TableHead>{t("columnCredits")}</TableHead>
                  <TableHead>{t("columnStatus")}</TableHead>
                  <TableHead>
                    <span className="sr-only">{t("transcriptTitle")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {conversations.map((conversation) => (
                  <ConversationRow
                    key={conversation.id}
                    conversation={conversation}
                    onOpen={setSelectedConversationId}
                  />
                ))}
              </TableBody>
            </Table>
            </div>

            <ul className="divide-y md:hidden">
              {conversations.map((conversation) => (
                <ConversationCard
                  key={conversation.id}
                  conversation={conversation}
                  onOpen={setSelectedConversationId}
                />
              ))}
            </ul>
          </>
        )}

        {totalCount > PAGE_SIZE && (
          <div className="flex items-center justify-between">
            <p className="text-muted-foreground text-sm">{t("pagination", { page, totalPages })}</p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                className="size-11"
                aria-label={t("previousPage")}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page <= 1}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="size-11"
                aria-label={t("nextPage")}
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                disabled={page >= totalPages}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
        {sheet}
      </CardPanel>
    </Card>
  );
};
