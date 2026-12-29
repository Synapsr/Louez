import "@/lib/testing/install-dom";
// Before the page, which builds the oRPC client with the `fetch` it finds.
import { type RpcCall, controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, afterEach, before, beforeEach, mock, test } from "node:test";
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
// A picked logo shows through a local URL, which the test browser cannot make.
const objectUrls = [
  mock.method(URL, "createObjectURL", () => "blob:https://app.louez.test/1"),
  mock.method(URL, "revokeObjectURL", () => {}),
];
before(async () => {
  ({ BrandingClientPage } = await import("./branding-client-page"));
});
after(() => {
  for (const method of objectUrls) method.mock.restore();
});

const STORE_ID = "store-1";
const STORE_SLUG = "velo-club";
const DRAFT_KEY = brandingDraftKey("user-1", STORE_ID);
const SAVED_LOGO = "https://cdn.louez.test/logo.png";
const PUBLIC_ENV = publicEnvSchema.parse({
  NEXT_PUBLIC_APP_URL: "https://app.louez.test",
  NEXT_PUBLIC_APP_DOMAIN: "louez.test",
});

const storeDraft = (logoUrl = "", slug = STORE_SLUG) => ({
  store: { name: "Velo Club", slug },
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
            <BrandingClientPage storeId={STORE_ID} storeSlug={STORE_SLUG} draftKey={DRAFT_KEY} />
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

const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) => candidate.textContent?.trim() === name,
  );

const addLaterButton = () => button("Add later");

const savedLogoShows = () => document.querySelector(`img[src="${SAVED_LOGO}"]`) !== null;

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

/** Waits for the store's saved look, or its failure, to reach the page. */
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

/** Opens the page with the store's look still on its way. */
const openPage = async () => {
  const calls = controlledRpc();
  renderPage();
  await settle();
  return calls;
};

/** Opens the page and waits for the store's look. */
const openPageWithLook = async (look = storeDraft()) => {
  const calls = await openPage();
  (await sentCall(calls, "getDraft")).answer.resolve(look);
  await storeLookArrived();
  return calls;
};

/** Unmounts the page as a reload of the tab does, with nothing known yet. */
const reload = () => {
  unmount?.();
  document.body.innerHTML = "";
  queryClient.clear();
  resolvedTheme = undefined;
};

const pickColor = () => {
  typeInto(hexInput(), "2A9D8F");
  // Left, the field shows the form's color rather than the code typed.
  blur(hexInput());
};

const pickDarkTheme = async () => {
  act(() => themeRadio("Dark").click());
  await settle();
};

const pickLogoFile = async () => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  assert.ok(input, "the logo picker");
  const file = new window.File(["logo"], "logo.png", { type: "image/png" });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  act(() => {
    input.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event);
  });
  await settle();
};

test("the color and theme chosen before a reload win over the store and the dashboard theme", async () => {
  await openPageWithLook();
  assert.equal(hexInput().value, "E63946");
  pickColor();
  await pickDarkTheme();

  reload();
  const calls = await openPage();
  resolveTheme("light");
  (await sentCall(calls, "getDraft")).answer.resolve(storeDraft());
  await storeLookArrived();

  assert.equal(hexInput().value, "2A9D8F");
  assert.equal(checkedTheme(), "Dark");
});

test("a theme picked alone before the store's look arrives leaves the store's color", async () => {
  await openPage();
  await pickDarkTheme();

  reload();
  const calls = await openPage();
  resolveTheme("light");
  (await sentCall(calls, "getDraft")).answer.resolve(storeDraft());
  await storeLookArrived();

  assert.equal(hexInput().value, "E63946");
  assert.equal(checkedTheme(), "Dark");
});

test("a color picked alone before the dashboard theme is known leaves that theme", async () => {
  resolvedTheme = undefined;
  await openPageWithLook();
  pickColor();
  await settle();

  reload();
  await openPageWithLook();
  resolveTheme("dark");
  await settle();

  assert.equal(hexInput().value, "2A9D8F");
  assert.equal(checkedTheme(), "Dark");
});

test("without a draft, the store's color and the dashboard theme apply as before", async () => {
  resolvedTheme = undefined;
  const calls = await openPage();
  resolveTheme("dark");
  (await sentCall(calls, "getDraft")).answer.resolve(storeDraft());
  await storeLookArrived();

  assert.equal(hexInput().value, "E63946");
  assert.equal(checkedTheme(), "Dark");
  assert.equal(window.sessionStorage.getItem(DRAFT_KEY), null);
});

test("a color picked before the store's look arrives is kept", async () => {
  const calls = await openPage();
  pickColor();
  await pickDarkTheme();
  (await sentCall(calls, "getDraft")).answer.resolve(storeDraft());
  await storeLookArrived();

  assert.equal(hexInput().value, "2A9D8F");
  assert.equal(checkedTheme(), "Dark");
});

