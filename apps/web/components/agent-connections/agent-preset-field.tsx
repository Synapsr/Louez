"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";

import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";

import { AGENT_PRESETS, type AgentPreset } from "./util.agent-terms";

interface AgentPresetFieldProps {
  value: AgentPreset;
  onChange: (preset: AgentPreset) => void;
  disabled?: boolean;
}

export const AgentPresetField = ({ value, onChange, disabled }: AgentPresetFieldProps) => {
  const t = useTranslations("agentConnections");
  const legendId = useId();
  return (
    <fieldset className="space-y-l">
      <legend id={legendId} className="text-body-m font-medium">
        {t("presetsTitle")}
      </legend>
      <FormRadioCardGroup
        value={value}
        onChange={(next) => {
          const preset = AGENT_PRESETS.find((one) => one === next);
          if (preset) onChange(preset);
        }}
        options={AGENT_PRESETS.map((preset) => ({
          value: preset,
          label: t(`presets.${preset}.label`),
          description: t(`presets.${preset}.description`),
        }))}
        labelledBy={legendId}
        disabled={disabled}
        columns={1}
      />
    </fieldset>
  );
};
