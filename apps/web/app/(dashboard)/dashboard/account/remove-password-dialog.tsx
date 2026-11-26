"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { useTranslations } from "next-intl";

import { KeyRoundIcon } from "lucide-react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  toastManager,
} from "@louez/ui";

import { useRemovePassword } from "./use-remove-password";

export const RemovePasswordDialog = () => {
  const t = useTranslations("dashboard.settings.accountSettings.signIn");
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const removal = useRemovePassword({
    onSuccess: () => {
      setOpen(false);
      toastManager.add({ title: t("passwordRemovedToast"), type: "success" });
      router.refresh();
    },
  });

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={<Button variant="ghost" size="sm" className="text-destructive" />}
      >
        {t("removePassword")}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogIcon tone="destructive">
            <KeyRoundIcon />
          </AlertDialogIcon>
          <AlertDialogTitle>{t("removePasswordTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{t("removePasswordDescription")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter variant="stacked">
          <AlertDialogClose
            render={<Button variant="ghost" size="lg" disabled={removal.isPending} />}
          >
            {t("cancel")}
          </AlertDialogClose>
          <Button
            variant="destructive"
            size="xl"
            isPending={removal.isPending}
            onClick={() => removal.mutate()}
          >
            {t("removePasswordConfirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
