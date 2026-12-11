"use client";

import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { CheckIcon, FingerprintIcon, ShieldCheckIcon, TriangleAlertIcon } from "@louez/ui/icons";
import { passkeyMutations } from "@/lib/queries/passkey.queries";
import { PasskeyReauthenticate } from "./passkey-reauthenticate";
import { passkeyErrorKey } from "./util.passkey-errors";

interface PasskeySetupDialogProps {
  open: boolean;
  email: string;
  onClose: (registered: boolean) => void;
}

export const PasskeySetupDialog = ({ open, email, onClose }: PasskeySetupDialogProps) => {
  const t = useTranslations("auth.passkey");
  const actionRef = useRef<HTMLButtonElement>(null);
  const mutation = useMutation(passkeyMutations.register());
  const errorKey = mutation.isError ? passkeyErrorKey(mutation.error) : null;
  const close = () => {
    if (mutation.isPending) return;
    onClose(mutation.isSuccess);
    mutation.reset();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) close();
      }}
    >
      <DialogPopup
        className="sm:max-w-md"
        initialFocus={actionRef}
        showCloseButton={!mutation.isPending}
      >
        <DialogHeader
          sky="lagon"
          layout="hero"
          heroKey={mutation.isSuccess ? <CheckIcon /> : <FingerprintIcon />}
        >
          <DialogTitle>
            {t(mutation.isSuccess ? "setup.successTitle" : "setup.title")}
          </DialogTitle>
          <DialogDescription>
            {t(mutation.isSuccess ? "setup.successDescription" : "setup.description")}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-xl">
          <div className="bg-muted corner-l px-xl py-l text-center">
            <p className="text-muted-foreground mb-xs text-body-s">{t("setup.account")}</p>
            <p className="text-body-m font-medium break-all">{email}</p>
          </div>
          {!mutation.isSuccess && (
            <p className="text-muted-foreground flex gap-l text-pretty text-body-m">
              <ShieldCheckIcon className="mt-xxs size-4 shrink-0" aria-hidden="true" />
              {t("setup.privacy")}
            </p>
          )}
          {errorKey && (
            <Alert variant="error">
              <TriangleAlertIcon />
              <AlertDescription>{t(errorKey)}</AlertDescription>
            </Alert>
          )}
          {errorKey === "errors.reauthenticate" && <PasskeyReauthenticate />}
        </DialogPanel>
        <DialogFooter variant="stacked">
          {!mutation.isSuccess && (
            <Button size="lg" variant="ghost" onClick={close} disabled={mutation.isPending}>
              {t("setup.later")}
            </Button>
          )}
          <Button
            ref={actionRef}
            size="xl"
            className="w-full"
            onClick={mutation.isSuccess ? close : () => mutation.mutate()}
            disabled={mutation.isPending || errorKey === "errors.reauthenticate"}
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
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
