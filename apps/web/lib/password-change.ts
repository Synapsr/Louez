import { redirect } from "next/navigation";

import { passwordChangeSession } from "@/lib/auth";
import { changePasswordUrl } from "@/lib/utils/util.password-change-url";

/**
 * For a page that `auth()` turned away: a session waiting on its password
 * change goes to that change, straight away, carrying `returnTo` for after it
 * when that is a path of this app. Any other request returns, and the page
 * goes on as it would (usually to the sign-in).
 */
export async function redirectIfPasswordChangeRequired(returnTo?: string | null): Promise<void> {
  if (await passwordChangeSession()) redirect(changePasswordUrl(returnTo));
}
