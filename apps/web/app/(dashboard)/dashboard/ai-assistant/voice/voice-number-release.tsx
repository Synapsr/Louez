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

import { apiErrorText } from "@/lib/orpc/errors";
import { aiMutations } from "@/lib/queries/ai.queries";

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

  const releaseMutation = useMutation({
    ...aiMutations.releaseVoiceNumber(),
    onError: (cause) => setError(apiErrorText(cause, tErrors, "unexpected")),
    onSuccess: () => {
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
                releaseMutation.mutate({});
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
