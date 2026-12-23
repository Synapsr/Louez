import "@/lib/testing/install-dom";
// Before the search, which builds the oRPC client with the `fetch` it finds.
import { rpcAnswer, setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import {
  type GooglePlaceSearchFailure,
  googlePlaceSearchErrors,
} from "@louez/api/contracts/review-booster";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { enableMockTimers, mount, tick, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// A search Google did not answer says why, each reason in its own words;
// "no results" is kept for a search Google answered with none.

const texts = messages.dashboard.settings.reviewBooster;
const SEARCH_DELAY = 300;

let GooglePlaceSearch: typeof import("./google-place-search").GooglePlaceSearch;
before(async () => {
  ({ GooglePlaceSearch } = await import("./google-place-search"));
});

let answer: () => Response | Promise<Response>;
let unmount: (() => void) | null = null;
beforeEach(() => {
  enableMockTimers();
  // The search logs the failures it shows.
  mock.method(console, "error", () => {});
  setFetchHandler(async () => answer());
});
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  mock.timers.reset();
  mock.restoreAll();
});

/** The search's answer once "Ar Mor" was typed: its alert, and all its text. */
const search = async () => {
  // No garbage collection timer: it would keep the test process alive.
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" messages={messages}>
          <GooglePlaceSearch onPlaceSelect={() => {}} />
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  const input = view.container.querySelector("input");
  assert.ok(input);
  typeInto(input, "Ar Mor");
  await tick(SEARCH_DELAY);
  return {
    alert: view.container.querySelector('[role="alert"]')?.textContent ?? null,
    text: view.container.textContent ?? "",
  };
};

const refusal = (failure: GooglePlaceSearchFailure) => () => {
  const error = googlePlaceSearchErrors[failure]();
  return new Response(JSON.stringify({ json: error.toJSON() }), {
    status: error.status,
    headers: { "content-type": "application/json" },
  });
};

test("each reason Google gave no listings is said in its own words", async () => {
  const expected: [GooglePlaceSearchFailure, string][] = [
    ["not_configured", messages.errors.googlePlacesNotConfigured],
    ["denied", messages.errors.googlePlacesDenied],
    ["quota_exceeded", messages.errors.googlePlacesQuotaExceeded],
    ["temporary", messages.errors.googlePlacesUnavailable],
  ];
  assert.equal(new Set(expected.map(([, text]) => text)).size, expected.length);
  for (const [failure, text] of expected) {
    answer = refusal(failure);
    const shown = await search();
    assert.equal(shown.alert, text, failure);
    assert.ok(!shown.text.includes(texts.noResults), failure);
    unmount?.();
    unmount = null;
  }
});

test("a search Google answered with no listing says there are none, as no error", async () => {
  answer = () => rpcAnswer({ results: [] });
  const shown = await search();
  assert.equal(shown.alert, null);
  assert.ok(shown.text.includes(texts.noResults));
});

test("a search that never reached Louez says it did not go through", async () => {
  answer = () => Promise.reject(new TypeError("Failed to fetch"));
  const shown = await search();
  assert.equal(shown.alert, texts.searchFailed);
  assert.ok(!shown.text.includes(texts.noResults));
});
