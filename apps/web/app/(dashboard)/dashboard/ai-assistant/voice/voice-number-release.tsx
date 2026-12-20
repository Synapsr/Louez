"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { PhoneOffIcon, UnlinkIcon } from "lucide-react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogPanel,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  toastManager,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { cn } from "@louez/utils";

import { releaseVoiceNumber } from "../voice-provisioning-actions";
import { VoiceStopDialogNotes } from "./voice-stop-dialog-notes";

interface VoiceNumberReleaseProps {
  /** The bound number, formatted for reading. */
  displayNumber: string;
  /** Provisioned numbers are released (rental ends), linked ones unlinked. */
  isProvisioned: boolean;
  disabled: boolean;
  /** Called once the number is gone, before the page refreshes. */
  onReleased?: () => void;
  className?: string;
}

/**
 * The guarded "release / unlink the number" action: a destructive button and
 * its confirmation, which takes effect at once (outside the save bar). Used at
 * the foot of the management page and in the setup's "Modifier" panel.
 */
export const VoiceNumberRelease = ({
  displayNumber,
  isProvisioned,
  disabled,
  onReleased,
  className,
}: VoiceNumberReleaseProps) => {
  const tNumber = useTranslations("dashboard.settings.aiVoiceAgent.number");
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
      onReleased?.();
      router.refresh();
    },
  });

  const releaseLabel = isProvisioned ? tNumber("release") : tNumber("unlink");

  return (
    <div className={cn("flex flex-col items-end gap-m", className)}>
      {error && <FieldError role="alert">{error}</FieldError>}
      <AlertDialog>
        <AlertDialogTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
              touch
              className="text-destructive"
              disabled={disabled || releaseMutation.isPending}
              isPending={releaseMutation.isPending}
            />
          }
        >
          {releaseLabel}
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogIcon tone="destructive">
              {isProvisioned ? <PhoneOffIcon /> : <UnlinkIcon />}
            </AlertDialogIcon>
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
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
              {tNumber("cancel")}
            </AlertDialogClose>
            <AlertDialogClose
              render={<Button variant="destructive" size="xl" />}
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
    </div>
  );
};
