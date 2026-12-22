import { reportIfStaleBuild } from "@/lib/app-version/stale-build";
import { orpcClient } from "@/lib/orpc/client";

/**
 * Opens one of the user's stores from the multi-store page with the
 * dashboard's own store switch (its access check, then the active store
 * cookie), then loads the dashboard in full: nothing of the previous store
 * stays in memory, and the app sees the page change (it opens the dashboard
 * in its own tab). False when the switch was refused or failed: the page
 * stays where it is (a switch of an older build than the server's says so
 * through the new-version notice).
 */
export async function openStore(
  storeId: string,
  navigate: (path: string) => void = (path) => window.location.assign(path),
): Promise<boolean> {
  try {
    await orpcClient.dashboard.account.switchStore({ storeId });
  } catch (error) {
    reportIfStaleBuild(error);
    return false;
  }
  navigate("/dashboard");
  return true;
}
