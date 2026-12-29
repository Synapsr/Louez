"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button, toastManager } from "@louez/ui";

import { signOutToLogin } from "@/lib/sign-out/sign-out";

/**
 * Under a web address another store holds: its owner may be signed in to the
 * wrong account. Signs out, then the login page. Says nothing of the holder.
 */
export const SwitchAccountAction = () => {
  const t = useTranslations("onboarding.store");
  const tErrors = useTranslations("errors");
  const signOut = useMutation({
    // Offline, it fails at once and says so, rather than waiting to be back online.
    networkMode: "always",
    mutationFn: async () => {
      const { error } = await signOutToLogin();
      if (error) throw new Error(error.message);
    },
    onError: () => toastManager.add({ title: tErrors("logoutError"), type: "error" }),
  });

  return (
    <p className="text-muted-foreground text-body-s">
      {t("slugTakenYours")}{" "}
      <Button
        type="button"
        variant="link"
        size="inline"
        isPending={signOut.isPending}
        onClick={() => signOut.mutate()}
      >
        {t("switchAccount")}
      </Button>
    </p>
  );
};
