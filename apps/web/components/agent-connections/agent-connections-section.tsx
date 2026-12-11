"use client";

import { useTranslations } from "next-intl";

import { Skeleton } from "@louez/ui";
import { BotIcon } from "@louez/ui/icons";

import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";

import { AgentConnectionEditDialog } from "./agent-connection-edit-dialog";
import { AgentConnectionRevokeDialog } from "./agent-connection-revoke-dialog";
import { AgentConnectionRow } from "./agent-connection-row";
import { useAgentConnections } from "./use-agent-connections";
import { shownClientName } from "./util.agent-client";

/**
 * "Agents connectés": the OAuth clients the user authorized, with their
 * terms; each can be changed or revoked here, never by the agent itself.
 */
export const AgentConnectionsSection = () => {
  const t = useTranslations("agentConnections");
  const {
    list,
    items,
    stores,
    editing,
    revoking,
    setEditingId,
    setRevokingId,
    update,
    revoke,
    pending,
  } = useAgentConnections();

  return (
    <section className="space-y-xl">
      <div className="space-y-xs">
        <h3 className="text-body-m font-medium">{t("list.title")}</h3>
        <p className="text-muted-foreground text-body-m">{t("list.description")}</p>
      </div>

      {list.isPending ? (
        <div className="space-y-m">
          <Skeleton className="h-36 w-full corner-m" />
        </div>
      ) : items.length === 0 ? (
        <DashboardEmptyState
          icon={BotIcon}
          title={t("list.empty")}
          description={t("list.emptyDescription")}
          className="corner-m edge-s py-[calc(var(--space-xxl)*5/3)]"
        />
      ) : (
        <div className="space-y-m">
          {items.map((connection) => (
            <AgentConnectionRow
              key={connection.id}
              connection={connection}
              pending={pending}
              onToggleConfirm={(confirmSensitive) =>
                update.mutate({ id: connection.id, confirmSensitive })
              }
              onEdit={() => setEditingId(connection.id)}
              onRevoke={() => setRevokingId(connection.id)}
            />
          ))}
        </div>
      )}

      {editing && (
        <AgentConnectionEditDialog
          connection={editing}
          stores={stores}
          pending={update.isPending}
          onSave={(terms) => update.mutate({ id: editing.id, ...terms })}
          onClose={() => setEditingId(null)}
        />
      )}
      {revoking && (
        <AgentConnectionRevokeDialog
          clientName={shownClientName(revoking.client)}
          pending={revoke.isPending}
          onConfirm={() => revoke.mutate({ id: revoking.id })}
          onClose={() => setRevokingId(null)}
        />
      )}
    </section>
  );
};
