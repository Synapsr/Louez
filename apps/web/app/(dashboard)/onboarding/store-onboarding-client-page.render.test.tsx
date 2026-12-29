import "@/lib/testing/install-dom";
// Before the page, which builds the oRPC client with the `fetch` it finds.
import { setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { toastManager } from "@louez/ui";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { deferred, mount, pointerClick, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import { OnboardingPreviewProvider, useOnboardingPreview } from "./_lib/preview-context";

// The store step when the web address is another store's: the refusal says
// so under the field, offers the free addresses the server found, one tap
// each, and a way to sign in to another account. Editing the address puts it
// all away. What PostHog records of a refusal is its cause, never what the
// user typed.

const copy = messages.onboarding.store;

const captured: Array<{ event: string; properties: Record<string, unknown> }> = [];
const toasts: string[] = [];
type SignOutResult = { error: { message: string } | null };
let signOuts = 0;
let answerSignOut: () => Promise<SignOutResult> = async () => ({ error: null });

mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
    usePathname: () => "/onboarding",
    unstable_isUnrecognizedActionError: () => false,
  },
});
mock.module(pathToFileURL(createRequire(import.meta.url).resolve("posthog-js/react")).href, {
  namedExports: {
    usePostHog: () => ({
      capture: (event: string, properties: Record<string, unknown>) =>
        captured.push({ event, properties }),
    }),
  },
});
mock.module("@/lib/sign-out/sign-out", {
  namedExports: {
    signOutToLogin: () => {
      signOuts += 1;
      return answerSignOut();
    },
  },
});
// What the step shows beside the form, not under test here.
mock.module("@/components/agent-connections/agent-assistant-card", {
  namedExports: { AgentAssistantCard: () => null },
});
mock.module("@/components/ui/address-input", {
  namedExports: { AddressInput: () => null },
});

let StoreOnboardingClientPage: typeof import("./store-onboarding-client-page").StoreOnboardingClientPage;
before(async () => {
  ({ StoreOnboardingClientPage } = await import("./store-onboarding-client-page"));
});

/** The store step's save, refused with `data`, once `answered` resolves. */
const refuse = (message: string, data: object, answered: Promise<void> = Promise.resolve()) => {
  const sent: string[] = [];
  setFetchHandler(async (request) => {
    sent.push(new URL(request.url).pathname.split("/").at(-1) ?? "");
    await answered;
    return Response.json(
      { json: { defined: false, code: "CONFLICT", status: 409, message, data } },
      { status: 409 },
    );
  });
  return sent;
};

/** The address is another store's. */
const refuseSlug = (suggestions: unknown[], answered?: Promise<void>) =>
  refuse(
    'The web address "brest-surf" is taken.',
    {
      code: "STORE_SLUG_TAKEN",
      i18nKey: "errors.slugTaken",
      details: { slug: "brest-surf", suggestions },
    },
    answered,
  );

/** Waits for what React Query tells in a later task. */
const waitFor = async (isReady: () => boolean) => {
  for (let attempt = 0; attempt < 50 && !isReady(); attempt++) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
  assert.ok(isReady());
};

let preview = { slug: "" };
const PreviewProbe = () => {
  preview = useOnboardingPreview().preview;
  return null;
};

let unmount = () => {};
beforeEach(() => {
  captured.length = 0;
  toasts.length = 0;
  signOuts = 0;
  answerSignOut = async () => ({ error: null });
  mock.method(toastManager, "add", (toast: { title?: unknown }) => {
    toasts.push(String(toast.title));
    return "toast";
  });
});
afterEach(() => {
  unmount();
  document.body.innerHTML = "";
  mock.restoreAll();
});

