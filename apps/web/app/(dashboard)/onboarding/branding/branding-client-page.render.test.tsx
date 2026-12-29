import "@/lib/testing/install-dom";
// Before the page, which builds the oRPC client with the `fetch` it finds.
import { type RpcCall, controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { act, useSyncExternalStore } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { blur, mount, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import { OnboardingPreviewProvider } from "../_lib/preview-context";
import { brandingDraftKey } from "../_lib/util.step-draft";

// A phone may reload the tab while its logo picker is open: the color and the
// theme chosen before come back, over the store's saved look and the dashboard
// theme that resolve after them. The logo itself can wait for later.

const pushed: string[] = [];
mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({ push: (path: string) => pushed.push(path), refresh: () => {} }),
    usePathname: () => "/onboarding/branding",
    unstable_isUnrecognizedActionError: () => false,
  },
});
mock.module(pathToFileURL(createRequire(import.meta.url).resolve("posthog-js/react")).href, {
  namedExports: { usePostHog: () => ({ capture: () => {} }) },
});
// The upload's client only loads in a browser; nothing is uploaded here.
mock.module("@/hooks/use-image-upload", {
  namedExports: {
    useImageUpload: () => ({
      uploadImage: () => Promise.reject(new Error("No upload in this test")),
      deleteImage: () => Promise.resolve(),
      isUploading: false,
    }),
  },
});

// The dashboard theme, which next-themes only knows once the page runs.
let resolvedTheme: string | undefined;
const themeListeners = new Set<() => void>();
const resolveTheme = (theme: string | undefined) => {
  resolvedTheme = theme;
  act(() => themeListeners.forEach((listener) => listener()));
};
mock.module(pathToFileURL(createRequire(import.meta.url).resolve("next-themes")).href, {
  namedExports: {
    useTheme: () => ({
      resolvedTheme: useSyncExternalStore(
        (listener) => {
          themeListeners.add(listener);
          return () => themeListeners.delete(listener);
        },
        () => resolvedTheme,
      ),
    }),
  },
});

let BrandingClientPage: typeof import("./branding-client-page").BrandingClientPage;
before(async () => {
  ({ BrandingClientPage } = await import("./branding-client-page"));
});

const DRAFT_KEY = brandingDraftKey("user-1", "store-1");
const PUBLIC_ENV = publicEnvSchema.parse({
  NEXT_PUBLIC_APP_URL: "https://app.louez.test",
  NEXT_PUBLIC_APP_DOMAIN: "louez.test",
});

const storeDraft = (logoUrl = "") => ({
  store: { name: "Velo Club", slug: "velo-club" },
  branding: { logoUrl, primaryColor: "#E63946", theme: "light" },
  stripe: { hasPendingAccount: false },
});

const queryClient = new QueryClient({
  // A finished mutation would otherwise keep the process open for five minutes.
  defaultOptions: { mutations: { gcTime: 0 }, queries: { gcTime: 0 } },
});
let unmount: (() => void) | undefined;
beforeEach(() => {
  window.sessionStorage.clear();
  pushed.length = 0;
  resolvedTheme = "light";
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
  queryClient.clear();
});

const renderPage = () => {
  const view = mount(
    <PublicEnvProvider config={PUBLIC_ENV}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="Europe/Paris">
        <QueryClientProvider client={queryClient}>
          <OnboardingPreviewProvider>
            <BrandingClientPage draftKey={DRAFT_KEY} />
          </OnboardingPreviewProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  return view;
};

const hexInput = () => {
  const input = document.querySelector<HTMLInputElement>('input[aria-label="Hex code"]');
  assert.ok(input, "the hex code field");
  return input;
};

const themeRadio = (label: "Light" | "Dark") => {
  const radio = document.querySelector<HTMLElement>(`[role="radio"][aria-label="${label}"]`);
  assert.ok(radio, `the ${label} theme`);
  return radio;
};

const checkedTheme = () =>
  document.querySelector('[role="radio"][aria-checked="true"]')?.getAttribute("aria-label");

const addLaterButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent?.trim() === "Add later",
  );

/**
 * Lets the page work for a turn of the event loop: an answer is read from the
 * network, and React Query hands it to the page, on later turns than promises.
 */
const nextTurn = async () => {
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
  await settle();
};

const until = async (check: () => boolean, what: string) => {
  for (let round = 0; round < 20 && !check(); round += 1) await nextTurn();
  assert.ok(check(), what);
};

