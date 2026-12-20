"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import type { AgentConnection } from "@louez/api/contracts/agent-connections";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@louez/ui";
import { AgentFillIcon } from "@louez/ui/icons/fill";

import { AgentTermsFields } from "./agent-terms-fields";
import { shownClientName } from "./util.agent-client";
import { defaultAgentTerms, isAgentTermsComplete, type AgentTerms } from "./util.agent-terms";

interface AgentConnectionEditDialogProps {
  connection: AgentConnection;
  stores: ReadonlyArray<{ id: string; name: string; role: "owner" | "member" }>;
  pending: boolean;
  onSave: (terms: AgentTerms) => void;
  onClose: () => void;
  /** Disconnects the agent: the edit closes for the revoke confirmation. */
  onRevoke: () => void;
}

const termsOf = (connection: AgentConnection): AgentTerms => ({
  stores: connection.stores.all
    ? { all: true }
    : { all: false, ids: connection.stores.items.map((store) => store.id) },
  preset: connection.preset,
  confirmSensitive: connection.confirmSensitive,
  bundles: connection.bundles,
});

/**
 * « Gérer » a connected agent: what it may do (its stores, rights, confirmation
 * and tools), and at the foot the way to disconnect it.
 */
export const AgentConnectionEditDialog = ({
  connection,
  stores,
  pending,
  onSave,
  onClose,
  onRevoke,
}: AgentConnectionEditDialogProps) => {
  const t = useTranslations("agentConnections");
  // A store the user left drops out: only their stores can be saved.
  const [terms, setTerms] = useState<AgentTerms>(() =>
    defaultAgentTerms(
      stores.map((store) => store.id),
      termsOf(connection),
    ),
  );
  const clientName = shownClientName(connection.client) ?? t("unknownClient");

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader sky="nuit" layout="hero" heroKey={<AgentFillIcon />}>
          <DialogTitle>{t("list.editTitle", { client: clientName })}</DialogTitle>
          <DialogDescription>{t("list.editDescription")}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <AgentTermsFields
            stores={stores}
            offeredBundles={connection.offeredBundles}
            value={terms}
            onChange={setTerms}
            disabled={pending}
          />
        </DialogPanel>
        <DialogFooter variant="stacked">
          <Button variant="ghost" size="lg" onClick={onClose}>
            {t("list.cancel")}
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="text-destructive hover:text-destructive"
            onClick={onRevoke}
            disabled={pending}
          >
            {t("list.revoke")}
          </Button>
          <Button
            size="xl"
            onClick={() => onSave(terms)}
            disabled={pending || !isAgentTermsComplete(terms)}
            isPending={pending}
          >
            {t("list.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
