import "@/lib/testing/install-dom";
// Before the page, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import { OnboardingPreviewProvider } from "../_lib/preview-context";
import { profileDraftKey } from "../_lib/util.step-draft";

// A phone may reload the tab while its photo picker is open: the answers typed
// before come back, the user's only, until the step is saved.

const pushed: string[] = [];
mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({ push: (path: string) => pushed.push(path), refresh: () => {} }),
    usePathname: () => "/onboarding/profile",
    unstable_isUnrecognizedActionError: () => false,
  },
});
mock.module(pathToFileURL(createRequire(import.meta.url).resolve("posthog-js/react")).href, {
  namedExports: { usePostHog: () => ({ capture: () => {} }) },
});

// No photo is picked here: the upload's client only loads in a browser.
mock.module("@/hooks/use-image-upload", {
  namedExports: {
    useImageUpload: () => ({
      uploadImage: () => Promise.reject(new Error("No upload in this test")),
      deleteImage: () => Promise.resolve(),
      isUploading: false,
    }),
  },
});

let ProfileClientPage: typeof import("./profile-client-page").ProfileClientPage;
before(async () => {
  ({ ProfileClientPage } = await import("./profile-client-page"));
});

// A finished mutation would otherwise keep the process open for five minutes.
const queryClient = new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } });
let unmount: (() => void) | undefined;
beforeEach(() => {
  window.sessionStorage.clear();
  pushed.length = 0;
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

const PUBLIC_ENV = publicEnvSchema.parse({
  NEXT_PUBLIC_APP_URL: "https://app.louez.test",
  NEXT_PUBLIC_APP_DOMAIN: "louez.test",
});

const renderPage = (userId = "user-1") => {
  const view = mount(
    <PublicEnvProvider config={PUBLIC_ENV}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="Europe/Paris">
        <QueryClientProvider client={queryClient}>
          <OnboardingPreviewProvider>
            <ProfileClientPage
              initialName=""
              initialImage={null}
              initialBusinessType={null}
              initialProductCategory={null}
              initialFleetSize={null}
              avatarSeed={userId}
              draftKey={profileDraftKey(userId)}
              fromReeent={false}
            />
          </OnboardingPreviewProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  return view;
};

/** Unmounts the page and mounts it again, as a reload of the tab does. */
const reload = async (userId?: string) => {
  unmount?.();
  document.body.innerHTML = "";
  const view = renderPage(userId);
  await settle();
  return view;
};

const nameInput = () => {
  const input = document.querySelector<HTMLInputElement>('input[placeholder="John Smith"]');
  assert.ok(input, "the name field");
  return input;
};

const select = (shown: string) => {
  const trigger = [...document.querySelectorAll<HTMLElement>('[role="combobox"]')].find(
    (candidate) => candidate.textContent?.includes(shown),
  );
  assert.ok(trigger, `the select showing ${shown}`);
  return trigger;
};

const choose = async (shown: string, option: string) => {
  act(() => select(shown).click());
  await settle();
  const found = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((candidate) =>
    candidate.textContent?.includes(option),
  );
  assert.ok(found, `the option ${option}`);
  act(() => found.click());
  await settle();
};

/** Lets the page work until `check` holds, an answer read from the network included. */
const until = async (check: () => boolean, what: string) => {
  for (let round = 0; round < 20 && !check(); round += 1) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
    await settle();
  }
  assert.ok(check(), what);
};

const fillTheStep = async () => {
  typeInto(nameInput(), "Ada Lovelace");
  await choose("Select an option", "Association");
  await choose("Select a category", "Party & events");
  await choose("Select a range", "21 to 50");
};

test("the answers typed before a reload are given back", async () => {
  renderPage();
  await settle();
  await fillTheStep();

  await reload();

  assert.equal(nameInput().value, "Ada Lovelace");
  assert.ok(select("Association"));
  assert.ok(select("Party & events"));
  assert.ok(select("21 to 50"));
});

test("another account on the same browser never gets them", async () => {
  renderPage("user-1");
  await settle();
  await fillTheStep();

  await reload("user-2");

  assert.equal(nameInput().value, "");
  assert.ok(select("Select an option"));
});

test("nothing is kept until the user changes an answer", async () => {
  renderPage();
  await settle();
  assert.equal(window.sessionStorage.getItem(profileDraftKey("user-1")), null);
});

test("the step saved, its draft is gone", async () => {
  const calls = controlledRpc({ updateProfile: {} });
  const { container } = renderPage();
  await settle();
  await fillTheStep();
  assert.notEqual(window.sessionStorage.getItem(profileDraftKey("user-1")), null);

  act(() => container.querySelector("form")?.requestSubmit());
  await until(() => pushed.length > 0, "the next step opens");

  assert.deepEqual(
    calls.map((call) => call.endpoint),
    ["updateProfile"],
  );
  assert.equal(window.sessionStorage.getItem(profileDraftKey("user-1")), null);
  assert.deepEqual(pushed, ["/onboarding"]);

  await reload();
  assert.equal(nameInput().value, "");
});
