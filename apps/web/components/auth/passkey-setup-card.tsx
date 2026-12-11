"use client";

import { useId } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, Button } from "@louez/ui";
import { CheckIcon, FingerprintIcon, TriangleAlertIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";
import { passkeyMutations } from "@/lib/queries/passkey.queries";
import { PasskeyReauthenticate } from "./passkey-reauthenticate";
import { passkeyErrorKey } from "./util.passkey-errors";

interface PasskeySetupCardProps {
  open: boolean;
  aboveChecklist: boolean;
  email: string;
  onClose: (registered: boolean) => void;
}

export const PasskeySetupCard = ({
  open,
  aboveChecklist,
  email,
  onClose,
}: PasskeySetupCardProps) => {
  const t = useTranslations("auth.passkey");
  const titleId = useId();
  const mutation = useMutation(passkeyMutations.register());
  const errorKey = mutation.isError ? passkeyErrorKey(mutation.error) : null;

  if (!open) return null;

  return (
    <aside
      data-passkey-prompt=""
      aria-labelledby={titleId}
      className={cn(
        "fixed right-4 left-4 z-40 max-h-[calc(100svh-6rem)] overflow-y-auto overscroll-contain",
        "corner-xl p-xxl",
        "bg-card text-foreground shadow-overlay",
        "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-200",
        "sm:right-6 sm:left-auto sm:w-96",
        aboveChecklist ? "bottom-20" : "bottom-[calc(var(--dashboard-tabbar-h,0px)+--spacing(4))] sm:bottom-6",
      )}
    >
      <div className="flex items-center gap-l">
        <div
          className={cn(
            "flex size-11 shrink-0 items-center justify-center",
            "corner-l",
            "bg-primary/10 text-primary",
          )}
          aria-hidden="true"
        >
          {mutation.isSuccess ? (
            <CheckIcon className="size-6" />
          ) : (
            <FingerprintIcon className="size-6" />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-muted-foreground text-body-s">{t("settings.title")}</p>
          <p className="mt-xxs truncate text-body-m font-medium" title={email}>
            {email}
          </p>
        </div>
      </div>

      <div className="mt-xl space-y-m" role="status" aria-live="polite">
        <h2 id={titleId} className="text-body-l font-heavy text-balance">
          {t(mutation.isSuccess ? "setup.successTitle" : "prompt.title")}
        </h2>
        <p className="text-muted-foreground text-body-m text-pretty">
          {t(mutation.isSuccess ? "setup.successDescription" : "setup.description")}
        </p>
      </div>

      {errorKey && (
        <Alert variant="error" className="mt-l">
          <TriangleAlertIcon />
          <AlertDescription>{t(errorKey)}</AlertDescription>
        </Alert>
      )}
      <div className="mt-xl flex flex-col gap-m">
        {errorKey === "errors.reauthenticate" ? (
          <PasskeyReauthenticate />
        ) : (
          <Button
            size="lg"
            className="h-auto min-h-10 w-full py-l whitespace-normal"
            onClick={mutation.isSuccess ? () => onClose(true) : () => mutation.mutate()}
            disabled={mutation.isPending}
            isPending={mutation.isPending}
          >
            {t(
              mutation.isSuccess
                ? "setup.done"
                : mutation.isPending
                  ? "setup.waiting"
                  : "setup.enable",
            )}
          </Button>
        )}
        {!mutation.isSuccess && (
          <Button
            size="lg"
            variant="ghost"
            className="w-full"
            onClick={() => onClose(false)}
            disabled={mutation.isPending}
          >
            {t("setup.later")}
          </Button>
        )}
      </div>
    </aside>
  );
};