/** Waits for the store's saved look to reach the page. */
const storeLookArrived = async () => {
  await until(() => queryClient.isFetching() === 0, "the store's look has arrived");
  await nextTurn();
};

/** The call to `endpoint` once the page has sent it. */
const sentCall = async (calls: RpcCall[], endpoint: string) => {
  for (let round = 0; round < 10; round += 1) {
    const call = calls.find((candidate) => candidate.endpoint === endpoint);
    if (call) return call;
    await settle();
  }
  assert.fail(`${endpoint} was never sent`);
};

const pickColorAndTheme = async () => {
  typeInto(hexInput(), "2A9D8F");
  // Left, the field shows the form's color rather than the code typed.
  blur(hexInput());
  act(() => themeRadio("Dark").click());
  await settle();
};

test("the color and theme chosen before a reload win over the store and the dashboard theme", async () => {
  controlledRpc({ getDraft: storeDraft() });
  renderPage();
  await until(() => hexInput().value === "E63946", "the store's color shows");
  await pickColorAndTheme();
  assert.equal(checkedTheme(), "Dark");

  // The reload: nothing is known yet, then the store's look and the theme arrive.
  unmount?.();
  document.body.innerHTML = "";
  queryClient.clear();
  resolvedTheme = undefined;
  const calls = controlledRpc();
  renderPage();
  await settle();
  resolveTheme("light");
  (await sentCall(calls, "getDraft")).answer.resolve(storeDraft());
  await storeLookArrived();

  assert.equal(hexInput().value, "2A9D8F");
  assert.equal(checkedTheme(), "Dark");
});

test("without a draft, the store's color and the dashboard theme apply as before", async () => {
  resolvedTheme = undefined;
  const calls = controlledRpc();
  renderPage();
  await settle();
  resolveTheme("dark");
  (await sentCall(calls, "getDraft")).answer.resolve(storeDraft());
  await until(() => hexInput().value === "E63946", "the store's color shows");

  assert.equal(checkedTheme(), "Dark");
  assert.equal(window.sessionStorage.getItem(DRAFT_KEY), null);
});

test("a color picked before the store's look arrives is kept", async () => {
  const calls = controlledRpc();
  renderPage();
  await settle();
  await pickColorAndTheme();
  (await sentCall(calls, "getDraft")).answer.resolve(storeDraft());
  await storeLookArrived();

  assert.equal(hexInput().value, "2A9D8F");
  assert.equal(checkedTheme(), "Dark");
});

test("without a logo, Add later saves the look with no logo and moves on", async () => {
  const calls = controlledRpc({ getDraft: storeDraft(), updateAppearance: {} });
  renderPage();
  await settle();
  await pickColorAndTheme();
  assert.notEqual(window.sessionStorage.getItem(DRAFT_KEY), null);

  const addLater = addLaterButton();
  assert.ok(addLater, "Add later is offered");
  act(() => addLater.click());
  await settle();

  const sent = await (await sentCall(calls, "updateAppearance")).sent;
  assert.match(sent, /"mode":"dark"/);
  assert.match(sent, /"primaryColor":"#2A9D8F"/);
  assert.match(sent, /"logoUrl":null/);
  assert.equal(window.sessionStorage.getItem(DRAFT_KEY), null);
  assert.deepEqual(pushed, ["/onboarding/stripe"]);
});

test("Add later is not offered over a saved logo", async () => {
  controlledRpc({ getDraft: storeDraft("https://cdn.louez.test/logo.png") });
  renderPage();
  await until(
    () => document.querySelector('img[src="https://cdn.louez.test/logo.png"]') !== null,
    "the saved logo shows",
  );
  assert.equal(addLaterButton(), undefined);
});

test("Add later goes away once a logo is picked", async () => {
  controlledRpc({ getDraft: storeDraft() });
  renderPage();
  await settle();
  assert.ok(addLaterButton());

  const createObjectURL = mock.method(
    URL,
    "createObjectURL",
    () => "blob:https://app.louez.test/1",
  );
  const revokeObjectURL = mock.method(URL, "revokeObjectURL", () => {});
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  assert.ok(input, "the logo picker");
  const file = new window.File(["logo"], "logo.png", { type: "image/png" });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  act(() => {
    input.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event);
  });
  await settle();

  assert.equal(addLaterButton(), undefined);
  unmount?.();
  unmount = undefined;
  createObjectURL.mock.restore();
  revokeObjectURL.mock.restore();
});
