import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act } from "react";
import { NextIntlClientProvider } from "next-intl";

import { StoreProvider } from "@/contexts/store-context";
import { mount, settle } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

// The home's offer of the store's own Stripe account: counted from the banner when shown,
// its button starts or resumes the move from there, and closing it hides it (for 30 days,
// on the server). The server actions and analytics are replaced.

const actions: Array<[string, ...unknown[]]> = [];
let dismissAnswer: { success?: boolean; error?: string } = {};
mock.module("@/app/(dashboard)/dashboard/settings/payments/actions", {
  namedExports: {
    startStripeAccountMigration: async (input: unknown) => {
      actions.push(["start", input]);
      return { url: "https://connect.stripe.test/onboarding/acct_new" };
    },
    dismissStripeMigrationBanner: async (storeId: unknown) => {
      actions.push(["dismiss", storeId]);
      return dismissAnswer;
    },
  },
});

const views: Array<Record<string, unknown>> = [];
mock.module("@/lib/product-analytics/stripe-account-migration-client", {
  namedExports: {
    captureStripeAccountMigrationPromptViewed: (properties: Record<string, unknown>) => {
      views.push(properties);
    },
  },
});

// Loaded once its actions are replaced.
const loadBanner = () => import("./stripe-migration-banner");

const words = messages.dashboard.stripeAccountMigration;

let unmount: (() => void) | null = null;
let assigned: string[] = [];
beforeEach(() => {
  actions.length = 0;
  views.length = 0;
  dismissAnswer = { success: true };
  assigned = [];
  // Leaving for Stripe is recorded, never followed.
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      set href(url: string) {
        assigned.push(url);
      },
    },
  });
});
afterEach(() => {
  unmount?.();
  unmount = null;
});

const render = async (onboarding: boolean) => {
  const { StripeMigrationBanner } = await loadBanner();
  const mounted = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      <StoreProvider storeId="store_home" currency="EUR" storeSlug="home" storeName="Home">
        <StripeMigrationBanner onboarding={onboarding} />
      </StoreProvider>
    </NextIntlClientProvider>,
  );
  unmount = mounted.unmount;
  await settle();
};

const text = () => document.body.textContent?.replace(/\s+/g, " ") ?? "";
const buttonNamed = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === name || button.getAttribute("aria-label") === name,
  );

test("shown, it counts from the banner and its button starts the move from there", async () => {
  await render(false);
  assert.ok(text().includes(words.title));
  assert.deepEqual(views, [{ storeId: "store_home", surface: "dashboard_banner" }]);
  const start = buttonNamed(words.start);
  assert.ok(start);
  act(() => start.click());
  await settle();
  assert.deepEqual(actions, [["start", { storeId: "store_home", surface: "dashboard_banner" }]]);
  assert.deepEqual(assigned, ["https://connect.stripe.test/onboarding/acct_new"]);
});

test("an onboarding under way is resumed from the banner", async () => {
  await render(true);
  assert.ok(text().includes(words.onboardingStatus));
  const resume = buttonNamed(words.resume);
  assert.ok(resume);
  act(() => resume.click());
  await settle();
  assert.deepEqual(actions, [["start", { storeId: "store_home", surface: "dashboard_banner" }]]);
});

test("closed, it goes away", async () => {
  await render(false);
  const dismiss = buttonNamed(words.dismiss);
  assert.ok(dismiss, "the close button, by its name");
  act(() => dismiss.click());
  await settle();
  assert.deepEqual(actions, [["dismiss", "store_home"]]);
  assert.ok(!text().includes(words.title));
});
