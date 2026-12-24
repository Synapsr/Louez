import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { pathToFileURL } from "node:url";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";

// On an instance without a PostHog key, the app's analytics write nothing in the
// browser's console: neither the events the components count, nor the sign-out and
// the account's deletion, which forget the analytics identity.

// PostHog reads the page's address from the global scope, as its script does.
Object.assign(globalThis, { self: window, location: window.location });

// The support widget calls its own servers once destroyed. Mocked by the file
// `require` resolves: apps/web is CommonJS, which has its own build of it.
mock.module(pathToFileURL(createRequire(import.meta.url).resolve("gleap")).href, {
  defaultExport: { clearIdentity: () => {}, destroy: () => {} },
});

const NO_POSTHOG_KEY = publicEnvSchema.parse({
  NEXT_PUBLIC_APP_URL: "https://app.louez.test",
  NEXT_PUBLIC_APP_DOMAIN: "louez.test",
});

let PostHogClientProvider: typeof import("./posthog-client-provider").PostHogClientProvider;
let PostHogBootstrap: typeof import("./posthog-bootstrap").PostHogBootstrap;
let PostHogProvider: typeof import("@/components/posthog-provider").PostHogProvider;
let HomeNextStepViewed: typeof import("@/components/dashboard/home/home-next-step-viewed").HomeNextStepViewed;
let clearAccountBrowserState: typeof import("@/lib/sign-out/browser-state").clearAccountBrowserState;
let clearAccountDeletionBrowserState: typeof import("@/lib/account-deletion/browser-cleanup").clearAccountDeletionBrowserState;

before(async () => {
  ({ PostHogClientProvider } = await import("./posthog-client-provider"));
  ({ PostHogBootstrap } = await import("./posthog-bootstrap"));
  ({ PostHogProvider } = await import("@/components/posthog-provider"));
  ({ HomeNextStepViewed } = await import("@/components/dashboard/home/home-next-step-viewed"));
  ({ clearAccountBrowserState } = await import("@/lib/sign-out/browser-state"));
  ({ clearAccountDeletionBrowserState } = await import("@/lib/account-deletion/browser-cleanup"));
});

const written = mock.fn();
beforeEach(() => {
  mock.method(console, "error", written);
});
afterEach(() => {
  mock.restoreAll();
  written.mock.resetCalls();
});

/** A dashboard component that counts an event once shown. */
const homeStep = () => (
  <StoreProvider storeId="store" currency="EUR" storeSlug="shop" storeName="Shop">
    <HomeNextStepViewed step="firstProduct" />
  </StoreProvider>
);

test("a component that counts an event leaves the console empty", () => {
  const { unmount } = mount(
    <PublicEnvProvider config={NO_POSTHOG_KEY}>
      <PostHogClientProvider>
        <PostHogBootstrap />
        <PostHogProvider user={{ id: "user_1", email: "camille@example.test" }}>
          {homeStep()}
        </PostHogProvider>
      </PostHogClientProvider>
    </PublicEnvProvider>,
  );
  unmount();
  assert.deepEqual(written.mock.calls, []);
});

test("the sign-out and the account's deletion leave it empty too", () => {
  clearAccountBrowserState();
  clearAccountDeletionBrowserState();
  assert.deepEqual(written.mock.calls, []);
});

test("without the app's client, the same component has the SDK write an error", () => {
  const { unmount } = mount(homeStep());
  unmount();
  assert.equal(written.mock.callCount(), 1);
  assert.match(String(written.mock.calls[0]?.arguments[1]), /posthog\.capture/);
});
