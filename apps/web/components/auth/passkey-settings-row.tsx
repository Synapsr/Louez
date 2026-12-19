"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@louez/ui";
import { SettingsRow } from "@/components/dashboard/settings-section";
import { PasskeyRemoveDialog } from "./passkey-remove-dialog";
import { PasskeySetupDialog } from "./passkey-setup-dialog";
import { usePasskeyCapabilities } from "./use-passkey-capabilities";

interface PasskeySettingsRowProps {
  email: string;
  passkeys: { id: string; name: string | null; createdAt: Date }[];
}

/** The passkeys as one row of « Sign-in and security », the keys made listed under it. */
export const PasskeySettingsRow = ({ email, passkeys }: PasskeySettingsRowProps) => {
  const t = useTranslations("auth.passkey");
  const router = useRouter();
  const { supported } = usePasskeyCapabilities();
  const [open, setOpen] = useState(false);
  return (
    <SettingsRow
      layout="inline"
      label={t("settings.title")}
      description={supported ? t("settings.description") : t("settings.unsupported")}
      control={
        <Button variant="outline" onClick={() => setOpen(true)} disabled={!supported}>
          {t("settings.add")}
        </Button>
      }
    >
      {/* The keys already made, under the row, each with its removal. */}
      {passkeys.length > 0 && (
        <ul className="divide-border/70 mt-l divide-y">
          {passkeys.map((passkey) => (
            <li key={passkey.id} className="flex items-center justify-between gap-l py-m">
              <div className="min-w-0">
                <p className="truncate text-body-m font-medium">
                  {passkey.name || t("settings.defaultName")}
                </p>
                <p className="text-muted-foreground text-body-s">
                  {t("settings.created", { date: passkey.createdAt })}
                </p>
              </div>
              <PasskeyRemoveDialog id={passkey.id} />
            </li>
          ))}
        </ul>
      )}
      <PasskeySetupDialog
        open={open}
        email={email}
        onClose={(registered) => {
          setOpen(false);
          if (registered) router.refresh();
        }}
      />
    </SettingsRow>
  );
};
