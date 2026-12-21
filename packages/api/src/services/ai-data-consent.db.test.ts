import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import {
  createTestDatabase,
  raceOnLockedRow,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "@louez/db/testing";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of ["@louez/types", "@louez/utils", "@louez/validations"]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

// A consent to send a feature's data to an AI provider is kept on the user's
// row: per feature, naming its provider, withdrawn on its own, and two at once
// keep both.

const USER = "aic_user_00000000001";
const NOW = new Date("2026-12-20T10:00:00.000Z");

describe("AI data consents (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orm: typeof import("drizzle-orm");
  let service: typeof import("./ai-data-consent");

  before(async () => {
    database = await createTestDatabase("api_ai_data_consents");
    louezDb = await import("@louez/db");
    orm = await import("drizzle-orm");
    service = await import("./ai-data-consent");
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  beforeEach(async () => {
    await louezDb.db.delete(louezDb.users);
    await louezDb.db.insert(louezDb.users).values({ id: USER, email: "user@aic.test" });
  });

  async function stored() {
    const [row] = await louezDb.db
      .select({ aiDataConsents: louezDb.users.aiDataConsents })
      .from(louezDb.users)
      .where(orm.eq(louezDb.users.id, USER));
    return row?.aiDataConsents;
  }

  test("a consent names its provider, and a withdrawal removes only its feature", async () => {
    const grant = { userId: USER, granted: true, now: NOW } as const;
    await service.setAiDataConsent({ ...grant, feature: "assistant", provider: "anthropic" });
    await service.setAiDataConsent({ ...grant, feature: "product-images", provider: "openai" });
    const at = NOW.toISOString();
    assert.deepEqual(await stored(), {
      assistant: { provider: "anthropic", grantedAt: at },
      "product-images": { provider: "openai", grantedAt: at },
    });

    const after = await service.setAiDataConsent({
      userId: USER,
      feature: "assistant",
      provider: "anthropic",
      granted: false,
    });
    assert.deepEqual(after, { "product-images": { provider: "openai", grantedAt: at } });
    assert.deepEqual(await stored(), after);
  });

  test("two consents at once keep both", async () => {
    await raceOnLockedRow<unknown>(database, { table: "users", id: USER }, [
      () =>
        service.setAiDataConsent({
          userId: USER,
          feature: "assistant",
          provider: "google",
          granted: true,
        }),
      () =>
        service.setAiDataConsent({
          userId: USER,
          feature: "product-images",
          provider: "openai",
          granted: true,
        }),
    ]);
    assert.deepEqual(Object.keys((await stored()) ?? {}).sort(), ["assistant", "product-images"]);
  });
});
