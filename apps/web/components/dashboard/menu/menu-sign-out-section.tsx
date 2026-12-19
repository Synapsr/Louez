"use client";

import { useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  Button,
  toastManager,
} from "@louez/ui";
import { LogoutIcon } from "@louez/ui/icons";

import { GroupedListRow } from "@/components/dashboard/shared/grouped-list-row";
import { GroupedListSection } from "@/components/dashboard/shared/grouped-list-section";
import { signOutToLogin } from "@/components/dashboard/util.sign-out";

/**
 * The last row of the Menu: signing out, asked first. A row at the foot of a
 * long list is easy to hit while scrolling, unlike the sidebar's, tucked in
 * its account menu.
 */
export const MenuSignOutSection = () => {
  const t = useTranslations("dashboard.menu.signOut");
  const tAuth = useTranslations("auth");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const [open, setOpen] = useState(false);
  const signOut = useMutation({
    mutationFn: async () => {
      const { error } = await signOutToLogin();
      if (error) throw new Error(error.message);
    },
    onError: () => toastManager.add({ title: tErrors("logoutError"), type: "error" }),
  });

  return (
    <>
      <GroupedListSection label={tAuth("logout")}>
        <GroupedListRow
          render={<button type="button" onClick={() => setOpen(true)} />}
          leading={<LogoutIcon className="text-destructive size-5 shrink-0" />}
          className="text-destructive w-full text-left"
        >
          {tAuth("logout")}
        </GroupedListRow>
      </GroupedListSection>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>
              {tCommon("cancel")}
            </AlertDialogClose>
            <Button
              variant="destructive"
              isPending={signOut.isPending}
              onClick={() => signOut.mutate()}
            >
              {tAuth("logout")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
};
