"use client";

import { useTranslations } from "next-intl";

import { Checkbox, Label } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { List, ListItem } from "@louez/ui/components/list";

import { withStore, type AgentStores } from "./util.agent-terms";

interface AgentStoresFieldProps {
  stores: ReadonlyArray<{ id: string; name: string; role: "owner" | "member" }>;
  value: AgentStores;
  onChange: (stores: AgentStores) => void;
  disabled?: boolean;
}

export const AgentStoresField = ({ stores, value, onChange, disabled }: AgentStoresFieldProps) => {
  const t = useTranslations("agentConnections");
  const listed = value.all ? stores.map((store) => store.id) : value.ids;
  return (
    <fieldset className="space-y-l">
      <legend className="text-body-m font-medium">{t("storesTitle")}</legend>
      <List variant="divided" className="corner-m edge-s">
        {stores.map((store) => (
          <ListItem key={store.id} density="none">
            {/* The whole row is the label, so its padding toggles the box too. */}
            <Label className="flex min-w-0 flex-1 cursor-pointer items-center gap-l px-l py-l font-regular">
              <Checkbox
                checked={listed.includes(store.id)}
                disabled={disabled || value.all}
                onCheckedChange={(checked) => onChange(withStore(value, store.id, checked))}
              />
              <span className="min-w-0 flex-1 truncate text-body-m">{store.name}</span>
              <span className="text-muted-foreground shrink-0 text-body-s">
                {t(`roles.${store.role}`)}
              </span>
            </Label>
          </ListItem>
        ))}
        <ListItem density="none">
          <Label className="flex min-w-0 flex-1 cursor-pointer items-start gap-l px-l py-l font-regular">
            <Checkbox
              className="mt-xxs"
              checked={value.all}
              // With no store yet, the only choice is every store to come.
              disabled={disabled || stores.length === 0}
              onCheckedChange={(checked) =>
                onChange(
                  checked ? { all: true } : { all: false, ids: stores.map((store) => store.id) },
                )
              }
            />
            <span className="space-y-xxs">
              <span className="block text-body-m font-medium">{t("storesAll")}</span>
              <span className="text-muted-foreground block text-body-m">{t("storesAllHint")}</span>
            </span>
          </Label>
        </ListItem>
      </List>
      <FieldError role="alert">
        {!value.all && value.ids.length === 0 ? t("storesNone") : null}
      </FieldError>
    </fieldset>
  );
};
