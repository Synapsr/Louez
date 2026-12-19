"use client";

import { useTranslations } from "next-intl";

import type { CustomerFieldWidth } from "@louez/types";
import { DisabledControlsProvider, Label, useControlsDisabled } from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import { PanelGroup } from "@/components/online-store/panel/panel-group";

interface CustomerFieldLayoutGroupProps {
  width: CustomerFieldWidth;
  /** The address block and the list of links always take their whole row. */
  fixed: boolean;
  onChange: (width: CustomerFieldWidth) => void;
}

/** "Mise en page": whether the field takes its whole row or shares it with its neighbour. */
export const CustomerFieldLayoutGroup = ({
  width,
  fixed,
  onChange,
}: CustomerFieldLayoutGroupProps) => {
  const t = useTranslations("dashboard.settings.customerFields.builder");
  const readOnly = useControlsDisabled();

  return (
    <PanelGroup title={t("layout.title")}>
      <div className="flex flex-col gap-m">
        <Label render={<p />}>{t("width.label")}</Label>
        <DisabledControlsProvider disabled={readOnly || fixed}>
          {/* Narrow to wide, as on the row's own toggle. */}
          <SegmentedControl<CustomerFieldWidth>
            fullWidth
            aria-label={t("width.label")}
            value={width}
            onValueChange={(next) => onChange(next)}
          >
            <SegmentedControlItem value="half">{t("width.half")}</SegmentedControlItem>
            <SegmentedControlItem value="full">{t("width.full")}</SegmentedControlItem>
          </SegmentedControl>
        </DisabledControlsProvider>
        <p className="text-muted-foreground text-body-s">
          {fixed ? t("width.fixed") : t("width.hint")}
        </p>
      </div>
    </PanelGroup>
  );
};
