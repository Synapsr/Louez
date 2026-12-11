import "@/lib/testing/install-dom";
import { setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { NuqsTestingAdapter, type UrlUpdateEvent } from "nuqs/adapters/testing";

import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { ReservationArchivePage } from "./reservation-archive.types";
import { archiveListInput, loadArchiveQuery } from "./util.archive-query";

// The archive's page past its last one, as a reservation restored from page 2
// leaves it: it says so and takes the user back to the first page, rather than
// claiming the archive is empty.

// A `next/link` schedules its prefetch on `self`; the search field's shortcut loads
// the product analytics, which read `location` when they load.
Object.assign(globalThis, { self: window, location: window.location });

const search = new URLSearchParams({ page: "2" });
mock.module("next/navigation", {
  namedExports: {
    useSearchParams: () => search,
    usePathname: () => "/dashboard/reservations/archive",
    useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  },
});
const loadContent = async () =>
  (await import("./reservation-archive-content")).ReservationArchiveContent;

const words = messages.dashboard.reservations.archive;

/** The archive as `reservations.list` answers it: 25 reservations, none on page 2 any more. */
const pastLastPage: ReservationArchivePage = {
  items: [],
  nextCursor: null,
  totalCount: 25,
  counts: { all: 0, pending: 0, confirmed: 0, ongoing: 0, completed: 25, cancelled: 0, quote: 0 },
  currency: "EUR",
};

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

test("a page past the last one says so and goes back to the first page", async () => {
  setFetchHandler(
    async () =>
      new Response(JSON.stringify({ json: pastLastPage }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );
  const updates: UrlUpdateEvent[] = [];
  const ReservationArchiveContent = await loadContent();
  const input = archiveListInput(loadArchiveQuery(search));
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <QueryClientProvider
          client={
            new QueryClient({
              // No garbage collection timer: it would keep the test process alive.
              defaultOptions: { queries: { retry: false, gcTime: Infinity } },
            })
          }
        >
          <KeyboardShortcutsProvider initialShortcuts={{}}>
            <NuqsTestingAdapter searchParams="?page=2" onUrlUpdate={(event) => updates.push(event)}>
              <ReservationArchiveContent
                initialInput={input}
                initialData={pastLastPage}
                years={[2030]}
                timezone="Europe/Paris"
              />
            </NuqsTestingAdapter>
          </KeyboardShortcutsProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  await settle();

  const text = mounted.container.textContent ?? "";
  assert.ok(text.includes(words.empty.pastLastPage), text);
  assert.ok(!text.includes(words.empty.title), "the archive is not said to be empty");

  const back = [...mounted.container.querySelectorAll("button")].find(
    (button) => button.textContent === words.empty.firstPage,
  );
  assert.ok(back, "the way back to the first page");
  act(() => back.click());
  await settle();
  assert.equal(updates.at(-1)?.searchParams.get("page"), null, "back on the first page");
});
