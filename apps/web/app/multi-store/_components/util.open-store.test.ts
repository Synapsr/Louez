import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

// Picking a store on /multi-store goes through the dashboard's own store
// switch (lib/store-context.ts `switchActiveStore`: the access check, then
// the active store cookie), and only then opens the dashboard.

let switchResult: { success: true } | { success: false; error: string } = { success: true };
let switchFails = false;
const switched: string[] = [];

mock.module("@/lib/store-context", {
  namedExports: {
    switchActiveStore: async (storeId: string) => {
      if (switchFails) throw new Error("network");
      switched.push(storeId);
      return switchResult;
    },
  },
});
mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });

// Loaded after the mocks above.
const openStore = async (storeId: string, navigate: (path: string) => void) =>
  (await import("./util.open-store")).openStore(storeId, navigate);

beforeEach(() => {
  switchResult = { success: true };
  switchFails = false;
  switched.length = 0;
});

test("the store picked becomes the active one, then the dashboard opens", async () => {
  const visited: string[] = [];
  assert.equal(await openStore("store_2", (path) => visited.push(path)), true);
  assert.deepEqual(switched, ["store_2"]);
  assert.deepEqual(visited, ["/dashboard"]);
});

test("a refused switch leaves the page where it is", async () => {
  switchResult = { success: false, error: "errors.unauthorized" };
  const visited: string[] = [];
  assert.equal(await openStore("store_9", (path) => visited.push(path)), false);
  assert.deepEqual(visited, []);
});

test("a failed switch leaves the page where it is", async () => {
  switchFails = true;
  const visited: string[] = [];
  assert.equal(await openStore("store_2", (path) => visited.push(path)), false);
  assert.deepEqual(visited, []);
});
