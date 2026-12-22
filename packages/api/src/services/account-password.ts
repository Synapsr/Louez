import type { PasswordOperationResult } from "@louez/auth/password";

import { accountErrors } from "../contracts/account";

/**
 * The password of the account a session belongs to. The auth package checks
 * the session again, against the database rather than its cached cookie, and
 * limits the calls per user (they send an e-mail). A refusal carries Better
 * Auth's code (`passwordRefused`).
 */

// Loaded on call: the module starts Better Auth, which needs its configuration.
const passwords = () => import("@louez/auth/password");

function assertDone(result: PasswordOperationResult): void {
  if (result.status === "error") throw accountErrors.passwordRefused(result.code);
}

/**
 * Adds a first password. It asks for no current password, which is why Better
 * Auth exposes it to the server only, never as a public endpoint.
 */
export async function setPassword(headers: Headers, newPassword: string): Promise<void> {
  assertDone(await (await passwords()).setAccountPassword({ headers, newPassword }));
}

export async function removePassword(headers: Headers): Promise<void> {
  assertDone(await (await passwords()).removeAccountPassword({ headers }));
}

/** Removes the password and ends every session of the account, this one included. */
export async function revokePasswordAccess(headers: Headers): Promise<void> {
  assertDone(await (await passwords()).revokePasswordAccess({ headers }));
}