test("another store's look, from a session switched in another tab, is never shown", async () => {
  await openPageWithLook(storeDraft(SAVED_LOGO, "other-store"));

  assert.equal(hexInput().value, "111111");
  assert.equal(savedLogoShows(), false);
  assert.ok(!addLaterButton(), "Add later is not offered");
});

test("Add later saves the color and theme, sends no logo, and moves on", async () => {
  const calls = await openPageWithLook();
  pickColor();
  await pickDarkTheme();
  assert.notEqual(window.sessionStorage.getItem(DRAFT_KEY), null);

  const addLater = addLaterButton();
  assert.ok(addLater, "Add later is offered");
  act(() => addLater.click());
  const save = await sentCall(calls, "updateAppearance");
  const sent = await save.sent;
  assert.match(sent, /"mode":"dark"/);
  assert.match(sent, /"primaryColor":"#2A9D8F"/);
  assert.doesNotMatch(sent, /logoUrl/);
  save.answer.resolve({});
  await until(() => pushed.length > 0, "the payment step opens");

  assert.equal(window.sessionStorage.getItem(DRAFT_KEY), null);
  assert.deepEqual(pushed, ["/onboarding/stripe"]);
});

test("Add later saves once, however often it is pressed", async () => {
  const calls = await openPageWithLook();
  const addLater = addLaterButton();
  assert.ok(addLater, "Add later is offered");
  act(() => addLater.click());
  act(() => addLater.click());
  await sentCall(calls, "updateAppearance");
  act(() => addLater.click());
  await nextTurn();

  assert.equal(calls.filter((call) => call.endpoint === "updateAppearance").length, 1);
  assert.equal(addLater.disabled, true);
});

test("Add later waits for the store's look, and is never offered if it fails", async () => {
  const calls = await openPage();
  assert.ok(!addLaterButton(), "Add later is not offered");

  (await sentCall(calls, "getDraft")).answer.reject(new Error("Network down"));
  await storeLookArrived();
  assert.ok(!addLaterButton(), "Add later is not offered");
  assert.equal(
    calls.some((call) => call.endpoint === "updateAppearance"),
    false,
  );
});

test("a look kept in the cache from an earlier visit is not trusted until read again", async () => {
  await openPageWithLook();
  // Back to the step: the earlier answer is still cached while it is read again.
  unmount?.();
  document.body.innerHTML = "";
  await openPage();

  assert.ok(!addLaterButton(), "Add later is not offered");
  assert.equal(hexInput().value, "111111");
});

test("Next, once the store's look is shown, saves the logo as set", async () => {
  const calls = await openPageWithLook(storeDraft(SAVED_LOGO));
  const next = button("Next");
  assert.ok(next, "the Next button");
  act(() => next.click());
  const sent = await (await sentCall(calls, "updateAppearance")).sent;
  assert.match(sent, new RegExp(`"logoUrl":"${SAVED_LOGO}"`));
});

test("Next without the store's look never removes its logo", async () => {
  const calls = await openPage();
  (await sentCall(calls, "getDraft")).answer.reject(new Error("Network down"));
  await storeLookArrived();

  const next = button("Next");
  assert.ok(next, "the Next button");
  act(() => next.click());
  const sent = await (await sentCall(calls, "updateAppearance")).sent;
  assert.doesNotMatch(sent, /logoUrl/);
});

test("Add later is not offered over a saved logo", async () => {
  await openPageWithLook(storeDraft(SAVED_LOGO));
  assert.ok(savedLogoShows(), "the saved logo shows");
  assert.ok(!addLaterButton(), "Add later is not offered");
});

test("Add later goes away once a logo is picked", async () => {
  await openPageWithLook();
  assert.ok(addLaterButton());

  await pickLogoFile();
  assert.ok(!addLaterButton(), "Add later is not offered");
});

test("a saved logo taken off stays off after a reload, until another is picked", async () => {
  await openPageWithLook(storeDraft(SAVED_LOGO));
  const remove = button("Remove");
  assert.ok(remove, "the logo can be taken off");
  act(() => remove.click());
  await settle();

  reload();
  await openPageWithLook(storeDraft(SAVED_LOGO));
  assert.equal(savedLogoShows(), false);
  // The store still has its logo: leaving it for later must not remove it.
  assert.ok(!addLaterButton(), "Add later is not offered");

  // A file picked instead does not outlive the reload: the store's logo comes back.
  await pickLogoFile();
  reload();
  await openPageWithLook(storeDraft(SAVED_LOGO));
  assert.ok(savedLogoShows(), "the saved logo shows again");
});
