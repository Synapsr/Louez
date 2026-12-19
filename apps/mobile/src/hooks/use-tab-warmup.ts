import { useEffect } from "react";

import { useShell } from "../shell-store";
import { tabWarmup } from "../tab-warmup";
import { useAppActive } from "./use-app-active";
import { useOnline } from "./use-online";

/**
 * Warms the other tabs one after another once the first page showed, while
 * the app is in the foreground and online; starts over after a sign-out.
 */
export function useTabWarmup(): void {
  const signedIn = useShell((state) => state.mode === "tabs");
  const firstPageShown = useShell((state) => state.firstPageShown);
  const mountedTabs = useShell((state) => state.mountedTabs);
  const active = useAppActive();
  const online = useOnline();

  useEffect(() => {
    if (!signedIn) tabWarmup.reset();
  }, [signedIn]);

  useEffect(() => {
    for (const tab of mountedTabs) tabWarmup.markWarmed(tab);
  }, [mountedTabs]);

  useEffect(() => {
    tabWarmup.setEligible(signedIn && firstPageShown && active && online);
  }, [signedIn, firstPageShown, active, online]);
}
