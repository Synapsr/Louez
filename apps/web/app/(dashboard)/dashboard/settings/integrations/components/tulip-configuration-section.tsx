"use client";

import { type FormEvent, useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Button, Card } from "@louez/ui";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";

type PublicMode = "required" | "optional" | "no_public";

interface TulipConfigurationSectionProps {
  disabled: boolean;
  settings: {
    publicMode: PublicMode;
  };
  isPending: boolean;
  onSave: (input: { publicMode: PublicMode }) => Promise<void>;
}

export const TulipConfigurationSection = ({
  disabled,
  settings,
  isPending,
  onSave,
}: TulipConfigurationSectionProps) => {
  const t = useTranslations("dashboard.settings.integrationsPage.assurance.configuration");

  const [publicMode, setPublicMode] = useState(settings.publicMode);

  useEffect(() => {
    setPublicMode(settings.publicMode);
  }, [settings]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    await onSave({
      publicMode,
    });
  };

  return (
    <SettingsSection title={t("title")} description={t("description")}>
      <form onSubmit={handleSubmit}>
        {/* The three modes side by side with what each does, rather than a
            select that explained only the chosen one. */}
        <SettingsRow layout="stack" label={t("modeLabel")} labelId="assurance-mode-label">
          {disabled && (
            <Card
              variant="inset"
              render={<p />}
              className="text-muted-foreground corner-m px-l py-m text-body-m"
            >
              {t("disabledMessage")}
            </Card>
          )}
          <fieldset disabled={disabled || isPending} className="min-w-0">
            <FormRadioCardGroup
              value={publicMode}
              onChange={setPublicMode}
              labelledBy="assurance-mode-label"
              columns={1}
              options={[
                {
                  value: "required",
                  label: t("modeRequired"),
                  description: t("modeRequiredHelp"),
                },
                {
                  value: "optional",
                  label: t("modeOptional"),
                  description: t("modeOptionalHelp"),
                },
                {
                  value: "no_public",
                  label: t("modeNoPublic"),
                  description: t("modeNoPublicHelp"),
                },
              ]}
            />
          </fieldset>
          <div>
            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={disabled || isPending}
            >
              {isPending ? t("savingButton") : t("saveButton")}
            </Button>
          </div>
        </SettingsRow>
      </form>
    </SettingsSection>
  );
};
