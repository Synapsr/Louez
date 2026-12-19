"use client";

import { useTranslations } from "next-intl";
import { ShieldOffIcon } from "lucide-react";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogTitle,
} from "@louez/ui";

interface AgentConnectionRevokeDialogProps {
  clientName: string | null;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export const AgentConnectionRevokeDialog = ({
  clientName,
  pending,
  onConfirm,
  onClose,
}: AgentConnectionRevokeDialogProps) => {
  const t = useTranslations("agentConnections");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogIcon tone="destructive">
            <ShieldOffIcon />
          </DialogIcon>
          <DialogTitle>
            {t("list.revokeTitle", { client: clientName ?? t("unknownClient") })}
          </DialogTitle>
          <DialogDescription>{t("list.revokeDescription")}</DialogDescription>
        </DialogHeader>
        <DialogFooter variant="stacked">
          <Button variant="ghost" size="lg" onClick={onClose}>
            {t("list.cancel")}
          </Button>
          <Button
            variant="destructive"
            size="xl"
            onClick={onConfirm}
            disabled={pending}
            isPending={pending}
          >
            {t("list.revokeConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
