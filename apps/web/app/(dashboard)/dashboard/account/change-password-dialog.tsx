"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { useTranslations } from "next-intl";

import { KeyRoundIcon } from "lucide-react";

import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
  toastManager,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

import { useChangePasswordForm } from "./use-change-password-form";

export const ChangePasswordDialog = () => {
  const t = useTranslations("dashboard.settings.accountSettings");
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const { form, rootError, reset } = useChangePasswordForm({
    onSuccess: () => {
      setOpen(false);
      toastManager.add({ title: t("signIn.passwordChangedToast"), type: "success" });
      router.refresh();
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) reset();
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        {t("signIn.changePassword")}
      </DialogTrigger>
      <DialogPopup>
        <DialogHeader sky="lagon" layout="hero" heroKey={<KeyRoundIcon />}>
          <DialogTitle>{t("changePassword")}</DialogTitle>
          <DialogDescription>{t("signIn.changePasswordDescription")}</DialogDescription>
        </DialogHeader>

        <form.AppForm>
          <form.Form className="contents" formName="account.change-password">
            <DialogPanel className="space-y-xl">
              <form.AppField name="currentPassword">
                {(field) => (
                  <field.Password
                    label={t("signIn.currentPasswordLabel")}
                    autoComplete="current-password"
                    autoFocus
                  />
                )}
              </form.AppField>

              <form.AppField name="newPassword">
                {(field) => (
                  <field.Password
                    label={t("signIn.newPasswordLabel")}
                    autoComplete="new-password"
                    showRules
                  />
                )}
              </form.AppField>

              <FieldError role="alert">{rootError}</FieldError>
            </DialogPanel>

            <DialogFooter variant="stacked">
              <DialogClose render={<Button type="button" variant="ghost" size="lg" />}>
                {t("signIn.cancel")}
              </DialogClose>
              <form.SubscribeButton size="xl">
                {t("signIn.changePasswordSubmit")}
              </form.SubscribeButton>
            </DialogFooter>
          </form.Form>
        </form.AppForm>
      </DialogPopup>
    </Dialog>
  );
};
