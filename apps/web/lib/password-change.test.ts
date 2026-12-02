import assert from "node:assert/strict";
import { before, mock, test } from "node:test";

// A page `auth()` turned away sends a session still on a temporary password to
// its change, and anything else on its way (the sign-in, as before). The
// session is what `passwordChangeSession()` answers; `redirect` throws as
// Next.js's does.

let pendingSession: { user: { id: string } } | null = null;

class Redirected extends Error {
  constructor(readonly location: string) {
    super(`redirect to ${location}`);
  }
}

mock.module("@/lib/auth", {
  namedExports: { passwordChangeSession: async () => pendingSession },
});
mock.module("next/navigation", {
  namedExports: {
    redirect: (location: string) => {
      throw new Redirected(location);
    },
  },
});

let helper: typeof import("./password-change");
before(async () => {
  helper = await import("./password-change");
});

test("a session waiting on its password change goes to the change", async () => {
  pendingSession = { user: { id: "user_1" } };
  await assert.rejects(
    helper.redirectIfPasswordChangeRequired(),
    (error: unknown) => error instanceof Redirected && error.location === "/change-password",
  );
  assert.equal(helper.CHANGE_PASSWORD_PATH, "/change-password");
});

test("no session, or one with nothing to change, goes on as before", async () => {
  pendingSession = null;
  await helper.redirectIfPasswordChangeRequired();
});
