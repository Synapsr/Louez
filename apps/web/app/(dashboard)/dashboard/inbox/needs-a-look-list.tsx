"use client";

import { useTransition } from "react";

import { useRouter } from "next/navigation";

import { CircleCheck, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Card, CardPanel } from "@louez/ui";

import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import type { NeedsALookItem } from "@/lib/inbox/needs-a-look";
import { describeNeedsALookItem } from "@/lib/inbox/needs-a-look-display";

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

/** The items that need a look, oldest first, or the empty state. */
export const NeedsALookList = ({ items, incomplete, canAcknowledge }: NeedsALookListProps) => {
  const t = useTranslations("dashboard.needsALook");
  const tErrors = useTranslations("errors");
  const { format, visible, acknowledge, pendingId } = useNeedsALook(items);
  const router = useRouter();
  // The list comes with the page: reading it again is refreshing the page,
  // the button spinning until the new one has arrived.
  const [isRetrying, startRetry] = useTransition();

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
      <Card>
        <CardPanel className="p-m sm:p-l">
          {visible.length === 0 ? (
            <DashboardEmptyState
              icon={CircleCheck}
              title={t("empty.title")}
              description={t("empty.description")}
            />
          ) : (
            <ul className="divide-border divide-y">
              {visible.map((item) => (
                <li key={item.id} className="py-xs first:pt-zero last:pb-zero empty:hidden">
                  <NeedsALookRowBoundary>
                    <NeedsALookRow
                      item={item}
                      display={describeNeedsALookItem(item, format)}
                      canAcknowledge={canAcknowledge}
                      pending={pendingId === item.id}
                      onAcknowledge={() => acknowledge(item)}
                    />
                  </NeedsALookRowBoundary>
                </li>
              ))}
            </ul>
          )}
        </CardPanel>
      </Card>
    </div>
  );
};