const render = async () => {
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <QueryClientProvider
        client={
          new QueryClient({
            defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } },
          })
        }
      >
        <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
          <OnboardingPreviewProvider>
            <PreviewProbe />
            <StoreOnboardingClientPage
              stores={[]}
              currentStoreId={null}
              editingStoreId={null}
              initialCountry="FR"
              requestCountry={null}
              shouldDetectCountry={false}
              accountEmail="owner@louez.test"
              mcpEndpoint={{ mcpUrl: "https://app.louez.test/api/mcp", oauthAvailable: true }}
            />
          </OnboardingPreviewProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  await settle();

  const input = (name: string) => {
    const found = view.container.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    assert.ok(found, `the ${name} field`);
    return found;
  };
  const buttonNamed = (name: string) =>
    [...view.container.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => (button.getAttribute("aria-label") ?? button.textContent?.trim()) === name,
    );
  const suggestions = () =>
    [...view.container.querySelectorAll<HTMLElement>('[data-slot="chip"]')].map(
      (chip) => chip.textContent,
    );
  const text = () => view.container.textContent ?? "";
  const submit = async () => {
    const form = view.container.querySelector("form");
    assert.ok(form);
    await act(async () => {
      form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    });
    await settle();
  };
  const fill = () => {
    typeInto(input("name"), "Brest Surf");
    typeInto(input("email"), "hello@brest-surf.test");
  };
  const fillAndSubmit = async (sent: string[]) => {
    fill();
    await submit();
    assert.deepEqual(sent, ["updateOnboardingInfo"], "the step saved the store");
  };
  return { input, buttonNamed, suggestions, text, fill, submit, fillAndSubmit };
};

test("nothing is offered before the address is refused", async () => {
  const view = await render();
  assert.deepEqual(view.suggestions(), []);
  assert.equal(view.buttonNamed(copy.switchAccount), undefined);
  assert.ok(!view.text().includes(copy.slugTakenYours));
});

test("a taken address offers the free ones and another account, and is recorded by its key", async () => {
  const view = await render();
  await view.fillAndSubmit(refuseSlug(["brest-surf-2", "brest-surf-3"]));

  assert.ok(view.text().includes(messages.errors.slugTaken));
  assert.deepEqual(view.suggestions(), ["brest-surf-2", "brest-surf-3"]);
  assert.ok(view.text().includes(copy.slugTakenYours));
  // Recorded by its cause, with nothing the user typed.
  assert.deepEqual(
    captured.map(({ event, properties }) => [event, properties.error_key, properties.step]),
    [["onboarding_error_shown", "errors.slugTaken", "store"]],
  );
  assert.ok(!JSON.stringify(captured).includes("brest-surf"));

  // Switching account signs out, and says nothing of who holds the address.
  const switchAccount = view.buttonNamed(copy.switchAccount);
  assert.ok(switchAccount);
  pointerClick(switchAccount);
  await settle();
  assert.equal(signOuts, 1);
});

test("a suggestion fills the address, the preview follows, and the refusal goes", async () => {
  const view = await render();
  await view.fillAndSubmit(refuseSlug(["brest-surf-2", "brest-surf-3"]));

  const chip = [...document.querySelectorAll<HTMLButtonElement>('button[data-slot="chip"]')].find(
    (button) => button.textContent === "brest-surf-3",
  );
  assert.ok(chip);
  pointerClick(chip);
  await settle();

  assert.equal(view.input("slug").value, "brest-surf-3");
  assert.equal(preview.slug, "brest-surf-3");
  assert.ok(!view.text().includes(messages.errors.slugTaken));
  assert.deepEqual(view.suggestions(), []);
  assert.equal(view.buttonNamed(copy.switchAccount), undefined);

  // The address chosen is kept when the name changes afterwards.
  typeInto(view.input("name"), "Brest Surf Club");
  await settle();
  assert.equal(view.input("slug").value, "brest-surf-3");
});

test("editing the address, or the name it follows, puts the refusal away", async () => {
  for (const edit of [
    (view: Awaited<ReturnType<typeof render>>) => typeInto(view.input("slug"), "brest-surf-club"),
    (view: Awaited<ReturnType<typeof render>>) => typeInto(view.input("name"), "Brest Surf Club"),
  ]) {
    const view = await render();
    await view.fillAndSubmit(refuseSlug(["brest-surf-2"]));
    assert.deepEqual(view.suggestions(), ["brest-surf-2"]);

    edit(view);
    await settle();
    assert.equal(view.input("slug").value, "brest-surf-club");
    assert.ok(!view.text().includes(messages.errors.slugTaken));
    assert.deepEqual(view.suggestions(), []);
    assert.equal(view.buttonNamed(copy.switchAccount), undefined);
    unmount();
  }
});

