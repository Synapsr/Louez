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

import { ReservationArchiveCard } from "./reservation-archive-card";
import { ReservationArchivedBanner } from "./reservation-archived-banner";

// The reservation page's archive: its card archives a closed reservation, or
// stays disabled and says why while money about it is open; once archived, the
// banner says since when, and restores it for a member who may write.

// A `next/link` schedules its prefetch on `self`.
Object.assign(globalThis, { self: window });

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

test("a closed reservation with nothing open is archived from its card", async () => {
  const container = render(<ReservationArchiveCard reservationId={RESERVATION} blockers={[]} />);
  assert.ok(text(container).includes(words.card.description));
  const button = buttonNamed(container, words.card.action);
  assert.equal(button.disabled, false);

  act(() => button.click());
  await settle();

  const archive = calls.find((call) => call.endpoint === "archive");
  assert.ok(archive, "the archive procedure is called");
  assert.ok(archive.body.includes(RESERVATION));
  assert.deepEqual(toasts, [{ title: words.archived, type: "success" }]);
});

test("money still open keeps the button disabled, and each reason is said", () => {
  const container = render(
    <ReservationArchiveCard
      reservationId={RESERVATION}
      blockers={["balance_due", "deposit_held", "refund_pending"]}
    />,
  );
  const button = buttonNamed(container, words.card.action);
  assert.equal(button.disabled, true);
  const shown = text(container);
  assert.ok(shown.includes(words.card.blockedTitle));
  for (const key of [
    "reservationArchiveBalanceDue",
    "reservationArchiveDepositHeld",
    "reservationArchiveRefundPending",
  ] as const) {
    assert.ok(shown.includes(messages.errors[key]), key);
  }
  act(() => button.click());
  assert.equal(calls.length, 0, "a disabled button asks nothing");
});

test("a refusal of the server is said in the dashboard's words", async () => {
  archiveAnswer = () => refusal("errors.reservationArchiveRefundPending");
  const container = render(<ReservationArchiveCard reservationId={RESERVATION} blockers={[]} />);
  act(() => buttonNamed(container, words.card.action).click());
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
