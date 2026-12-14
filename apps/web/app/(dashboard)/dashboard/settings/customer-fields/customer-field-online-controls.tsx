"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { CUSTOMER_FIELD_COLLECT_MODES, CUSTOMER_FIELD_TARGET_MODES } from "@louez/types";
import { Alert, AlertDescription, Label } from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import { PanelSwitchRow } from "@/components/online-store/panel/panel-switch-row";

import { CustomerFieldTargetPicker } from "./customer-field-target-picker";
import {
  type CustomerFieldOnlineSettings,
  patchOnlineSettings,
  showsTargetChoice,
} from "./util.customer-field-online";

interface CustomerFieldOnlineControlsProps {
  /** Prefix of the control ids, unique per dialog. */
  idPrefix: string;
  value: CustomerFieldOnlineSettings;
  /** The field, or the fields a template just added, are recorded per rented item. */
  carriesItems: boolean;
  /** "Pour" before "Demander au client", when the dialog asks which products first. */
  targetsFirst?: boolean;
  /** Social links can be asked, never required. */
  allowsRequired?: boolean;
  onChange: (next: CustomerFieldOnlineSettings) => void;
}

/**
 * "Demander au client", "Pour" and "Modifiable par le client": the same three
 * controls for a store field, a Louez field and a template's new fields.
 */
export const CustomerFieldOnlineControls = ({
  idPrefix,
  value,
  carriesItems,
  targetsFirst = false,
  allowsRequired = true,
  onChange,
}: CustomerFieldOnlineControlsProps) => {
  const t = useTranslations("dashboard.settings.customerFields.online");
  const scopeKey = carriesItems ? "item" : "customer";
  const asked = value.collectMode !== "never";
  const targetsHelpId = `${idPrefix}-targets-help`;

  const collectControl = (
    <div className="space-y-m">
      <Label>{t("collect")}</Label>
      <SegmentedControl
        fullWidth
        aria-label={t("collect")}
        value={value.collectMode}
        onValueChange={(collectMode) => onChange(patchOnlineSettings(value, { collectMode }))}
      >
        {CUSTOMER_FIELD_COLLECT_MODES.filter((mode) => allowsRequired || mode !== "required").map(
          (mode) => (
            <SegmentedControlItem key={mode} value={mode}>
              {t(`collectModes.${mode}`)}
            </SegmentedControlItem>
          ),
        )}
      </SegmentedControl>
      <p className="text-muted-foreground text-body-s">
        {asked ? t(`collectHelp.${scopeKey}.${value.collectMode}`) : t("collectHelp.never")}
      </p>
    </div>
  );

  const targetControl = showsTargetChoice({ carriesItems, collectMode: value.collectMode }) && (
    <div className="space-y-m">
      <Label htmlFor={`${idPrefix}-targets`}>{t("target")}</Label>
      <SegmentedControl
        fullWidth
        aria-label={t("target")}
        value={value.targetMode}
        onValueChange={(targetMode) => onChange(patchOnlineSettings(value, { targetMode }))}
      >
        {CUSTOMER_FIELD_TARGET_MODES.map((mode) => (
          <SegmentedControlItem key={mode} value={mode}>
            {t(`targetModes.${mode}`)}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      {value.targetMode === "products" && (
        <CustomerFieldTargetPicker
          id={`${idPrefix}-targets`}
          value={value.targets}
          aria-describedby={targetsHelpId}
          onChange={(targets) => onChange(patchOnlineSettings(value, { targets }))}
        />
      )}
      {value.targetMode === "products" && value.targets.length === 0 ? (
        // An alert, not a hint: as it stands the field reaches no booking.
        <Alert id={targetsHelpId} variant="warning" role="status">
          <TriangleAlert aria-hidden />
          <AlertDescription>{t("targetsNone")}</AlertDescription>
        </Alert>
      ) : (
        <p id={targetsHelpId} className="text-muted-foreground text-body-s">
          {t(`targetHelp.${scopeKey}.${value.targetMode}`)}
        </p>
      )}
    </div>
  );

  return (
    <div className="space-y-xxl">
      {targetsFirst ? targetControl : collectControl}
      {targetsFirst ? collectControl : targetControl}

      <div className="edge-t-s pt-xl">
        <PanelSwitchRow
          id={`${idPrefix}-customer-editable`}
          label={t("customerEditable")}
          hint={asked ? t("customerEditableHint") : t("customerEditableNeverHint")}
          checked={value.customerEditable}
          disabled={!asked}
          onCheckedChange={(customerEditable) =>
            onChange(patchOnlineSettings(value, { customerEditable }))
          }
        />
      </div>
    </div>
  );
};
