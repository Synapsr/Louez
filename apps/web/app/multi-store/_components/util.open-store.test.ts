import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { platformErrors } from "@louez/api/platform/errors";

// Picking a store on /multi-store goes through the dashboard's own store
// switch (`account.switchStore`: the access check, then the active store
// cookie), and only then opens the dashboard.

let failure: Error | null = null;
const switched: string[] = [];

mock.module("@/lib/orpc/client", {
  namedExports: {
    orpcClient: {
      dashboard: {
        account: {
          switchStore: async ({ storeId }: { storeId: string }) => {
            if (failure) throw failure;
            switched.push(storeId);
            return { ok: true };
          },
        },
      },
    },
  },
});

// Loaded after the mocks above.
const openStore = async (storeId: string, navigate: (path: string) => void) =>
  (await import("./util.open-store")).openStore(storeId, navigate);

beforeEach(() => {
  failure = null;
  switched.length = 0;
});

test("the store picked becomes the active one, then the dashboard opens", async () => {
  const visited: string[] = [];
  assert.equal(await openStore("store_2", (path) => visited.push(path)), true);
  assert.deepEqual(switched, ["store_2"]);
  assert.deepEqual(visited, ["/dashboard"]);
});

test("a refused switch leaves the page where it is", async () => {
  failure = platformErrors.noStore();
  const visited: string[] = [];
  assert.equal(await openStore("store_9", (path) => visited.push(path)), false);
  assert.deepEqual(visited, []);
});

test("a failed switch leaves the page where it is", async () => {
  failure = new Error("network");
  const visited: string[] = [];
  assert.equal(await openStore("store_2", (path) => visited.push(path)), false);
  assert.deepEqual(visited, []);
});
