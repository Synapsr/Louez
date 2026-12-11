"use client";

import { useEffect, useState } from "react";

import { usePasskeyCapabilities } from "@/components/auth/use-passkey-capabilities";

/**
 * Whether a passkey ceremony can succeed here: WebAuthn over a secure context, in the top frame,
 * on AUTH_URL's origin (the passkeys' only one). False on the server and until mounted.
 */
export const usePasskeyReady = (passkeyOrigin: string | null): boolean => {
  const { supported } = usePasskeyCapabilities();
  const [onPasskeyOrigin, setOnPasskeyOrigin] = useState(false);

  useEffect(() => {
    setOnPasskeyOrigin(
      window.self === window.top &&
        passkeyOrigin !== null &&
        window.location.origin === passkeyOrigin,
    );
  }, [passkeyOrigin]);

  return supported && onPasskeyOrigin;
};