test("without free addresses, the refusal still offers another account", async () => {
  const view = await render();
  await view.fillAndSubmit(refuseSlug([]));
  assert.ok(view.text().includes(messages.errors.slugTaken));
  assert.deepEqual(view.suggestions(), []);
  assert.ok(view.buttonNamed(copy.switchAccount));
});

test("only valid addresses are offered, as the server sent them", async () => {
  const view = await render();
  await view.fillAndSubmit(refuseSlug(["Brest-Surf", "admin", 42, "brest-surf-2", "brest-surf-2"]));
  assert.deepEqual(view.suggestions(), ["brest-surf-2"]);
});

test("the suggested address puts the refusal away", async () => {
  const view = await render();
  view.fill();
  typeInto(view.input("slug"), "brest-surf-club");
  const refused = refuseSlug(["brest-surf-club-2"]);
  await view.submit();
  assert.deepEqual(refused, ["updateOnboardingInfo"]);
  assert.deepEqual(view.suggestions(), ["brest-surf-club-2"]);

  const reset = view.buttonNamed(copy.resetSlug);
  assert.ok(reset);
  pointerClick(reset);
  await settle();
  assert.equal(view.input("slug").value, "brest-surf");
  assert.ok(!view.text().includes(messages.errors.slugTaken));
  assert.deepEqual(view.suggestions(), []);
  assert.equal(view.buttonNamed(copy.switchAccount), undefined);
});

test("a refusal of an address changed while the save ran is recorded, not shown", async () => {
  const view = await render();
  const answer = deferred<void>();
  view.fill();
  const sent = refuseSlug(["brest-surf-2"], answer.promise);
  await view.submit();
  assert.deepEqual(sent, ["updateOnboardingInfo"]);

  typeInto(view.input("slug"), "brest-surf-club");
  answer.resolve();
  await settle();

  assert.equal(view.input("slug").value, "brest-surf-club");
  assert.ok(!view.text().includes(messages.errors.slugTaken));
  assert.deepEqual(view.suggestions(), []);
  assert.equal(view.buttonNamed(copy.switchAccount), undefined);
  assert.deepEqual(
    captured.map(({ properties }) => properties.error_key),
    ["errors.slugTaken"],
  );
});

test("switching account runs once while it is pending, and says when it fails", async () => {
  const view = await render();
  await view.fillAndSubmit(refuseSlug(["brest-surf-2"]));

  const signedOut = deferred<SignOutResult>();
  answerSignOut = () => signedOut.promise;
  const switchAccount = view.buttonNamed(copy.switchAccount);
  assert.ok(switchAccount);
  pointerClick(switchAccount);
  await waitFor(() => view.buttonNamed(copy.switchAccount)?.disabled === true);
  pointerClick(switchAccount);
  await settle();
  assert.equal(signOuts, 1, "one sign-out for two clicks");

  signedOut.resolve({ error: { message: "Network error" } });
  await settle();
  assert.deepEqual(toasts, [messages.errors.logoutError]);
  // React Query tells the button in a later task than its toast.
  await waitFor(() => view.buttonNamed(copy.switchAccount)?.disabled === false);
});

test("a code on no list reaches PostHog as oRPC's code only", async () => {
  const view = await render();
  await view.fillAndSubmit(refuse("Claire Dupont could not be saved.", { code: "CLAIRE_DUPONT" }));
  assert.deepEqual(
    captured.map(({ properties }) => properties.error_key),
    ["orpc.CONFLICT"],
  );
  assert.ok(!/claire|dupont|brest/i.test(JSON.stringify(captured)));
  assert.deepEqual(toasts, ["Claire Dupont could not be saved."]);
});
