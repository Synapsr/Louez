"use client";

import type { ReactNode } from "react";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CustomerFieldScope, CustomerFieldType } from "@louez/types";
import { Label, Tabs, TabsList, TabsPanel, TabsTab } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import { CustomerFieldGeneralGroup } from "./customer-field-general-group";
import { CustomerFieldOnlineGroup } from "./customer-field-online-group";
import { CustomerFieldRecordGroup } from "./customer-field-record-group";
import { CustomerFieldSwitchSetting } from "./customer-field-switch-setting";
import { pickOnlineSettings, showsTargetChoice } from "./util.customer-field-online";
import type {
  CustomerFieldSettingKey,
  CustomerFieldSettingsChanges,
  CustomerFieldSettingsValues,
} from "./util.customer-fields-builder";

interface CustomerFieldSettingsBodyProps {
  /** Prefix of the control ids, unique per Sheet. */
  idPrefix: string;
  scope: CustomerFieldScope;
  type: CustomerFieldType;
  values: CustomerFieldSettingsValues;
  /** "Afficher sur la fiche" of a saved field; null for a field being created (it is shown). */
  shown: boolean | null;
  /** `live` for a field being created, `commit` (blur or Enter) for a saved one. */
  textMode: "live" | "commit";
  autoFocusLabel?: boolean;
  /** "Mise en page", at the end of « Général ». */
  layout: ReactNode;
  /** Returns false when a text is refused, so the saved one comes back. */
  onChange: (key: CustomerFieldSettingKey, changes: CustomerFieldSettingsChanges) => boolean | void;
  errorFor: (key: CustomerFieldSettingKey) => string | undefined;
}

/**
 * Every setting of a saved store field, in three tabs: « Général » (what it
 * is, whether the team meets it and must fill it, its width), « Réservation en
 * ligne » (what the checkout asks and for which bookings) and the rare
 * switches. The same body for
 * a field being created and a saved one; only how changes travel differs.
 */
export const CustomerFieldSettingsBody = ({
  idPrefix,
  scope,
  type,
  values,
  shown,
  textMode,
  autoFocusLabel = false,
  layout,
  onChange,
  errorFor,
}: CustomerFieldSettingsBodyProps) => {
  const t = useTranslations("dashboard.settings.customerFields");
  const isCustomer = scope === "customer";
  const noTarget =
    showsTargetChoice({ carriesItems: !isCustomer, collectMode: values.collectMode }) &&
    values.targetMode === "products" &&
    values.targets.length === 0;
  // A few help lines read differently once the value lives on a rented item.
  const flagHint = (flag: "sensitive" | "contract") =>
    t(`dialog.flags.${flag}${isCustomer ? "" : "Item"}Help`);

  return (
    // Three tabs instead of one long column: what the field is, what the
    // checkout asks, and the rare switches.
    <Tabs defaultValue="general" className="gap-xl">
      <TabsList className="w-full">
        <TabsTab value="general">{t("builder.inspector.general")}</TabsTab>
        <TabsTab value="online">
          {t("dialog.online.title")}
          {/* "Selon les produits" with none picked: the field reaches no
              booking, said on the tab so it is seen from the other tabs. */}
          {noTarget && (
            <TriangleAlert
              aria-label={t("online.targetsNone")}
              className="text-warning-ink size-3.5 shrink-0"
            />
          )}
        </TabsTab>
        <TabsTab value="advanced">{t("builder.inspector.advanced")}</TabsTab>
      </TabsList>

      <TabsPanel value="general" keepMounted className="flex flex-col divide-y">
        <CustomerFieldGeneralGroup
          idPrefix={idPrefix}
          scope={scope}
          type={type}
          values={values}
          textMode={textMode}
          autoFocusLabel={autoFocusLabel}
          onChange={onChange}
          errorFor={errorFor}
        />
        <CustomerFieldRecordGroup
          idPrefix={idPrefix}
          scope={scope}
          shown={shown}
          required={isCustomer ? values.isRequired : null}
          shownError={errorFor("isActive")}
          requiredError={errorFor("isRequired")}
          onShownChange={(isActive) => onChange("isActive", { isActive })}
          onRequiredChange={(isRequired) => onChange("isRequired", { isRequired })}
        />
        {layout}
      </TabsPanel>

      <TabsPanel value="online" keepMounted>
        <CustomerFieldOnlineGroup
          idPrefix={idPrefix}
          value={pickOnlineSettings(values)}
          carriesItems={!isCustomer}
          hidden={shown === false}
          error={errorFor("online")}
          onChange={(next) => onChange("online", next)}
        />
      </TabsPanel>

      <TabsPanel value="advanced" keepMounted className="flex flex-col gap-xl">
        <CustomerFieldSwitchSetting
          id={`${idPrefix}-sensitive`}
          label={t("dialog.flags.sensitive")}
          hint={flagHint("sensitive")}
          checked={values.isSensitive}
          error={errorFor("isSensitive")}
          onCheckedChange={(isSensitive) => onChange("isSensitive", { isSensitive })}
        />
        <CustomerFieldSwitchSetting
          id={`${idPrefix}-contract`}
          label={t("dialog.flags.contract")}
          hint={flagHint("contract")}
          checked={values.showOnContract}
          error={errorFor("showOnContract")}
          onCheckedChange={(showOnContract) => onChange("showOnContract", { showOnContract })}
        />
        {isCustomer && (
          <>
            <CustomerFieldSwitchSetting
              id={`${idPrefix}-search`}
              label={t("dialog.flags.search")}
              hint={t("dialog.flags.searchHelp")}
              checked={values.isSearchable}
              error={errorFor("isSearchable")}
              onCheckedChange={(isSearchable) => onChange("isSearchable", { isSearchable })}
            />
            <CustomerFieldSwitchSetting
              id={`${idPrefix}-list`}
              label={t("dialog.flags.list")}
              hint={t("dialog.flags.listHelp")}
              checked={values.showInList}
              error={errorFor("showInList")}
              onCheckedChange={(showInList) => onChange("showInList", { showInList })}
            />
            <div className="flex flex-col gap-m edge-t-s pt-xl">
              <Label>{t("dialog.appliesTo")}</Label>
              <SegmentedControl
                fullWidth
                aria-label={t("dialog.appliesTo")}
                value={values.appliesTo}
                onValueChange={(appliesTo) => onChange("appliesTo", { appliesTo })}
              >
                <SegmentedControlItem value="all">{t("dialog.appliesToAll")}</SegmentedControlItem>
                <SegmentedControlItem value="individual">
                  {t("dialog.appliesToIndividual")}
                </SegmentedControlItem>
                <SegmentedControlItem value="business">
                  {t("dialog.appliesToBusiness")}
                </SegmentedControlItem>
              </SegmentedControl>
              <FieldError>{errorFor("appliesTo")}</FieldError>
            </div>
          </>
        )}
      </TabsPanel>
    </Tabs>
  );
};
