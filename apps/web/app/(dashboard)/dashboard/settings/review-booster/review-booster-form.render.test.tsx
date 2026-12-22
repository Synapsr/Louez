import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { defaultReviewBoosterSettings } from "@louez/validations";

import { mount } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

// A listing Google no longer knows is said on the page, in place of the
// "listing linked, one step left" banner.

mock.module("next/navigation", {
  namedExports: { useRouter: () => ({ refresh: () => {}, push: () => {} }) },
});
mock.module("@/app/(dashboard)/dashboard/settings/review-booster/actions", {
  namedExports: {
    updateReviewBoosterSettings: async () => ({}),
    updateReviewBoosterTemplate: async () => ({}),
    searchGooglePlaces: async () => ({ results: [] }),
    fetchGooglePlaceDetails: async () => ({ details: null }),
  },
});

const texts = messages.dashboard.settings.reviewBooster;

let ReviewBoosterForm: typeof import("./review-booster-form").ReviewBoosterForm;
before(async () => {
  ({ ReviewBoosterForm } = await import("./review-booster-form"));
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const renderForm = (gonePlaceId: string | null): string => {
  // No garbage collection timer: it would keep the test process alive.
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const view = mount(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <ReviewBoosterForm
          store={{
            id: "store_1",
            slug: "ar-mor",
            name: "Ar Mor",
            reviewBoosterSettings: { ...defaultReviewBoosterSettings, googlePlaceId: "place_1" },
          }}
          gonePlaceId={gonePlaceId}
          hasFeatureAccess
          hasAutomationAccess
          automationIsExtra={false}
          planSlug="ultra"
          storeLocale="en"
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  unmount = view.unmount;
  return view.container.textContent ?? "";
};

test("a listing Google no longer knows asks to be linked again", () => {
  const text = renderForm("place_1");
  assert.ok(text.includes(texts.listingGone.title));
  assert.ok(text.includes(texts.listingGone.action));
  assert.ok(!text.includes(texts.intro.linkedTitle));
});

test("a listing Google knows, or one linked since, shows no alert", () => {
  for (const gonePlaceId of [null, "place_0"]) {
    const text = renderForm(gonePlaceId);
    assert.ok(!text.includes(texts.listingGone.title));
    assert.ok(text.includes(texts.intro.linkedTitle));
    unmount?.();
    unmount = null;
  }
});
