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

const PROFILE_KEY = profileDraftKey("user-1");
const BRANDING_KEY = brandingDraftKey("user-1", "store-1");

test("a profile draft is written and read back", () => {
  const storage = memoryStorage();
  writeStepDraft(PROFILE_KEY, profileDraftSchema, PROFILE, storage);
  assert.deepEqual(readStepDraft(PROFILE_KEY, profileDraftSchema, storage), PROFILE);
});

test("a name still too short to submit, or padded, is kept as typed", () => {
  const storage = memoryStorage();
  const draft = { name: " A ", businessType: null, productCategory: null, fleetSize: null };
  writeStepDraft(PROFILE_KEY, profileDraftSchema, draft, storage);
  assert.deepEqual(readStepDraft(PROFILE_KEY, profileDraftSchema, storage), draft);
});

test("a name too long to keep leaves the other answers kept, and its last kept value", () => {
  const storage = memoryStorage();
  writeStepDraft(PROFILE_KEY, profileDraftSchema, PROFILE, storage);
  writeStepDraft(
    PROFILE_KEY,
    profileDraftSchema,
    { ...PROFILE, name: "a".repeat(256), fleetSize: "50_plus" },
    storage,
  );
  assert.deepEqual(readStepDraft(PROFILE_KEY, profileDraftSchema, storage), {
    ...PROFILE,
    fleetSize: "50_plus",
  });
});

test("the photo, a local blob URL, is never written", () => {
  const storage = memoryStorage();
  const values = { ...PROFILE, image: "blob:https://app.louez.test/1f2e" };
  writeStepDraft(PROFILE_KEY, profileDraftSchema, values, storage);
  const stored = storage.values.get(PROFILE_KEY) ?? "";
  assert.doesNotMatch(stored, /blob:/);
  assert.deepEqual(JSON.parse(stored), PROFILE);
});

test("a branding draft keeps only the choices given", () => {
  const storage = memoryStorage();
  writeStepDraft(BRANDING_KEY, brandingDraftSchema, { theme: "dark" }, storage);
  assert.deepEqual(readStepDraft(BRANDING_KEY, brandingDraftSchema, storage), { theme: "dark" });

  writeStepDraft(
    BRANDING_KEY,
    brandingDraftSchema,
    { primaryColor: "#112233", theme: undefined, logoRemoved: true },
    storage,
  );
  assert.deepEqual(readStepDraft(BRANDING_KEY, brandingDraftSchema, storage), {
    primaryColor: "#112233",
    logoRemoved: true,
  });
});

test("with no choice left, the draft is removed", () => {
  const storage = memoryStorage();
  writeStepDraft(BRANDING_KEY, brandingDraftSchema, { logoRemoved: true }, storage);
  writeStepDraft(BRANDING_KEY, brandingDraftSchema, { logoRemoved: undefined }, storage);
  assert.equal(storage.values.has(BRANDING_KEY), false);
});

test("a stored logo URL, blob or not, never comes back from a branding draft", () => {
  const storage = memoryStorage({
    [BRANDING_KEY]: JSON.stringify({
      primaryColor: "#112233",
      theme: "dark",
      logoUrl: "blob:https://app.louez.test/9a8b",
    }),
  });
  assert.deepEqual(readStepDraft(BRANDING_KEY, brandingDraftSchema, storage), {
    primaryColor: "#112233",
    theme: "dark",
  });
});

test("a draft is only read back by its own user and store", () => {
  const storage = memoryStorage();
  writeStepDraft(PROFILE_KEY, profileDraftSchema, PROFILE, storage);
  writeStepDraft(BRANDING_KEY, brandingDraftSchema, { theme: "dark" }, storage);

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

test("a choice that does not pass leaves the last one kept for it", () => {
  const storage = memoryStorage();
  writeStepDraft(BRANDING_KEY, brandingDraftSchema, { primaryColor: "#112233" }, storage);
  writeStepDraft(
    BRANDING_KEY,
    brandingDraftSchema,
    { primaryColor: "#12", theme: "light" },
    storage,
  );
  assert.deepEqual(readStepDraft(BRANDING_KEY, brandingDraftSchema, storage), {
    primaryColor: "#112233",
    theme: "light",
  });
});

test("a stored draft that no longer passes the schema is ignored", () => {
  const storage = memoryStorage({
    [PROFILE_KEY]: JSON.stringify({ ...PROFILE, businessType: "multinational" }),
    [BRANDING_KEY]: JSON.stringify({ logoRemoved: false }),
  });
  assert.equal(readStepDraft(PROFILE_KEY, profileDraftSchema, storage), null);
  assert.equal(readStepDraft(BRANDING_KEY, brandingDraftSchema, storage), null);
});

test("a corrupted draft is ignored, and the next answers replace it", () => {
  const storage = memoryStorage({ [PROFILE_KEY]: "{not json" });
  assert.equal(readStepDraft(PROFILE_KEY, profileDraftSchema, storage), null);
  writeStepDraft(PROFILE_KEY, profileDraftSchema, PROFILE, storage);
  assert.deepEqual(readStepDraft(PROFILE_KEY, profileDraftSchema, storage), PROFILE);
});

test("a missing or refusing storage reads nothing and never throws", () => {
  assert.equal(readStepDraft(PROFILE_KEY, profileDraftSchema, null), null);
  assert.equal(readStepDraft(PROFILE_KEY, profileDraftSchema, refusingStorage), null);
  assert.doesNotThrow(() =>
    writeStepDraft(PROFILE_KEY, profileDraftSchema, PROFILE, refusingStorage),
  );
  assert.doesNotThrow(() => writeStepDraft(PROFILE_KEY, profileDraftSchema, PROFILE, null));
  assert.doesNotThrow(() => clearStepDraft(PROFILE_KEY, refusingStorage));
});

test("without a browser, the tab's storage is simply absent", () => {
  assert.equal(readStepDraft(PROFILE_KEY, profileDraftSchema), null);
  assert.doesNotThrow(() => writeStepDraft(PROFILE_KEY, profileDraftSchema, PROFILE));
});

test("a cleared draft is gone, and only that one", () => {
  const storage = memoryStorage();
  writeStepDraft(PROFILE_KEY, profileDraftSchema, PROFILE, storage);
  writeStepDraft(profileDraftKey("user-2"), profileDraftSchema, PROFILE, storage);
  clearStepDraft(PROFILE_KEY, storage);
  assert.equal(readStepDraft(PROFILE_KEY, profileDraftSchema, storage), null);
  assert.deepEqual(readStepDraft(profileDraftKey("user-2"), profileDraftSchema, storage), PROFILE);
});
