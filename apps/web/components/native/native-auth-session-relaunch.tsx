"use client";

import { useEffect, useRef } from "react";

import { useRouter } from "next/navigation";

import { startAuthSession } from "@/lib/native/capabilities";

/**
 * Inside the Louez app, a Stripe link that had expired comes back to the
 * refresh page, which makes a new one: it opens in a new browser session
 * rather than in the WebView. On success the app opens the return page
 * itself; given up, the payment settings show again.
 */
export const NativeAuthSessionRelaunch = ({
  url,
  cancelPath,
}: {
  url: string;
  cancelPath: string;
}) => {
  const router = useRouter();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void startAuthSession(url).then((outcome) => {
      if (outcome === "cancelled") router.replace(cancelPath);
    });
  }, [cancelPath, router, url]);

  return null;
};
