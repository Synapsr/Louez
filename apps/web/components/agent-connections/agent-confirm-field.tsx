"use client";

import { useTranslations } from "next-intl";

import { Label, Switch } from "@louez/ui";

interface AgentConfirmFieldProps {
  value: boolean;
  onChange: (confirmSensitive: boolean) => void;
  disabled?: boolean;
}

export const AgentConfirmField = ({ value, onChange, disabled }: AgentConfirmFieldProps) => {
  const t = useTranslations("agentConnections");
  return (
    <Label className="flex cursor-pointer items-start justify-between gap-xl corner-m edge-s p-l font-regular">
      <span className="space-y-xxs">
        <span className="block text-body-m font-medium">{t("confirm.label")}</span>
        <span className="text-muted-foreground block text-body-m">{t("confirm.description")}</span>
      </span>
      <Switch checked={value} disabled={disabled} onCheckedChange={onChange} className="mt-xxs" />
    </Label>
  );
};
