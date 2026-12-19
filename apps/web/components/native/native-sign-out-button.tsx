"use client";

import { useState } from "react";

import { authClient } from "@louez/auth/client";
import { Button } from "@louez/ui";

import { forgetNativePushDevice } from "@/lib/native/sign-out";

/**
 * The account page's « Se déconnecter » inside the Louez app: the phone's
 * notifications stop first, then the session ends and the app shows the
 * sign-in page.
 */
export const NativeSignOutButton = ({ label }: { label: string }) => {
  const [pending, setPending] = useState(false);

  const signOut = async () => {
    setPending(true);
    await forgetNativePushDevice();
    const { error } = await authClient.signOut();
    if (error) {
      setPending(false);
      return;
    }
    window.location.href = "/login";
  };

  return (
    <Button variant="outline" disabled={pending} onClick={() => void signOut()}>
      {label}
    </Button>
  );
};
