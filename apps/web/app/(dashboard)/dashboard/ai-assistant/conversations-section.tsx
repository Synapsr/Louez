"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { createColumnHelper, useTable, type SortingState } from "@tanstack/react-table";
import { useTranslations } from "next-intl";
import { parseAsBoolean, parseAsInteger, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useDebouncedCallback } from "use-debounce";

import {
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
import {
  advisorConversationSortSchema,
  type AdvisorConversationFilter,
  type AdvisorConversationSort,
} from "@louez/validations";

import { AdvisorConversationSheet } from "@/components/dashboard/advisor-conversation-sheet";
import { DataTableSortHead, sortableTableFeatures } from "@/components/dashboard/shared/data-table";
import { FilteredEmptyState } from "@/components/dashboard/shared/filtered-empty-state";
import {
  LIST_CONTROL,
  LIST_TABLE_FRAME,
  ListCount,
  ListToolbar,
} from "@/components/dashboard/shared/list-toolbar";
import { getConversationOutcome } from "@/components/dashboard/util.advisor-conversation";
import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { orpc } from "@/lib/orpc/react";

import { ConversationCard } from "./conversations/conversation-card";
import { ConversationRow } from "./conversations/conversation-row";
import { ConversationsEmptyState } from "./conversations/conversations-empty-state";
import { ConversationsListSkeleton } from "./conversations/conversations-list-skeleton";
import type { ConversationListItem } from "./conversations/use-conversation-meta";

const PAGE_SIZE = 20;

/** Converted first when the status sorts down, as the list reads its outcomes. */
const OUTCOME_ORDER = { converted: 2, validated: 1, not_converted: 0 } as const;

const column = createColumnHelper<typeof sortableTableFeatures, ConversationListItem>();

/**
 * The sortable columns. The server sorts, across every page (`manualSorting`):
 * TanStack only drives the heads; the cells stay hand-written in `ConversationRow`.
 */
const columns = column.columns([
  column.accessor((conversation) => new Date(conversation.createdAt).getTime(), {
    id: "date",
    sortFn: "basic",
    sortDescFirst: true,
  }),
  column.accessor((conversation) => conversation.channel, { id: "channel", sortFn: "words" }),
  column.accessor((conversation) => conversation.messageCount, {
    id: "exchange",
    sortFn: "basic",
    sortDescFirst: true,
  }),
  column.accessor((conversation) => conversation.creditsUsed, {
    id: "credits",
    sortFn: "basic",
    sortDescFirst: true,
  }),
  column.accessor((conversation) => OUTCOME_ORDER[getConversationOutcome(conversation)], {
    id: "status",
    sortFn: "basic",
    sortDescFirst: true,
  }),
]);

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
  // The search and the sort too.
  const [{ filter, page: pageParam, q, sort, desc }, setListState] = useQueryStates({
    filter: parseAsStringLiteral(FILTERS).withDefault("all"),
    page: parseAsInteger.withDefault(1),
    q: parseAsString.withDefault(""),
    sort: parseAsStringLiteral(advisorConversationSortSchema.options),
    desc: parseAsBoolean,
  });
  // Typed at once in the field, sent to the server once the typing pauses.
  const [searchDraft, setSearchDraft] = useState(q);
  const commitSearch = useDebouncedCallback((term: string) => {
    void setListState({ q: term.trim() || null, page: 1 });
  }, 300);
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
      input: {
        filter,
        search: q || undefined,
        sort: sort ?? undefined,
        desc: desc ?? undefined,
        page,
        pageSize: PAGE_SIZE,
      },
    }),
    placeholderData: (previousData) => previousData,
  });

  const conversations = useMemo(
    () => conversationsQuery.data?.conversations ?? [],
    [conversationsQuery.data],
  );
  // The newest first, as the server sends them, until a head is clicked.
  const sorting: SortingState = sort ? [{ id: sort, desc: desc ?? true }] : [];
  const table = useTable({
    features: sortableTableFeatures,
    columns,
    data: conversations,
    getRowId: (conversation) => conversation.id,
    state: { sorting },
    manualSorting: true,
    onSortingChange: (updater) => {
      const [next] = typeof updater === "function" ? updater(sorting) : updater;
      void setListState({
        sort: (next?.id as AdvisorConversationSort | undefined) ?? null,
        desc: next ? next.desc : null,
        page: 1,
      });
    },
  });
  // Already in the server's order.
  const sortedConversations = table.getRowModel().rows.map((row) => row.original);
  const sortColumn = (id: string) => table.getColumn(id)!;
  const totalCount = conversationsQuery.data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  // A page past the last one (an old link, a list that shrank): back to the
  // last page that exists, so its conversations and the pagination show.
  const loadedTotal = conversationsQuery.isPlaceholderData ? undefined : conversationsQuery.data?.totalCount;
  useEffect(() => {
    if (loadedTotal === undefined) return;
    const lastPage = Math.max(1, Math.ceil(loadedTotal / PAGE_SIZE));
    if (page > lastPage) void setListState({ page: lastPage === 1 ? null : lastPage });
  }, [loadedTotal, page, setListState]);
  // A list that failed to load is not an empty one: the error is checked first.
  const isError = conversationsQuery.isError;
  // No conversation at all: explain what feeds the page instead of showing filters.
  const hasNoConversation =
    !isError && !conversationsQuery.isPending && filter === "all" && !q && totalCount === 0;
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

  // Flat on the page, like the other lists: the filters, then the table in its rounded frame.
  return (
    <div className="flex min-w-0 flex-col gap-xl">
        {/* One bar: the search, then the status filters beside it while the
            room lasts (they drop under it on a phone), the count at the end.
            It waits for the first answer: with no conversation at all it never shows. */}
        {!(filter === "all" && !q && (conversationsQuery.isPending || isError)) && (
          <ListToolbar
            end={
              conversationsQuery.data ? (
                <ListCount>{t("count", { count: totalCount })}</ListCount>
              ) : null
            }
          >
            <SearchInput
              enableShortcut
              placeholder={t("searchPlaceholder")}
              groupClassName={cn("w-full sm:w-80", LIST_CONTROL)}
              value={searchDraft}
              onChange={(event) => {
                setSearchDraft(event.target.value);
                commitSearch(event.target.value);
              }}
              onClear={() => {
                setSearchDraft("");
                commitSearch.cancel();
                void setListState({ q: null, page: 1 });
              }}
              clearLabel={t("clearSearch")}
            />
            {/* Underlined, like every status filter of the dashboard (Réservations,
                Produits). Phones: the three labels share the width at 14px. */}
            <Tabs value={filter} onValueChange={handleFilterChange} className="max-sm:w-full">
              <TabsList
                variant="underline"
                className="w-full max-sm:[&>[data-slot=tabs-tab]]:text-body-m sm:w-auto"
              >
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
          </ListToolbar>
        )}

        {isError ? (
          <QueryErrorState
            onRetry={() => void conversationsQuery.refetch()}
            isRetrying={conversationsQuery.isFetching}
          />
        ) : conversationsQuery.isPending ? (
          <ConversationsListSkeleton />
        ) : conversations.length === 0 ? (
          // Conversations exist, none match the filter: the way back to all of them.
          <FilteredEmptyState
            illustration="conversations"
            title={q ? t("noResultsForSearch", { search: q }) : t("emptyFilteredDescription")}
            onClearSearch={
              q
                ? () => {
                    setSearchDraft("");
                    void setListState({ q: null, page: 1 });
                  }
                : undefined
            }
            clearSearchLabel={t("clearSearch")}
            onResetFilters={filter !== "all" ? () => handleFilterChange("all") : undefined}
            resetFiltersLabel={tNeedsALook("viewAll")}
          />
        ) : (
          <div
            aria-busy={isSwitching}
            className={cn("transition-opacity", isSwitching && "opacity-60")}
          >
            <div className={cn(LIST_TABLE_FRAME, "hidden md:block")}>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <DataTableSortHead column={sortColumn("date")} className="w-px">
                      {t("columnDate")}
                    </DataTableSortHead>
                    <DataTableSortHead column={sortColumn("channel")} className="w-px">
                      {t("columnChannel")}
                    </DataTableSortHead>
                    {/* The column that gives way (its messages truncate): its
                        heading may wrap too. */}
                    <TableHead className="whitespace-normal">{t("columnFirstMessage")}</TableHead>
                    <DataTableSortHead column={sortColumn("exchange")}>
                      {t("columnExchange")}
                    </DataTableSortHead>
                    <DataTableSortHead column={sortColumn("credits")}>
                      {t("columnCredits")}
                    </DataTableSortHead>
                    <DataTableSortHead column={sortColumn("status")}>
                      {t("columnStatus")}
                    </DataTableSortHead>
                    <TableHead>
                      <span className="sr-only">{t("transcriptTitle")}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedConversations.map((conversation) => (
                    <ConversationRow
                      key={conversation.id}
                      conversation={conversation}
                      onOpen={setSelectedConversationId}
                    />
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className={cn(LIST_TABLE_FRAME, "divide-y px-l md:hidden")}>
              {sortedConversations.map((conversation) => (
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
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={goToPage}
            className="px-zero"
          />
        )}
        {sheet}
    </div>
  );
};
