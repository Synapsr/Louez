"use client";

import { useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { parseAsStringLiteral, useQueryState } from "nuqs";

import { Button, Tabs, TabsList, TabsTab } from "@louez/ui";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";
import {
  NEEDS_A_LOOK_GROUP_NAMES,
  needsALookGroupOf,
  type NeedsALookGroup,
  type NeedsALookItem,
} from "@/lib/inbox/needs-a-look";
import { describeNeedsALookItem } from "@/lib/inbox/needs-a-look-display";

import { NeedsALookDetails } from "./needs-a-look-details";
import { NeedsALookRow } from "./needs-a-look-row";
import { NeedsALookRowBoundary } from "./needs-a-look-row-boundary";
import { useNeedsALook } from "./use-needs-a-look";

interface NeedsALookListProps {
  items: NeedsALookItem[];
  /** Some kinds could not be read: the list may be incomplete. */
  incomplete: boolean;
  /** The member may mark items handled (write access). */
  canAcknowledge: boolean;
}

/**
 * The items that need a look, oldest first, as rows on the page (no card),
 * each opening in the drawer (`NeedsALookDetails`), or the dashboard's empty
 * state, its line drawing of rows all checked. Once items of two families
 * or more wait, an underlined filter by family (payments, deposits…), each
 * with its count; only the families present are offered.
 */
export const NeedsALookList = ({ items, incomplete, canAcknowledge }: NeedsALookListProps) => {
  const t = useTranslations("dashboard.needsALook");
  const tErrors = useTranslations("errors");
  const { format, visible, acknowledge, pendingId } = useNeedsALook(items);
  const router = useRouter();
  // The list comes with the page: reading it again is refreshing the page,
  // the button spinning until the new one has arrived.
  const [isRetrying, startRetry] = useTransition();
  // The item open in the drawer; one marked handled leaves `visible`, and the drawer with it.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedItem = visible.find((item) => item.id === selectedId) ?? null;
  // In the URL (`?kind=`), so a reload or a shared link keeps the tab.
  const [chosenGroup, setChosenGroup] = useQueryState(
    "kind",
    parseAsStringLiteral(["all", ...NEEDS_A_LOOK_GROUP_NAMES]).withDefault("all"),
  );
  const counts = new Map<NeedsALookGroup, number>();
  for (const item of visible) {
    const group = needsALookGroupOf(item.type);
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  const groups = NEEDS_A_LOOK_GROUP_NAMES.filter((group) => counts.has(group));
  // A family emptied (its last item marked handled) gives way to all of them.
  const group = chosenGroup !== "all" && counts.has(chosenGroup) ? chosenGroup : "all";
  const shown =
    group === "all" ? visible : visible.filter((item) => needsALookGroupOf(item.type) === group);

  return (
    <div className="space-y-l">
      {incomplete && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-x-xl gap-y-m">
          <p className="text-muted-foreground text-body-m">{t("incomplete")}</p>
          <Button
            variant="outline"
            size="sm"
            isPending={isRetrying}
            onClick={() => startRetry(() => router.refresh())}
          >
            <RefreshCw />
            {tErrors("tryAgain")}
          </Button>
        </div>
      )}
      {groups.length > 1 && (
        <Tabs
          value={group}
          onValueChange={(value) =>
            void setChosenGroup(value === "all" ? null : (value as NeedsALookGroup))
          }
          className="max-sm:-mx-l max-sm:overflow-x-auto max-sm:px-l"
        >
          <TabsList variant="underline" aria-label={t("filter.label")}>
            <TabsTab value="all">
              {t("filter.all")}
              <span className="text-muted-foreground tabular-nums">{visible.length}</span>
            </TabsTab>
            {groups.map((option) => (
              <TabsTab key={option} value={option}>
                {t(`filter.${option}`)}
                <span className="text-muted-foreground tabular-nums">{counts.get(option)}</span>
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      )}
      {visible.length === 0 ? (
        <HomeEmptyState
          illustration="checks"
          title={t("empty.title")}
          description={t("empty.description")}
        />
      ) : (
        <ul className="divide-border/70 divide-y">
          {shown.map((item) => (
            <li key={item.id} className="py-xs empty:hidden">
              <NeedsALookRowBoundary>
                <NeedsALookRow
                  item={item}
                  display={describeNeedsALookItem(item, format)}
                  onOpen={() => setSelectedId(item.id)}
                />
              </NeedsALookRowBoundary>
            </li>
          ))}
        </ul>
      )}
      <NeedsALookDetails
        selected={
          selectedItem
            ? { item: selectedItem, display: describeNeedsALookItem(selectedItem, format) }
            : null
        }
        onClose={() => setSelectedId(null)}
        canAcknowledge={canAcknowledge}
        pending={pendingId !== null && pendingId === selectedId}
        onAcknowledge={acknowledge}
      />
    </div>
  );
};
