import assert from "node:assert/strict";
import { test } from "node:test";

import {
  brandingDraftKey,
  brandingDraftSchema,
  clearStepDraft,
  profileDraftKey,
  profileDraftSchema,
  readStepDraft,
  writeStepDraft,
} from "./util.step-draft";

const memoryStorage = (entries: Record<string, string> = {}) => {
  const values = new Map(Object.entries(entries));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
};

const refusingStorage = {
  getItem: (): string | null => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
};

const PROFILE = {
  name: "Ada",
  businessType: "independent",
  productCategory: "bikes",
  fleetSize: "6_20",
} as const;

test("a profile draft is written and read back", () => {
  const storage = memoryStorage();
  writeStepDraft(profileDraftKey("user-1"), profileDraftSchema, PROFILE, storage);
  assert.deepEqual(readStepDraft(profileDraftKey("user-1"), profileDraftSchema, storage), PROFILE);
});

test("a name still too short to submit is kept as typed", () => {
  const storage = memoryStorage();
  const draft = {
    ...PROFILE,
    name: "A",
    businessType: null,
    productCategory: null,
    fleetSize: null,
  };
  writeStepDraft(profileDraftKey("user-1"), profileDraftSchema, draft, storage);
  assert.deepEqual(readStepDraft(profileDraftKey("user-1"), profileDraftSchema, storage), draft);
});

test("the photo, a local blob URL, is never written", () => {
  const storage = memoryStorage();
  writeStepDraft(
    profileDraftKey("user-1"),
    profileDraftSchema,
    { ...PROFILE, image: "blob:https://app.louez.test/1f2e" },
    storage,
  );
  const stored = storage.values.get(profileDraftKey("user-1")) ?? "";
  assert.doesNotMatch(stored, /blob:/);
  assert.deepEqual(JSON.parse(stored), PROFILE);
});

test("a stored logo URL, blob or not, never comes back from a branding draft", () => {
  const key = brandingDraftKey("user-1", "store-1");
  const storage = memoryStorage({
    [key]: JSON.stringify({
      primaryColor: "#112233",
      theme: "dark",
      logoUrl: "blob:https://app.louez.test/9a8b",
    }),
  });
  assert.deepEqual(readStepDraft(key, brandingDraftSchema, storage), {
    primaryColor: "#112233",
    theme: "dark",
  });
});

test("a draft is only read back by its own user and store", () => {
  const storage = memoryStorage();
  writeStepDraft(profileDraftKey("user-1"), profileDraftSchema, PROFILE, storage);
  writeStepDraft(
    brandingDraftKey("user-1", "store-1"),
    brandingDraftSchema,
    { primaryColor: "#112233", theme: "dark" },
    storage,
  );

  assert.equal(readStepDraft(profileDraftKey("user-2"), profileDraftSchema, storage), null);
  assert.equal(
    readStepDraft(brandingDraftKey("user-2", "store-1"), brandingDraftSchema, storage),
    null,
  );
  assert.equal(
    readStepDraft(brandingDraftKey("user-1", "store-2"), brandingDraftSchema, storage),
    null,
  );
});

test("answers that do not pass leave the last kept draft", () => {
  const key = brandingDraftKey("user-1", "store-1");
  const storage = memoryStorage();
  writeStepDraft(key, brandingDraftSchema, { primaryColor: "#112233", theme: "dark" }, storage);
  // A color still being typed.
  writeStepDraft(key, brandingDraftSchema, { primaryColor: "#12", theme: "light" }, storage);
  assert.deepEqual(readStepDraft(key, brandingDraftSchema, storage), {
    primaryColor: "#112233",
    theme: "dark",
  });
});

test("a stored draft that no longer passes the schema is ignored", () => {
  const key = profileDraftKey("user-1");
  const storage = memoryStorage({
    [key]: JSON.stringify({ ...PROFILE, businessType: "multinational" }),
  });
  assert.equal(readStepDraft(key, profileDraftSchema, storage), null);
});

test("a corrupted draft is ignored", () => {
  const key = profileDraftKey("user-1");
  assert.equal(readStepDraft(key, profileDraftSchema, memoryStorage({ [key]: "{not json" })), null);
});

test("a missing or refusing storage reads nothing and never throws", () => {
  const key = profileDraftKey("user-1");
  assert.equal(readStepDraft(key, profileDraftSchema, null), null);
  assert.equal(readStepDraft(key, profileDraftSchema, refusingStorage), null);
  assert.doesNotThrow(() => writeStepDraft(key, profileDraftSchema, PROFILE, refusingStorage));
  assert.doesNotThrow(() => writeStepDraft(key, profileDraftSchema, PROFILE, null));
  assert.doesNotThrow(() => clearStepDraft(key, refusingStorage));
});

test("without a browser, the tab's storage is simply absent", () => {
  assert.equal(readStepDraft(profileDraftKey("user-1"), profileDraftSchema), null);
  assert.doesNotThrow(() => writeStepDraft(profileDraftKey("user-1"), profileDraftSchema, PROFILE));
});

test("a cleared draft is gone, and only that one", () => {
  const storage = memoryStorage();
  writeStepDraft(profileDraftKey("user-1"), profileDraftSchema, PROFILE, storage);
  writeStepDraft(profileDraftKey("user-2"), profileDraftSchema, PROFILE, storage);
  clearStepDraft(profileDraftKey("user-1"), storage);
  assert.equal(readStepDraft(profileDraftKey("user-1"), profileDraftSchema, storage), null);
  assert.deepEqual(readStepDraft(profileDraftKey("user-2"), profileDraftSchema, storage), PROFILE);
});
