"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { parseAsInteger, parseAsStringLiteral, useQueryStates } from "nuqs";
import { Bot, ChevronLeft, ChevronRight } from "lucide-react";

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
import { cn } from "@louez/utils";
import type { AdvisorConversationFilter } from "@louez/validations";

import { AdvisorConversationSheet } from "@/components/dashboard/advisor-conversation-sheet";
import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";
import { orpc } from "@/lib/orpc/react";

import { ConversationCard } from "./conversations/conversation-card";
import { ConversationRow } from "./conversations/conversation-row";
import { ConversationsEmptyState } from "./conversations/conversations-empty-state";
import { ConversationsListSkeleton } from "./conversations/conversations-list-skeleton";

const PAGE_SIZE = 20;

const FILTERS = [
  "all",
  "converted",
  "not_converted",
] as const satisfies readonly AdvisorConversationFilter[];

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

  // Filter and page live in the URL, so a reload, the back button or a shared
  // link land on the same slice of the list.
  const [{ filter, page: pageParam }, setListState] = useQueryStates({
    filter: parseAsStringLiteral(FILTERS).withDefault("all"),
    page: parseAsInteger.withDefault(1),
  });
  const page = Math.max(1, pageParam);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);

  // Deep link (e.g. from the owner callback email): ?conversation=<id> opens
  // that call directly so the owner can read it and replay the recording.
  // Keyed on the id itself: changing the filter or page rewrites the URL but
  // must not reopen a conversation the owner already closed.
  const deepLinkedConversationId = searchParams.get("conversation");
  useEffect(() => {
    if (deepLinkedConversationId) setSelectedConversationId(deepLinkedConversationId);
  }, [deepLinkedConversationId]);

  const conversationsQuery = useQuery({
    ...orpc.dashboard.aiAdvisor.listConversations.queryOptions({
      input: { filter, page, pageSize: PAGE_SIZE },
    }),
    placeholderData: (previousData) => previousData,
  });

  const conversations = conversationsQuery.data?.conversations ?? [];
  const totalCount = conversationsQuery.data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  // A list that failed to load is not an empty one: the error is checked first.
  const isError = conversationsQuery.isError;
  // No conversation at all: explain what feeds the page instead of showing filters.
  const hasNoConversation =
    !isError && !conversationsQuery.isPending && filter === "all" && totalCount === 0;
  // The previous page stays on screen while the next filter or page loads:
  // dimmed, so it does not pass for the new result.
  const isSwitching = conversationsQuery.isPlaceholderData;

  const handleFilterChange = (value: unknown) => {
    if (value === "all" || value === "converted" || value === "not_converted") {
      void setListState({ filter: value, page: 1 });
    }
  };

  const goToPage = (nextPage: number) => {
    void setListState({ page: Math.min(totalPages, Math.max(1, nextPage)) });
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
        {!(filter === "all" && (conversationsQuery.isPending || isError)) && (
        <Tabs value={filter} onValueChange={handleFilterChange} className="sm:items-start">
          {/* Underlined, like every status filter of the dashboard (Réservations, Produits).
              Phones: the three labels share the card's width at the 14px they
              have from `sm` up; at 16px « Non converties » pushed the row out
              of the card. */}
          <TabsList variant="underline" className="w-full max-sm:[&>[data-slot=tabs-tab]]:text-sm sm:w-auto">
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

        {isError ? (
          <QueryErrorState
            onRetry={() => void conversationsQuery.refetch()}
            isRetrying={conversationsQuery.isFetching}
          />
        ) : conversationsQuery.isPending ? (
          <ConversationsListSkeleton />
        ) : conversations.length === 0 ? (
          <div className="flex flex-col items-center pb-4">
            {/* No title: « Aucune conversation pour le moment » is the arrival
                state's; here conversations exist, none match the filter. */}
            <DashboardEmptyState icon={Bot} description={t("emptyFilteredDescription")} />
            <Button variant="outline" className="h-11 sm:h-9" onClick={() => handleFilterChange("all")}>
              {tNeedsALook("viewAll")}
            </Button>
          </div>
        ) : (
          <div
            aria-busy={isSwitching}
            className={cn("transition-opacity", isSwitching && "opacity-60")}
          >
            <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-px pe-0">
                    <span className="sr-only">{t("columnChannel")}</span>
                  </TableHead>
                  <TableHead>{t("columnDate")}</TableHead>
                  {/* The column that gives way (its messages truncate): its
                      heading may wrap too, or on a tablet « Premier message »
                      on one line held the table 9px past its card. */}
                  <TableHead className="whitespace-normal">{t("columnFirstMessage")}</TableHead>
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
          </div>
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
                onClick={() => goToPage(page - 1)}
                disabled={page <= 1}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="size-11"
                aria-label={t("nextPage")}
                onClick={() => goToPage(page + 1)}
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
