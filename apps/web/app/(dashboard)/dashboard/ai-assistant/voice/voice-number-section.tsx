"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPanel,
  AlertDialogTitle,
  AlertDialogTrigger,
  Badge,
  Button,
  toastManager,
} from "@louez/ui";
import { CopyIcon, WalletIcon } from "@louez/ui/icons";

import { releaseVoiceNumber } from "../voice-provisioning-actions";
import { VoiceStopDialogNotes } from "./voice-stop-dialog-notes";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";

interface VoiceNumberSectionProps {
  /** E.164, what gets copied (pastes as-is in a carrier's forwarding settings). */
  number: string;
  /** The same number formatted for reading. */
  displayNumber: string;
  /** True when the number was provisioned by us (vs. linked by the store). */
  isProvisioned: boolean;
  /** "20 crédits IA / mois… · 3 crédits / minute d'appel", null when free. */
  tariffs: string | null;
  disabled: boolean;
}

/**
 * The agent's line once it has one: the number to give out (copyable), what it
 * costs, how to forward the store's usual number to it, and the guarded
 * release.
 */
export const VoiceNumberSection = ({
  number,
  displayNumber,
  isProvisioned,
  tariffs,
  disabled,
}: VoiceNumberSectionProps) => {
  const t = useTranslations("dashboard.settings.aiVoiceAgent");
  const tNumber = useTranslations("dashboard.settings.aiVoiceAgent.number");
  const tIntro = useTranslations("dashboard.aiAssistant.intro.voice");
  const tPhone = useTranslations("dashboard.phoneContact");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  /** Translate an 'errors.*' key, falling back to the raw key. */
  const showError = (key: string): string => {
    const short = key.replace(/^errors\./, "");
    return tErrors.has(short) ? tErrors(short) : key;
  };

  const releaseMutation = useMutation({
    mutationFn: releaseVoiceNumber,
    onError: () => setError(showError("errors.unexpected")),
    onSuccess: (result) => {
      if ("error" in result) {
        setError(showError(result.error));
        return;
      }
      toastManager.add({ title: tNumber("released"), type: "success" });
      router.refresh();
    },
  });

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(number);
      toastManager.add({ title: tPhone("copySuccess"), type: "success" });
    } catch {
      toastManager.add({ title: tPhone("copyError"), type: "error" });
    }
  };

  const releaseLabel = isProvisioned ? tNumber("release") : tNumber("unlink");

  return (
    <SettingsSection
      title={tNumber("title")}
      action={
        <AlertDialog>
          <AlertDialogTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                className="text-destructive max-sm:h-11"
                disabled={disabled || releaseMutation.isPending}
              />
            }
          >
            {releaseLabel}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {isProvisioned ? tNumber("releaseConfirmTitle") : tNumber("unlinkConfirmTitle")}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {isProvisioned
                  ? tNumber("releaseConfirmBody", { number: displayNumber })
                  : tNumber("unlinkConfirmBody", { number: displayNumber })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogPanel>
              <VoiceStopDialogNotes isProvisioned={isProvisioned} />
            </AlertDialogPanel>
            <AlertDialogFooter>
              <AlertDialogClose render={<Button variant="outline" />}>
                {tNumber("cancel")}
              </AlertDialogClose>
              <AlertDialogClose
                render={<Button variant="destructive" />}
                onClick={() => {
                  setError(null);
                  releaseMutation.mutate();
                }}
              >
                {releaseLabel}
              </AlertDialogClose>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      }
    >
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}

      <SettingsRow
        layout="inline"
        label={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-lg font-semibold tabular-nums">{displayNumber}</span>
            <Badge variant="success">{tNumber("active")}</Badge>
          </span>
        }
        description={tNumber("activeHint")}
        control={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="max-sm:h-11"
            onClick={copyNumber}
          >
            <CopyIcon data-slot="icon" />
            {tNumber("copy")}
          </Button>
        }
      >
        {tariffs && (
          <p className="text-muted-foreground flex items-start gap-1.5 text-sm tabular-nums">
            <WalletIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {tariffs}
          </p>
        )}
      </SettingsRow>

      <SettingsRow
        layout="stack"
        label={tIntro("steps.forward.title")}
        description={t("forwardBody", { number: displayNumber })}
      />
    </SettingsSection>
  );
};
