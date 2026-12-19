"use client";

import { useEffect, useState } from "react";

import { LOUEZ_NATIVE_HTML_ATTRIBUTE } from "@/lib/native/protocol";

interface PasskeyCapabilities {
  supported: boolean;
}

export const usePasskeyCapabilities = (): PasskeyCapabilities => {
  const [capabilities, setCapabilities] = useState<PasskeyCapabilities>({
    supported: false,
  });

  useEffect(() => {
    if (
      // The Louez app's web view: no passkey ceremony to run there.
      document.documentElement.hasAttribute(LOUEZ_NATIVE_HTML_ATTRIBUTE) ||
      !window.isSecureContext ||
      !window.PublicKeyCredential ||
      !navigator.credentials?.create ||
      !navigator.credentials.get
    )
      return;
    // The browser may offer a synced provider, a phone, or a security key even
    // when no user-verifying authenticator is built into this device.
    setCapabilities({ supported: true });
  }, []);

  return capabilities;
};
