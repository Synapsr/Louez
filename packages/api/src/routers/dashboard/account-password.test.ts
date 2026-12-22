import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { before, beforeEach, mock, test } from "node:test";

import type { PasswordOperationResult } from "@louez/auth/password";

// The password procedures: Better Auth gets the request's headers and its code
// comes back in the refusal; a session on a temporary password, or none, never
// reaches it; and nothing of the call is recorded.

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of [
  "@louez/types",
  "@louez/utils",
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
]) {
  mock.module(name, { namedExports: require(name) });
}

const SESSION_HEADER = "x-test-session-user";
const TEMPORARY_HEADER = "x-test-temporary-password";
mock.module("@louez/auth", {
  namedExports: {
    auth: {},
    authInstance: {
      api: {
        getSession: async ({ headers }: { headers: Headers }) => {
          const id = headers.get(SESSION_HEADER);
          return id
            ? {
                user: {
                  id,
                  email: `${id}@pwd.test`,
                  mustChangePassword: headers.has(TEMPORARY_HEADER),
                },
              }
            : null;
        },
      },
    },
  },
});

let result: PasswordOperationResult = { status: "success" };
const calls: Array<{ operation: string; headers: Headers; newPassword?: string }> = [];
const operation = (name: string) => async (input: { headers: Headers; newPassword?: string }) => {
  calls.push({ operation: name, ...input });
  return result;
};
mock.module("@louez/auth/password", {
  namedExports: {
    setAccountPassword: operation("set"),
    removeAccountPassword: operation("remove"),
    revokePasswordAccess: operation("revoke"),
  },
});

let router: typeof import("./account").dashboardAccountRouter;
let createRouterClient: typeof import("@orpc/server").createRouterClient;
before(async () => {
  ({ dashboardAccountRouter: router } = await import("./account"));
  ({ createRouterClient } = await import("@orpc/server"));
});
beforeEach(() => {
  result = { status: "success" };
  calls.length = 0;
});

const clientOf = (headers: Headers) => {
  const { setPassword, removePassword, revokePasswordAccess } = router;
  return createRouterClient(
    { setPassword, removePassword, revokePasswordAccess },
    { context: { headers, transport: "rpc" } },
  );
};
const session = (extra: Record<string, string> = {}) =>
  new Headers({ [SESSION_HEADER]: "pwd_user", ...extra });

const everyCall = (headers: Headers) => {
  const client = clientOf(headers);
  return [
    () => client.setPassword({ newPassword: "correct horse" }),
    () => client.removePassword({}),
    () => client.revokePasswordAccess({}),
  ];
};

test("each operation runs on the request's own session", async () => {
  const headers = session();
  for (const call of everyCall(headers)) assert.deepEqual(await call(), { ok: true });
  assert.deepEqual(
    calls.map((call) => call.operation),
    ["set", "remove", "revoke"],
  );
  assert.ok(calls.every((call) => call.headers === headers));
  assert.equal(calls[0].newPassword, "correct horse");
});

test("a refusal carries Better Auth's code, never the password", async () => {
  result = { status: "error", code: "PASSWORD_TOO_SHORT" };
  await assert.rejects(clientOf(session()).setPassword({ newPassword: "hunter2" }), (error) => {
    const { data } = error as { data: { code: string; details: unknown } };
    assert.equal(data.code, "PASSWORD_OPERATION_REFUSED");
    assert.deepEqual(data.details, { authCode: "PASSWORD_TOO_SHORT" });
    assert.ok(!JSON.stringify(error).includes("hunter2"));
    return true;
  });
});

test("no session, or one on a temporary password, reaches nothing", async () => {
  for (const [headers, code] of [
    [new Headers(), "UNAUTHENTICATED"],
    [session({ [TEMPORARY_HEADER]: "1" }), "PASSWORD_CHANGE_REQUIRED"],
  ] as const) {
    for (const call of everyCall(headers)) {
      await assert.rejects(call(), (error: { data?: { code?: string } }) => {
        assert.equal(error.data?.code, code);
        return true;
      });
    }
  }
  assert.deepEqual(calls, []);
});

test("no password operation is recorded, not even as a hash of its input", () => {
  // `accountProcedure` records the writes that declare a scope (platform/procedures.ts).
  for (const name of ["setPassword", "removePassword", "revokePasswordAccess"] as const) {
    const { meta } = router[name]["~orpc"];
    assert.equal(meta.scope, undefined, name);
    assert.deepEqual(meta.actors, ["session"], name);
  }
});
