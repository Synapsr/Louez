"use client";

import { useState } from "react";

import { Button } from "@louez/ui";

import { signOutToLogin } from "@/lib/sign-out/sign-out";

/**
 * The account page's « Se déconnecter » inside the Louez app: the phone's
 * notifications stop first, then the session ends and the app shows the
 * sign-in page.
 */
export const NativeSignOutButton = ({ label }: { label: string }) => {
  const [pending, setPending] = useState(false);

  const signOut = async () => {
    setPending(true);
    const { error } = await signOutToLogin();
    if (error) setPending(false);
  };

  return (
    <Button variant="outline" disabled={pending} onClick={() => void signOut()}>
      {label}
    </Button>
  );
};
