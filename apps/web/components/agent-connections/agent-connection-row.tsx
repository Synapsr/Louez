"use client";

import { useFormatter, useTranslations } from "next-intl";

import type { AgentConnection } from "@louez/api/contracts/agent-connections";
import { Badge, Button, Card, CardContent, Label, Switch } from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";

import { AgentClientIdentity } from "./agent-client-identity";

interface AgentConnectionRowProps {
  connection: AgentConnection;
  onToggleConfirm: (confirmSensitive: boolean) => void;
  onEdit: () => void;
  onRevoke: () => void;
  pending: boolean;
}

export const AgentConnectionRow = ({
  connection,
  onToggleConfirm,
  onEdit,
  onRevoke,
  pending,
}: AgentConnectionRowProps) => {
  const t = useTranslations("agentConnections");
  const format = useFormatter();
  const date = (value: Date) => format.dateTime(new Date(value), { dateStyle: "medium" });
  const stores = connection.stores.all
    ? t("list.allStores")
    : connection.stores.items.map((store) => store.name).join(", ");

  return (
    <Card>
      <CardContent className="space-y-xl py-xl">
        <div className="flex flex-col gap-l sm:flex-row sm:items-start sm:justify-between">
          <AgentClientIdentity client={connection.client} />
          <div className="flex shrink-0 gap-m">
            <Button variant="outline" size="sm" onClick={onEdit} disabled={pending}>
              {t("list.edit")}
            </Button>
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              size="sm"
              onClick={onRevoke}
              disabled={pending}
            >
              {t("list.revoke")}
            </Button>
          </div>
        </div>

        <DescriptionList layout="grid">
          <DescriptionItem className="min-w-0">
            <DescriptionTerm>{t("storesTitle")}</DescriptionTerm>
            <DescriptionDetails className="truncate">{stores}</DescriptionDetails>
          </DescriptionItem>
          <DescriptionItem>
            <DescriptionTerm>{t("presetsTitle")}</DescriptionTerm>
            <DescriptionDetails>{t(`presets.${connection.preset}.label`)}</DescriptionDetails>
          </DescriptionItem>
          <DescriptionItem className="sm:col-span-2">
            <DescriptionTerm>{t("bundlesTitle")}</DescriptionTerm>
            <DescriptionDetails className="flex flex-wrap gap-xs">
              {connection.bundles.map((bundle) => (
                <Badge key={bundle} variant="secondary">
                  {t(`bundles.${bundle}.label`)}
                </Badge>
              ))}
            </DescriptionDetails>
          </DescriptionItem>
        </DescriptionList>

        <div className="flex flex-col gap-l edge-t-s pt-l sm:flex-row sm:items-center sm:justify-between">
          <Label className="flex items-center gap-m text-body-m font-regular">
            <Switch
              checked={connection.confirmSensitive}
              disabled={pending}
              onCheckedChange={onToggleConfirm}
            />
            {t("confirm.label")}
          </Label>
          <p className="text-muted-foreground text-body-s">
            {connection.lastActionAt
              ? t("list.lastAction", { date: date(connection.lastActionAt) })
              : t("list.noAction")}
            {" · "}
            {t("list.connectedOn", { date: date(connection.createdAt) })}
          </p>
        </div>
      </CardContent>
    </Card>
  );
};
