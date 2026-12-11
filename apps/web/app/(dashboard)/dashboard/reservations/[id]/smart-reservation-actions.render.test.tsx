import "@/lib/testing/install-dom";
// Before the actions, which build the oRPC client with the `fetch` it finds.
import { setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, beforeEach, mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { toastManager } from "@louez/ui";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { ReservationPreparation } from "./reservation-preparation-row";

// The confirmed reservation's card: while the store marks reservations
// prepared, it shows the mark and its toggle, and a pickup of a reservation
// nobody marked warns without blocking; with preparation off, none of it
// shows. A pickup the server refuses for a required inspection opens it.

mock.module("next/link", {
  defaultExport: ({ href, children, ...props }: { href: string; children?: unknown }) => (
    <a {...props} href={href}>
      {children as never}
    </a>
  ),
});
// Analytics are not sent: posthog's React entry is a directory the loader resolves
// through CommonJS, so it is mocked at the file it resolves to.
mock.module(pathToFileURL(createRequire(import.meta.url).resolve("posthog-js/react")).href, {
  namedExports: { usePostHog: () => ({ capture: () => {} }) },
});
mock.module("@/lib/product-analytics/reservation-analytics-client", {
  namedExports: {
    captureReservationActionStarted: () => {},
    captureReservationActionFailed: () => {},
    captureReservationActionSucceeded: () => {},
  },
});

mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
    usePathname: () => "/dashboard/reservations/res_actions_00000001",
    useSearchParams: () => new URLSearchParams(),
  },
});
// The invoice button's server action reaches the auth server: out of this test.
mock.module("@/lib/invoicing/actions", {
  namedExports: { generateInvoiceForReservation: async () => ({}) },
});
// Loaded once the analytics are replaced.
const loadActions = () => import("./smart-reservation-actions");

const words = messages.dashboard.reservations;
const RESERVATION = "res_actions_00000001";

/** Each procedure called, by name, with the body it sent. */
let calls: Array<{ endpoint: string; body: string }>;
let refuseStatus: string | null;

