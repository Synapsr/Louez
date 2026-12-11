import "@/lib/testing/install-dom";
import { setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { toastManager } from "@louez/ui";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { ReservationArchiveBlocker } from "@louez/api/contracts/reservation-archive";

import { ReservationArchivedBanner } from "./reservation-archived-banner";

// The reservation page's archive: the header's menu offers it for a closed
// reservation, and its dialog archives it, or says why and keeps the button
// disabled while money about it is open; once archived, the banner says since
// when, and restores it for a member who may write.

// A `next/link` schedules its prefetch on `self`; the header's product analytics
// read `location` when they load.
Object.assign(globalThis, { self: window, location: window.location });

mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
    useSearchParams: () => new URLSearchParams(),
  },
});
// Server actions, which a test does not reach.
mock.module("../actions", {
  namedExports: { generateAccessUrl: async () => ({ url: "https://shop.test/access" }) },
});
const loadHeader = async () => (await import("./reservation-header")).ReservationHeader;

const words = messages.dashboard.reservations.archive;
const RESERVATION = "res_archive_controls";

const answer = (data: unknown) =>
  new Response(JSON.stringify({ json: data }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
const refusal = (i18nKey: string) =>
  new Response(
    JSON.stringify({
      json: {
        defined: false,
        code: "CONFLICT",
        status: 409,
        message: "English for agents",
        data: { code: "RESERVATION_NOT_ARCHIVABLE", retryable: false, i18nKey },
      },
    }),
    { status: 409, headers: { "content-type": "application/json" } },
  );

/** Each procedure the controls called, by its name, with what it sent. */
let calls: Array<{ endpoint: string; body: string }>;
let archiveAnswer: () => Response;
let toasts: Array<{ title?: unknown; type?: unknown }>;

beforeEach(() => {
  calls = [];
  archiveAnswer = () =>
    answer({
      id: RESERVATION,
      number: "2030-0042",
      status: "completed",
      archivedAt: "2030-07-01T10:00:00.000Z",
      changed: true,
      links: { dashboard: "https://app.louez.test/dashboard/reservations/res_archive_controls" },
    });
  setFetchHandler(async (request) => {
    const endpoint = new URL(request.url).pathname.split("/").at(-1) ?? "";
    calls.push({ endpoint, body: await request.text() });
    if (endpoint === "archive") return archiveAnswer();
    if (endpoint === "restore") {
      return answer({
        id: RESERVATION,
        number: "2030-0042",
        status: "completed",
        archivedAt: null,
        changed: true,
        links: { dashboard: "https://app.louez.test/dashboard/reservations/res_archive_controls" },
      });
    }
    return answer(null);
  });
  toasts = [];
  mock.method(toastManager, "add", (toast: { title?: unknown; type?: unknown }) => {
    toasts.push(toast);
    return "toast";
  });
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  mock.restoreAll();
});

// No garbage collection timer: it would keep the test process alive.
const queryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });

const render = (node: ReactNode) => {
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <QueryClientProvider client={queryClient()}>{node}</QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  return mounted.container;
};

const text = (container: HTMLElement) => container.textContent?.replace(/\s+/g, " ") ?? "";
const buttonNamed = (container: HTMLElement, name: string) => {
  const button = [...container.querySelectorAll("button")].find((candidate) =>
    candidate.textContent?.includes(name),
  );
  assert.ok(button, `the "${name}" button`);
  return button;
};

const renderHeader = async (archiveBlockers?: readonly ReservationArchiveBlocker[]) => {
  const ReservationHeader = await loadHeader();
  return render(
    <ReservationHeader
      reservationId={RESERVATION}
      reservationNumber="2030-0042"
      status="completed"
      createdAt={new Date("2030-06-01T10:00:00.000Z")}
      startDate={new Date("2030-06-10T10:00:00.000Z")}
      endDate={new Date("2030-06-12T10:00:00.000Z")}
      customer={{ id: "cus_1", firstName: "Ada", lastName: "Lovelace", email: "ada@shop.test" }}
      storeSlug="shop"
      rentalAmount={100}
      rentalPaid={100}
      depositAmount={0}
      depositCollected={0}
      depositReturned={0}
      totalAmount={100}
      archiveBlockers={archiveBlockers}
    />,
  );
};

