import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, before, mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { mount } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

// The store's country starts the number it links by hand, even when the
// number search does not cover that country and starts on another one.

mock.module("next/navigation", {
  namedExports: { useRouter: () => ({ refresh: () => {} }) },
});
// Analytics are not sent: posthog's React entry is a directory the loader resolves
// through CommonJS, so it is mocked at the file it resolves to.
mock.module(pathToFileURL(createRequire(import.meta.url).resolve("posthog-js/react")).href, {
  namedExports: { usePostHog: () => ({ capture: () => {} }) },
});
// The credits top-up reaches the auth server: out of this test.
mock.module("@/components/dashboard/ai-credits-topup-host", {
  namedExports: { openAiCreditsTopup: () => {} },
});
mock.module("./voice-provisioning-actions", {
  namedExports: {
    linkVoiceNumber: async () => ({}),
    provisionVoiceNumber: async () => ({}),
    releaseVoiceNumber: async () => ({}),
    searchVoiceNumbers: async () => ({ numbers: [] }),
  },
});

let VoiceNumberProvisioning: typeof import("./voice-number-provisioning").VoiceNumberProvisioning;
before(async () => {
  ({ VoiceNumberProvisioning } = await import("./voice-number-provisioning"));
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

test("a store in India links its own number starting on +91", () => {
  // No garbage collection timer: it would keep the test process alive.
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const view = mount(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <KeyboardShortcutsProvider initialShortcuts={{}}>
          <VoiceNumberProvisioning
            webhookUrl="https://app.louez.test/api/voice/incoming"
            defaultCountry="IN"
            disabled
            numberRentalCredits={null}
            voiceCreditsPerMinute={null}
            hasRentalFunds
          />
        </KeyboardShortcutsProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  unmount = view.unmount;

  // The radio of the "link my own number" choice card.
  const advanced = [...view.container.querySelectorAll("[data-slot=radio-card]")]
    .find((card) =>
      card.textContent?.includes(messages.dashboard.settings.aiVoiceAgent.number.advanced),
    )
    ?.querySelector("[role=radio]") as unknown as HTMLButtonElement | undefined;
  assert.ok(advanced, "the manual link is offered");
  act(() => advanced.click());

  const manualNumber = view.container.querySelector(
    "#voice-manual-number",
  ) as unknown as HTMLInputElement;
  assert.equal(manualNumber.value, "+91");
});
