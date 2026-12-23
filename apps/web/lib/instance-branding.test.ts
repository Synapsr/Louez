import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  DEFAULT_APP_NAME,
  MAX_DISPLAY_NAME_LENGTH,
  getActiveStoreTitleMetadata,
  getAppName,
  getInstanceName,
  getRootTitleMetadata,
  getStorePageTitle,
  getStoreTitleMetadata,
  sanitizeDisplayName,
} from "./instance-branding";

const initial = process.env.LOUEZ_INSTANCE_NAME;
afterEach(() => {
  if (initial === undefined) delete process.env.LOUEZ_INSTANCE_NAME;
  else process.env.LOUEZ_INSTANCE_NAME = initial;
});

test("a name is trimmed and kept on one line", () => {
  assert.equal(sanitizeDisplayName("  Example Rentals  "), "Example Rentals");
  assert.equal(sanitizeDisplayName("Example\nRentals"), "Example Rentals");
  assert.equal(sanitizeDisplayName("Example\r\n\tRentals"), "Example Rentals");
  assert.equal(sanitizeDisplayName("Example\u0000Rentals\u007F"), "Example Rentals");
  assert.equal(sanitizeDisplayName("Example\u0085\u2028Rentals"), "Example Rentals");
  assert.equal(sanitizeDisplayName("Example     Rentals"), "Example Rentals");
  // Bidirectional overrides are dropped, not spaced.
  assert.equal(sanitizeDisplayName("Exa\u202Emple"), "Example");
  assert.equal(sanitizeDisplayName("Location Vélos 🚲"), "Location Vélos 🚲");
});

test("nothing left once cleaned means no name", () => {
  for (const raw of [undefined, null, 42, "", "   ", "\n\t\r", "\u0000\u001F", "\u202E"]) {
    assert.equal(sanitizeDisplayName(raw), undefined, JSON.stringify(raw));
  }
});

test("a long name is cut, by character and without a trailing space", () => {
  assert.equal(sanitizeDisplayName("a".repeat(200)), "a".repeat(MAX_DISPLAY_NAME_LENGTH));
  const spaced = `${"a".repeat(MAX_DISPLAY_NAME_LENGTH - 1)} tail`;
  assert.equal(sanitizeDisplayName(spaced), "a".repeat(MAX_DISPLAY_NAME_LENGTH - 1));
  // An emoji counts as one character and is never split in half.
  const emoji = sanitizeDisplayName("🚲".repeat(100));
  assert.equal(emoji, "🚲".repeat(MAX_DISPLAY_NAME_LENGTH));
});

test("without LOUEZ_INSTANCE_NAME nothing changes", () => {
  delete process.env.LOUEZ_INSTANCE_NAME;
  assert.equal(getInstanceName(), undefined);
  assert.equal(getAppName(), DEFAULT_APP_NAME);
  assert.equal(getAppName(), "Louez");
  assert.deepEqual(getRootTitleMetadata("Louez.io"), {
    default: "Louez.io",
    template: "%s | Louez.io",
  });

  process.env.LOUEZ_INSTANCE_NAME = "  \n ";
  assert.equal(getInstanceName(), undefined);
  assert.equal(getAppName(), "Louez");
  assert.equal(getRootTitleMetadata("Louez.io").default, "Louez.io");
});

test("LOUEZ_INSTANCE_NAME is read at call time, cleaned", () => {
  process.env.LOUEZ_INSTANCE_NAME = " Example\nRentals ";
  assert.equal(getInstanceName(), "Example Rentals");
  assert.equal(getAppName(), "Example Rentals");
  assert.deepEqual(getRootTitleMetadata("Louez.io"), {
    default: "Example Rentals",
    template: "%s | Example Rentals",
  });

  process.env.LOUEZ_INSTANCE_NAME = "Acme";
  assert.equal(getAppName(), "Acme");
});

test("an explicit env wins over process.env", () => {
  process.env.LOUEZ_INSTANCE_NAME = "Ignored";
  assert.equal(getInstanceName({ LOUEZ_INSTANCE_NAME: "Acme" }), "Acme");
  assert.equal(getAppName({}), "Louez");
  assert.equal(getRootTitleMetadata("Louez.io", {}).default, "Louez.io");
});

test("a store's name titles the pages below it, past the root template", () => {
  // `absolute`: Next would run a `default` through the root template.
  assert.deepEqual(getStoreTitleMetadata("Example Rentals"), {
    absolute: "Example Rentals",
    template: "%s | Example Rentals",
  });
  assert.deepEqual(getStoreTitleMetadata("  Example\t\nRentals\u0007 "), {
    absolute: "Example Rentals",
    template: "%s | Example Rentals",
  });
  for (const name of [null, undefined, "", "  ", "\n"]) {
    assert.equal(getStoreTitleMetadata(name), undefined, JSON.stringify(name));
  }
});

test("only an onboarded active store titles the dashboard", () => {
  assert.deepEqual(
    getActiveStoreTitleMetadata({ name: "Example Rentals", onboardingCompleted: true }),
    { absolute: "Example Rentals", template: "%s | Example Rentals" },
  );
  assert.equal(getActiveStoreTitleMetadata(null), undefined);
  assert.equal(getActiveStoreTitleMetadata(undefined), undefined);
  assert.equal(
    getActiveStoreTitleMetadata({ name: "Half Done", onboardingCompleted: false }),
    undefined,
  );
  assert.equal(
    getActiveStoreTitleMetadata({ name: "Half Done", onboardingCompleted: null }),
    undefined,
  );
  assert.equal(getActiveStoreTitleMetadata({ name: " ", onboardingCompleted: true }), undefined);
});

test("a page outside the dashboard layout adds the store's name itself", () => {
  const store = { name: " Example Rentals\n", onboardingCompleted: true };
  assert.deepEqual(getStorePageTitle("Preparation sheet #12", store), {
    absolute: "Preparation sheet #12 | Example Rentals",
  });
  // Without a store the root template completes the page title.
  assert.equal(getStorePageTitle("Preparation sheet", null), "Preparation sheet");
  assert.equal(
    getStorePageTitle("Preparation sheet", { name: "Half Done", onboardingCompleted: false }),
    "Preparation sheet",
  );
  assert.equal(
    getStorePageTitle("Preparation sheet", { name: "", onboardingCompleted: true }),
    "Preparation sheet",
  );
});
