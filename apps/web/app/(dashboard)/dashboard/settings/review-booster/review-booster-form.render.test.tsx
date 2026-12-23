import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { defaultReviewBoosterSettings } from "@louez/validations";

import { mount, pointerClick, settle } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

// A listing Google no longer knows is said on the page, in place of the
// "listing linked, one step left" banner. An instance without a Google Places
// key says so, in place of a search that cannot answer.

mock.module("next/navigation", {
  namedExports: { useRouter: () => ({ refresh: () => {}, push: () => {} }) },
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

const renderForm = (
  gonePlaceId: string | null,
  { googlePlacesConfigured = true, googlePlaceId = "place_1" as string | null } = {},
) => {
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
            reviewBoosterSettings: { ...defaultReviewBoosterSettings, googlePlaceId },
          }}
          gonePlaceId={gonePlaceId}
          hasFeatureAccess
          googlePlacesConfigured={googlePlacesConfigured}
          hasAutomationAccess
          automationIsExtra={false}
          planSlug="ultra"
          storeLocale="en"
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  unmount = view.unmount;
  return view.container;
};
const textOf = (container: HTMLElement) => container.textContent ?? "";

/** Opens the "Change business" dialog: it shows in a portal, under the body. */
const openChangeDialog = async (container: HTMLElement) => {
  const change = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === texts.changePlace,
  );
  assert.ok(change);
  pointerClick(change);
  // Its scroll area measures itself once shown.
  await settle();
  const dialog = document.querySelector('[role="dialog"]');
  assert.ok(dialog, "the dialog opened");
  return dialog;
};

test("a listing Google no longer knows asks to be linked again", () => {
  const text = textOf(renderForm("place_1"));
  assert.ok(text.includes(texts.listingGone.title));
  assert.ok(text.includes(texts.listingGone.action));
  assert.ok(!text.includes(texts.intro.linkedTitle));
});

test("a listing Google knows, or one linked since, shows no alert", () => {
  for (const gonePlaceId of [null, "place_0"]) {
    const text = textOf(renderForm(gonePlaceId));
    assert.ok(!text.includes(texts.listingGone.title));
    assert.ok(text.includes(texts.intro.linkedTitle));
    unmount?.();
    unmount = null;
  }
});

test("without a listing, an instance without a Google Places key says so instead of a search", () => {
  const unconfigured = renderForm(null, { googlePlacesConfigured: false, googlePlaceId: null });
  assert.ok(textOf(unconfigured).includes(texts.connect.title));
  assert.ok(textOf(unconfigured).includes(messages.errors.googlePlacesNotConfigured));
  assert.equal(unconfigured.querySelector("input"), null, "no search field");
  unmount?.();
  unmount = null;

  const configured = renderForm(null, { googlePlaceId: null });
  assert.ok(configured.querySelector("input"), "the search field");
  assert.ok(!textOf(configured).includes(messages.errors.googlePlacesNotConfigured));
});

test("a linked listing keeps its settings, and its dialog says why no other can be searched", async () => {
  const container = renderForm(null, { googlePlacesConfigured: false });
  const text = textOf(container);
  assert.ok(text.includes(texts.displayOnStorefront));
  assert.ok(text.includes(texts.customizeTemplate));

  const dialog = await openChangeDialog(container);
  assert.ok((dialog.textContent ?? "").includes(messages.errors.googlePlacesNotConfigured));
  assert.ok(!(dialog.textContent ?? "").includes(texts.intro.searchHelp));
  assert.equal(dialog.querySelector("input"), null, "no search field");
  assert.ok(
    (dialog.textContent ?? "").includes(texts.changeDialog.unlink),
    "unlinking still works",
  );
});

test("a linked listing's dialog searches when the instance has a key", async () => {
  const dialog = await openChangeDialog(renderForm(null));
  assert.ok((dialog.textContent ?? "").includes(texts.intro.searchHelp));
  assert.ok(dialog.querySelector("input"), "the search field");
});
