"use client";

import { useState } from "react";

import { Button } from "@louez/ui";

import { signOutToLogin } from "@/lib/sign-out/sign-out";

/**
 * The account page's "Sign out", in a browser as in the Louez app: the
 * phone's notifications stop first (in the app), then the session ends, the
 * browser forgets the account and the sign-in page shows.
 */
export const SignOutButton = ({ label }: { label: string }) => {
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
