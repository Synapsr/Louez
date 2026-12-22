import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { act, type ComponentProps } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { UiLabelsProvider } from "@louez/ui";

import { mount, pointerClick, settle } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import type { AiDataConsentState } from "./util.ai-data-consent";

// In the Louez app, a feature that sends data to an AI provider waits for the
// user's consent: the chat asks in place, an action through a dialog, and the
// Menu gives or withdraws it. A browser is never asked. The procedure that
// records the answer is replaced.

const saved = mock.fn(async (_input: { feature: string; provider: string; granted: boolean }) => ({
  consents: {},
}));
mock.module("@/lib/queries/account.queries", {
  namedExports: { accountMutations: { setAiDataConsent: () => ({ mutationFn: saved }) } },
});
mock.module("next/link", {
  defaultExport: (props: ComponentProps<"a">) => <a {...props} />,
});

const words = messages.dashboard.aiDataConsent;

type Consent = Awaited<ReturnType<typeof load>>["useAiDataConsent"];
let current: ReturnType<Consent> | null = null;
let unmount = () => {};
afterEach(() => {
  unmount();
  document.body.innerHTML = "";
  saved.mock.resetCalls();
  current = null;
});

const load = async () => ({
  ...(await import("./ai-data-consent-provider")),
  ...(await import("./ai-data-consent-card")),
  ...(await import("../menu/menu-ai-data-section")),
});

const render = async (required: boolean, features: AiDataConsentState, declined = () => {}) => {
  const { AiDataConsentProvider, AiDataConsentCard, MenuAiDataSection, useAiDataConsent } =
    await load();
  const Probe = () => {
    current = useAiDataConsent();
    return null;
  };
  const view = mount(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } })}
    >
      <NextIntlClientProvider locale="en" messages={messages} timeZone="Europe/Paris">
        <UiLabelsProvider labels={{ close: messages.common.close }}>
          <AiDataConsentProvider required={required} initialFeatures={features}>
            <Probe />
            <div id="card">
              <AiDataConsentCard feature="assistant" onDecline={declined} />
            </div>
            <div id="menu">
              <MenuAiDataSection />
            </div>
          </AiDataConsentProvider>
        </UiLabelsProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  unmount = view.unmount;
  await settle();
};

const button = (root: ParentNode, label: string) => {
  const found = Array.from(root.querySelectorAll("button")).find(
    (element) => element.textContent === label,
  );
  assert.ok(found, label);
  return found;
};
const card = () => document.querySelector("#card")!;
const dialog = () => document.querySelector('[role="alertdialog"]');

test("the chat's card names the provider, and agreeing records it on the account", async () => {
  await render(true, { assistant: { provider: "anthropic", granted: false } });
  assert.ok(card().textContent?.includes(words.assistant.title));
  assert.ok(card().textContent?.includes("Anthropic (Claude)"));
  assert.equal(current?.needs("assistant"), true);

  pointerClick(button(card(), words.agree));
  await settle();
  assert.deepEqual(saved.mock.calls[0]?.arguments[0], {
    feature: "assistant",
    provider: "anthropic",
    granted: true,
  });
  assert.equal(current?.needs("assistant"), false);
});

test("the card links louez.io's privacy policy, which opens beside the consent", async () => {
  await render(true, { assistant: { provider: "google", granted: false } });
  const link = Array.from(card().querySelectorAll("a")).find(
    (element) => element.textContent === words.privacy,
  );
  assert.equal(link?.getAttribute("href"), "https://louez.io/en/legal/privacy-policy");
  assert.equal(link?.getAttribute("target"), "_blank");
});

test("« Not now » sends nothing and keeps the feature off", async () => {
  let declined = 0;
  await render(true, { assistant: { provider: "google", granted: false } }, () => declined++);
  pointerClick(button(card(), words.notNow));
  await settle();
  assert.equal(declined, 1);
  assert.equal(saved.mock.callCount(), 0);
  assert.equal(current?.needs("assistant"), true);
});

test("an action asks in a dialog, and goes on only once the user agreed", async () => {
  await render(true, { "product-images": { provider: "openai", granted: false } });
  let answer: Promise<boolean> | undefined;
  act(() => {
    answer = current?.request("product-images");
  });
  await settle();
  assert.ok(dialog()?.textContent?.includes(words.productImages.title));
  pointerClick(button(dialog()!, words.notNow));
  await settle();
  assert.equal(await answer, false);
  assert.equal(saved.mock.callCount(), 0);

  act(() => {
    answer = current?.request("product-images");
  });
  await settle();
  pointerClick(button(dialog()!, words.agree));
  await settle();
  assert.equal(await answer, true);
  assert.deepEqual(saved.mock.calls[0]?.arguments[0], {
    feature: "product-images",
    provider: "openai",
    granted: true,
  });
});

test("the Menu withdraws a consent", async () => {
  await render(true, { assistant: { provider: "openai", granted: true } });
  const menu = document.querySelector("#menu")!;
  assert.ok(menu.textContent?.includes(words.menu.title));
  const toggle = menu.querySelector<HTMLElement>('[role="switch"]');
  assert.ok(toggle);
  assert.equal(toggle.getAttribute("aria-checked"), "true");
  pointerClick(toggle);
  await settle();
  assert.deepEqual(saved.mock.calls[0]?.arguments[0], {
    feature: "assistant",
    provider: "openai",
    granted: false,
  });
  assert.equal(current?.needs("assistant"), true);
});

test("a browser is never asked", async () => {
  await render(false, { assistant: { provider: "anthropic", granted: false } });
  assert.equal(current?.needs("assistant"), false);
  assert.equal(await current?.request("assistant"), true);
  assert.equal(dialog(), null);
  assert.equal(document.querySelector("#menu")?.textContent, "");
});
