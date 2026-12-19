/**
 * Links that open the app (App Links / Universal Links to the dashboard,
 * the `louez://` return of a browser session). Expo Router never routes
 * them: a dashboard page opens in its tab (or once signed in), the app's
 * own screens stay as they are.
 */
import { ownerTabForPath } from "../bridge/protocol";
import { BACKEND_ORIGIN } from "../config";
import { readDashboardTarget } from "../navigation";
import { openPageWhenSignedIn } from "../shell-actions";
import { pathOf } from "../url";

export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null {
  // Only absolute links of the dashboard's origin: `louez://…` is the browser session's.
  const page = path.startsWith(BACKEND_ORIGIN) ? readDashboardTarget(path, BACKEND_ORIGIN) : null;
  if (page) openPageWhenSignedIn(ownerTabForPath(pathOf(page)), page);
  return initial ? "/" : null;
}
