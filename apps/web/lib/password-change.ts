import { redirect } from "next/navigation";

import { passwordChangeSession } from "@/lib/auth";

/** Where a session goes while its user must replace a temporary password. */
export const CHANGE_PASSWORD_PATH = "/change-password";

/**
 * For a page that `auth()` turned away: a session waiting on its password
 * change goes to that change, straight away. Any other request returns, and
 * the page goes on as it would (usually to the sign-in).
 */
export async function redirectIfPasswordChangeRequired(): Promise<void> {
  if (await passwordChangeSession()) redirect(CHANGE_PASSWORD_PATH);
}
