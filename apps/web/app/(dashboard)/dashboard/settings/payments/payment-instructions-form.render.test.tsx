import "@/lib/testing/install-dom";
// Before the form, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import type { PaymentInstructions } from "@louez/types";
import { toastManager } from "@louez/ui";

import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// The payment instructions a store writes: sent whole, an emptied field as nothing, and a
// link that is no https page refused in the form, before anything is sent.

mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
    usePathname: () => "/dashboard/settings/payments",
  },
});

const copy = messages.dashboard.settings.payments.instructions;

let unmount = () => {};
beforeEach(() => {
  mock.method(toastManager, "add", () => "toast");
});
afterEach(() => {
  unmount();
  mock.restoreAll();
});

const render = async (instructions: PaymentInstructions | null) => {
  const requests = controlledRpc({ updatePaymentInstructions: { instructions: {}, links: {} } });
  const { PaymentInstructionsForm } = await import("./payment-instructions-form");
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <QueryClientProvider
        // No garbage collection timer outlives the test.
        client={new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } })}
      >
        <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
          <KeyboardShortcutsProvider initialShortcuts={{}}>
            <PaymentInstructionsForm instructions={instructions} />
          </KeyboardShortcutsProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  await settle();
  return {
    text: () => view.container.textContent ?? "",
    type: async (name: "text" | "link", value: string) => {
      const field = view.container.querySelector<HTMLInputElement>(`[name="${name}"]`);
      assert.ok(field, `the ${name} field is shown`);
      typeInto(field, value);
      await settle();
    },
    /** Submits the form; resolves with what was sent, null when nothing was. */
    save: async () => {
      const form = view.container.querySelector("form");
      assert.ok(form);
      act(() => {
        form.dispatchEvent(
          new window.Event("submit", { bubbles: true, cancelable: true }) as unknown as Event,
        );
      });
      await settle();
      const sent = await requests[0]?.sent;
      return sent ? JSON.parse(sent.slice(sent.indexOf(" ") + 1)).json : null;
    },
  };
};

test("the link is saved, and an emptied text as nothing", async () => {
  const form = await render({ text: "Cash at pickup", link: null });
  await form.type("text", "  ");
  await form.type("link", " https://paypal.me/store ");
  assert.deepEqual(await form.save(), { text: null, link: "https://paypal.me/store" });
});

test("a link that is no https page is refused before it is sent", async () => {
  const form = await render(null);
  await form.type("link", "paypal.me/store");
  assert.equal(await form.save(), null);
  assert.ok(form.text().includes(copy.linkInvalid), form.text());
});