const answer = (data: unknown) =>
  new Response(JSON.stringify({ json: data }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
const refusal = (code: string, details: Record<string, unknown>) =>
  new Response(
    JSON.stringify({
      json: {
        defined: false,
        code: "CONFLICT",
        status: 409,
        message: "English for agents",
        data: { code, retryable: false, i18nKey: "errors.inspectionRequired", details },
      },
    }),
    { status: 409, headers: { "content-type": "application/json" } },
  );

let toasts: Array<{ title?: unknown; type?: unknown }>;
beforeEach(() => {
  calls = [];
  refuseStatus = null;
  toasts = [];
  mock.method(toastManager, "add", (toast: { title?: unknown; type?: unknown }) => {
    toasts.push(toast);
    return "toast";
  });
  setFetchHandler(async (request) => {
    const endpoint = new URL(request.url).pathname.split("/").at(-1) ?? "";
    calls.push({ endpoint, body: await request.text() });
    if (endpoint === "updateStatus" && refuseStatus) {
      return refusal("INSPECTION_REQUIRED", { id: RESERVATION, type: refuseStatus });
    }
    if (endpoint === "updateStatus") {
      return answer({ id: RESERVATION, number: "2031-0001", from: "confirmed", to: "ongoing" });
    }
    if (endpoint === "setPrepared") {
      return answer({ id: RESERVATION, number: "2031-0001", prepared: true, changed: true });
    }
    return answer(null);
  });
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  mock.restoreAll();
});

const render = async (
  preparation: ReservationPreparation | null,
  { hasDepartureInspection = true }: { hasDepartureInspection?: boolean } = {},
) => {
  const { SmartReservationActions } = await loadActions();
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <StoreProvider storeId="store_actions" currency="EUR" storeSlug="actions" storeName="A">
          <QueryClientProvider client={queryClient}>
            <SmartReservationActions
              reservationId={RESERVATION}
              status="confirmed"
              startDate={new Date("2031-06-01T09:00:00Z")}
              endDate={new Date("2031-06-03T09:00:00Z")}
              rentalAmount={100}
              rentalPaid={100}
              depositAmount={0}
              depositCollected={0}
              depositReturned={0}
              inspectionEnabled
              inspectionMode="required"
              hasDepartureInspection={hasDepartureInspection}
              contractSigned
              contractSignatureMode="optional"
              preparation={preparation}
              customerName="Ada Lovelace"
              createdAt={new Date("2031-05-01T09:00:00Z")}
              damageFees={0}
              depositHeld={0}
              depositStillToReturn={0}
              invoiceCount={0}
              canGenerateInvoice={false}
              onPaymentAction={() => {}}
            />
          </QueryClientProvider>
        </StoreProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  await settle();
};

const text = () => document.body.textContent?.replace(/\s+/g, " ") ?? "";
const button = (label: string) =>
  [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
const click = async (element: Element | undefined) => {
  assert.ok(element, "the button is shown");
  await act(async () => {
    (element as HTMLElement).click();
  });
  await settle();
};
const pickUp = () => click(button(words.actions.markPickedUp));
const sentStatus = () => calls.filter((call) => call.endpoint === "updateStatus");

const notPrepared: ReservationPreparation = {
  preparedAt: null,
  preparedByName: null,
  token: "token-as-read",
};

test("preparation off: no mark, no warning, the pickup goes at once", async () => {
  await render(null);
  assert.ok(!text().includes(words.preparation.notPrepared));
  assert.equal(button(words.preparation.mark), undefined);

  await pickUp();
  assert.ok(!text().includes(words.smartActions.warningPreparationTitle));
  assert.equal(sentStatus().length, 1);
  assert.match(sentStatus()[0]?.body ?? "", /"status":"ongoing"/);
});

test("not prepared: the pickup warns, and goes once the team acknowledges it", async () => {
  await render(notPrepared);
  assert.ok(text().includes(words.preparation.notPrepared));

  await pickUp();
  assert.ok(text().includes(words.smartActions.warningPreparationTitle), text());
  assert.equal(sentStatus().length, 0, "nothing is sent before the team confirms");
  const confirm = button(words.smartActions.confirmPickup);
  assert.equal(confirm?.disabled, true, "the warning is acknowledged first");

  const acknowledge = document.querySelector('[id="acknowledge-pickup"]');
  await click(acknowledge ?? undefined);
  assert.equal(button(words.smartActions.confirmPickup)?.disabled, false);
  await click(button(words.smartActions.confirmPickup));
  assert.equal(sentStatus().length, 1, "a warning only: the pickup goes");
});

test("prepared: the mark says by whom, and the pickup goes without a warning", async () => {
  await render({
    preparedAt: new Date("2031-05-31T16:00:00Z"),
    preparedByName: "Olive Owner",
    token: "token-as-read",
  });
  assert.ok(text().includes(words.preparation.prepared));
  assert.ok(text().includes("By Olive Owner"), text());
  assert.ok(button(words.preparation.unmark));

  await pickUp();
  assert.ok(!text().includes(words.smartActions.warningPreparationTitle));
  assert.equal(sentStatus().length, 1);
});

test("the team marks it prepared with the token it read", async () => {
  await render(notPrepared);
  await click(button(words.preparation.mark));
  const sent = calls.filter((call) => call.endpoint === "setPrepared");
  assert.equal(sent.length, 1);
  assert.match(sent[0]?.body ?? "", /"prepared":true/);
  assert.match(sent[0]?.body ?? "", /"preparationToken":"token-as-read"/);
  assert.ok(toasts.some((toast) => toast.title === words.preparation.marked));
});

test("a pickup refused for a required inspection says so and opens the inspection", async () => {
  refuseStatus = "departure";
  await render(null);
  await pickUp();
  assert.ok(toasts.some((toast) => toast.title === messages.errors.inspectionRequired));
  assert.ok(
    text().includes(messages.dashboard.settings.inspection.smartActions.departureInspectionTitle),
    text(),
  );
});

test("required inspections, none finished (a draft is none): the pickup opens it, with no skipping", async () => {
  await render(null, { hasDepartureInspection: false });
  await pickUp();
  const inspectionWords = messages.dashboard.settings.inspection.smartActions;
  assert.ok(text().includes(inspectionWords.departureInspectionTitle), text());
  assert.equal(button(words.smartActions.skipInspectionPickup), undefined);
  assert.equal(sentStatus().length, 0, "nothing is sent");
});
