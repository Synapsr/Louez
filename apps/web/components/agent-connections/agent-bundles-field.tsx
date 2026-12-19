"use client";

import { useTranslations } from "next-intl";

import { Badge, Checkbox, Label } from "@louez/ui";
import { FieldDescription, FieldError } from "@louez/ui/components/field";
import { List, ListItem } from "@louez/ui/components/list";

import { AGENT_BUNDLES, withBundle, type AgentBundle } from "./util.agent-terms";

interface AgentBundlesFieldProps {
  /** The bundles to offer: those that hold a tool for this agent (from the API). */
  offered: readonly AgentBundle[];
  value: readonly AgentBundle[];
  onChange: (bundles: AgentBundle[]) => void;
  disabled?: boolean;
}

export const AgentBundlesField = ({
  offered,
  value,
  onChange,
  disabled,
}: AgentBundlesFieldProps) => {
  const t = useTranslations("agentConnections");
  return (
    <fieldset className="space-y-l">
      <div className="space-y-xs">
        <legend className="text-body-m font-medium">{t("bundlesTitle")}</legend>
        <FieldDescription>{t("bundlesHint")}</FieldDescription>
      </div>
      <List variant="divided" className="corner-m edge-s">
        {AGENT_BUNDLES.filter((bundle) => offered.includes(bundle)).map((bundle) => (
          <ListItem key={bundle} density="none">
            {/* The whole row is the label, so its padding toggles the box too. */}
            <Label className="flex min-w-0 flex-1 cursor-pointer items-start gap-l px-l py-l font-regular">
              <Checkbox
                className="mt-xxs"
                checked={value.includes(bundle)}
                disabled={disabled}
                onCheckedChange={(checked) => onChange(withBundle(value, bundle, checked))}
              />
              <span className="min-w-0 flex-1 space-y-xxs">
                <span className="flex flex-wrap items-center gap-m text-body-m font-medium">
                  {t(`bundles.${bundle}.label`)}
                  {bundle === "daily" && <Badge variant="secondary">{t("recommended")}</Badge>}
                </span>
                <span className="text-muted-foreground block text-body-m">
                  {t(`bundles.${bundle}.description`)}
                </span>
              </span>
            </Label>
          </ListItem>
        ))}
      </List>
      <FieldError role="alert">{value.length === 0 ? t("bundlesNone") : null}</FieldError>
    </fieldset>
  );
};