/** Opens the header's "•••" menu; it and the dialogs it opens show in the page's body. */
const openMenu = async (container: HTMLElement) => {
  act(() => buttonNamed(container, messages.common.actions).click());
  await settle();
};
const menuItemNamed = (name: string) =>
  [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
    item.textContent?.includes(name),
  );
const openArchiveDialog = async (container: HTMLElement) => {
  await openMenu(container);
  const item = menuItemNamed(words.action);
  assert.ok(item, "the menu's archive entry");
  act(() => item.click());
  await settle();
  const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]');
  assert.ok(dialog, "the archive dialog");
  return dialog;
};

test("the menu offers no archive when the reservation may not be archived", async () => {
  const container = await renderHeader();
  await openMenu(container);
  assert.ok(menuItemNamed(messages.dashboard.reservations.preparationSheet.open), "the menu is open");
  assert.equal(menuItemNamed(words.action), undefined);
});

test("a closed reservation with nothing open is archived from the menu's dialog", async () => {
  const container = await renderHeader([]);
  const dialog = await openArchiveDialog(container);
  assert.ok(text(dialog).includes(words.dialog.title));
  assert.ok(text(dialog).includes(words.dialog.description));
  assert.equal(text(dialog).includes(words.dialog.blockedTitle), false);
  const button = buttonNamed(dialog, words.action);
  assert.equal(button.disabled, false);

  act(() => button.click());
  await settle();

  const archive = calls.find((call) => call.endpoint === "archive");
  assert.ok(archive, "the archive procedure is called");
  assert.ok(archive.body.includes(RESERVATION));
  assert.deepEqual(toasts, [{ title: words.archived, type: "success" }]);
  assert.equal(document.body.querySelector('[role="dialog"]'), null, "the dialog closes");
});

test("money still open keeps the dialog's button disabled, and each reason is said", async () => {
  const container = await renderHeader(["balance_due", "deposit_held", "refund_pending"]);
  const dialog = await openArchiveDialog(container);
  const button = buttonNamed(dialog, words.action);
  assert.equal(button.disabled, true);
  const shown = text(dialog);
  assert.ok(shown.includes(words.dialog.blockedTitle));
  for (const key of [
    "reservationArchiveBalanceDue",
    "reservationArchiveDepositHeld",
    "reservationArchiveRefundPending",
  ] as const) {
    assert.ok(shown.includes(messages.errors[key]), key);
  }
  act(() => button.click());
  await settle();
  assert.equal(
    calls.some((call) => call.endpoint === "archive"),
    false,
    "a disabled button asks nothing",
  );
});

test("a refusal of the server is said in the dashboard's words", async () => {
  archiveAnswer = () => refusal("errors.reservationArchiveRefundPending");
  const container = await renderHeader([]);
  const dialog = await openArchiveDialog(container);
  act(() => buttonNamed(dialog, words.action).click());
  await settle();
  assert.deepEqual(toasts, [
    { title: messages.errors.reservationArchiveRefundPending, type: "error" },
  ]);
});

test("the archived banner says since when, and restores the reservation", async () => {
  const container = render(
    <ReservationArchivedBanner
      reservationId={RESERVATION}
      archivedAt="2030-07-01T10:00:00.000Z"
      storeTimezone="Europe/Paris"
      canRestore
    />,
  );
  const shown = text(container);
  assert.ok(/1 July 2030|July 1, 2030/.test(shown), shown);
  assert.ok(shown.includes(words.banner.description));
  const archiveLink = container.querySelector<HTMLAnchorElement>(
    'a[href="/dashboard/reservations/archive"]',
  );
  assert.equal(archiveLink?.textContent, words.banner.openArchive);

  act(() => buttonNamed(container, words.restore).click());
  await settle();
  assert.ok(calls.some((call) => call.endpoint === "restore" && call.body.includes(RESERVATION)));
  assert.deepEqual(toasts, [{ title: words.restored, type: "success" }]);
});

test("a member who may not write reads the banner without the restore button", () => {
  const container = render(
    <ReservationArchivedBanner
      reservationId={RESERVATION}
      archivedAt="2030-07-01T10:00:00.000Z"
      canRestore={false}
    />,
  );
  assert.ok(text(container).includes(words.banner.description));
  assert.equal(
    [...container.querySelectorAll("button")].some((button) =>
      button.textContent?.includes(words.restore),
    ),
    false,
  );
});
