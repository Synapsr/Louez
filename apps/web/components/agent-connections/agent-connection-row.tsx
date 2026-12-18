"use client";

import { useFormatter, useTranslations } from "next-intl";

import type { AgentConnection } from "@louez/api/contracts/agent-connections";
import { Button } from "@louez/ui";

import { AgentClientIdentity } from "./agent-client-identity";

interface AgentConnectionRowProps {
  connection: AgentConnection;
  onManage: () => void;
  pending: boolean;
}

/**
 * A connected assistant in one line of the list: who it is, then what it may
 * do in a sentence (its stores · its rights · whether it asks first) and its
 * last action. Everything else (stores, rights, tools, confirmation, the way
 * to disconnect it) is one click away, behind « Gérer ».
 */
export const AgentConnectionRow = ({ connection, onManage, pending }: AgentConnectionRowProps) => {
  const t = useTranslations("agentConnections");
  const format = useFormatter();
  // Two stores read by name; past that, their count (the names are in « Gérer »).
  const stores = connection.stores.all
    ? t("list.allStores")
    : connection.stores.items.length <= 2
      ? connection.stores.items.map((store) => store.name).join(", ")
      : t("list.storeCount", { count: connection.stores.items.length });
  const summary = [
    stores,
    t(`presets.${connection.preset}.label`),
    t(connection.confirmSensitive ? "list.confirmOn" : "list.confirmOff"),
  ].join(" · ");

  return (
    <li className="flex min-w-0 flex-col gap-l p-xl sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-s">
        <AgentClientIdentity client={connection.client} />
        <p className="text-muted-foreground text-body-s ps-[calc(2.25rem+var(--space-l))]">
          <span className="text-foreground">{summary}</span>
          <br />
          {connection.lastActionAt
            ? t("list.lastAction", {
                date: format.dateTime(new Date(connection.lastActionAt), { dateStyle: "medium" }),
              })
            : t("list.noAction")}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="shrink-0 self-start sm:self-center"
        onClick={onManage}
        disabled={pending}
      >
        {t("list.manage")}
      </Button>
    </li>
  );
};
