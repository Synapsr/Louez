import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";

// The app icon's count: the session's own user only, never cached.

let session: { user?: { id?: string } } | null = null;
const pendingRequestCount = mock.fn(async (_userId: string) => 5);

mock.module("@/lib/auth", { namedExports: { auth: async () => session } });
mock.module("@/lib/native/app-badge.server", { namedExports: { pendingRequestCount } });

let GET: typeof import("./route").GET;

before(async () => {
  ({ GET } = await import("./route"));
});

beforeEach(() => {
  pendingRequestCount.mock.resetCalls();
});

test("signed out: 401, nothing counted", async () => {
  session = null;
  const response = await GET();
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(pendingRequestCount.mock.callCount(), 0);
});

test("signed in: the user's own count over all their stores", async () => {
  session = { user: { id: "user-1" } };
  const response = await GET();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { pendingReservations: 5 });
  assert.deepEqual(pendingRequestCount.mock.calls[0]?.arguments, ["user-1"]);
});
