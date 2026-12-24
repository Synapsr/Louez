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

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { Reservation } from "./reservations-types";

// "Mark returned" from the list, in a store that requires an inspection: the
// list says so before anything is sent, with the way to it. Long after its
// end, the reservation may also be returned without it.

mock.module("next/navigation", {
  namedExports: { useRouter: () => ({ refresh: () => {}, push: () => {} }) },
});
mock.module(pathToFileURL(createRequire(import.meta.url).resolve("posthog-js/react")).href, {
  namedExports: { usePostHog: () => ({ capture: () => {} }) },
});
mock.module("next/link", {
  defaultExport: ({
    href,
    onClick,
    children,
    ...props
  }: {
    href: string;
    onClick?: (event: { preventDefault: () => void }) => void;
    children?: unknown;
  }) => (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        event.preventDefault();
      }}
    >
      {children as never}
    </a>
  ),
});
mock.module("@/lib/product-analytics/reservation-analytics-client", {
  namedExports: {
    captureReservationActionStarted: () => {},
    captureReservationActionFailed: () => {},
  },
});

const inspection = messages.dashboard.settings.inspection.smartActions;
const words = messages.dashboard.reservations.smartActions;
const RESERVATION = "res_list_0000000001";
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify({ json: body }), {
    status,
    headers: { "content-type": "application/json" },
  });

let missingInspection: "return" | null;
let lateFee: { estimated: { amount: string } | null } | null;
let detailFails: boolean;
let refusesUnseen: boolean;
let sent: Array<Record<string, unknown>>;

beforeEach(() => {
  missingInspection = "return";
  lateFee = null;
  detailFails = false;
  refusesUnseen = false;
  sent = [];
  setFetchHandler(async (request) => {
    const endpoint = new URL(request.url).pathname.split("/").at(-1);
    if (endpoint === "updateStatus") {
      const { json: input } = await request.json();
      sent.push(input);
      if (missingInspection && !input.catchUp) {
        return json(
          {
            defined: false,
            code: "CONFLICT",
            status: 409,
            message: "English for agents",
            data: {
              code: "INSPECTION_REQUIRED",
              details: { id: RESERVATION, type: missingInspection },
            },
          },
          409,
        );
      }
      if (refusesUnseen) {
        refusesUnseen = false;
        return json(
          {
            defined: false,
            code: "CONFLICT",
            status: 409,
            message: "English for agents",
            data: {
              code: "LATE_FEE_REASON_REQUIRED",
              i18nKey: "errors.lateFee.reasonRequired",
              details: { computed: "30.00", currency: "EUR" },
            },
          },
          409,
        );
      }
      return json({ warnings: [] });
    }
    if (endpoint === "get" && request.url.includes("/reservations/")) {
      if (detailFails) return json({ defined: false, code: "FORBIDDEN", status: 403 }, 403);
      return json({
        id: RESERVATION,
        status: "ongoing",
        endDate: endDate.toISOString(),
        missingInspection,
        lateFee,
        subtotalAmount: "20.00",
        totalAmount: "20.00",
        depositAmount: "0.00",
        items: [],
        customer: { firstName: "Ada", lastName: "L" },
        payments: [
          { id: "pay_1", amount: "20.00", type: "rental", method: "cash", status: "completed" },
        ],
        contract: {
          status: "unsigned",
          version: 1,
          signedDocumentVersion: null,
          signedVersionMissing: false,
          signerName: null,
          initiatedBy: null,
        },
        signedDocuments: [],
      });
    }
    if (endpoint === "previewLateFee") {
      return json({
        currency: "EUR",
        dueAt: endDate.toISOString(),
        returnedAt: new Date().toISOString(),
        late: true,
        lateMinutes: 2880,
        computed: "30.00",
        maxAmount: null,
        suggestedOnly: false,
        ruleSnapshot: { method: "fixed_per_day", amount: "15.00", graceMinutes: 60, cap: null },
      });
    }
    return json(null);
  });
});

let endDate = daysAgo(150);
let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const press = async (label: string) => {
  const target = [...document.querySelectorAll<HTMLElement>("button, a")].find((element) =>
    element.textContent?.includes(label),
  );
  assert.ok(target, `no "${label}" on screen`);
  await act(async () => target.click());
  await settle();
};
const isShown = (text: string) => document.body.textContent?.includes(text) ?? false;

const open = async (end: Date) => {
  endDate = end;
  const { ReservationConfirmDialogs, useReservationActions } =
    await import("./reservations-actions");
  const List = () => {
    const { handleStatusChange, confirmDialogsProps } = useReservationActions();
    return (
      <>
        <button
          type="button"
          onClick={(event) =>
            void handleStatusChange(
              event,
              { id: RESERVATION, status: "ongoing", endDate } as Reservation,
              "completed",
            )
          }
        >
          List return
        </button>
        <ReservationConfirmDialogs {...confirmDialogsProps} />
      </>
    );
  };
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <StoreProvider storeId="store_list" currency="EUR" storeSlug="list" storeName="List">
          <QueryClientProvider
            client={
              new QueryClient({
                defaultOptions: {
                  queries: { retry: false, gcTime: Infinity },
                  mutations: { gcTime: Infinity },
                },
              })
            }
          >
            <List />
          </QueryClientProvider>
        </StoreProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  await settle();
  await press("List return");
};

test("a late return says an inspection is required before sending anything, and links to it", async () => {
  await open(daysAgo(2));
  assert.ok(isShown(inspection.inspectionRequiredDescription));
  assert.equal(isShown(words.skipInspection), false);
  assert.deepEqual(sent, []);
  const start = [...document.querySelectorAll("a")].find((link) =>
    link.textContent?.includes(inspection.startInspection),
  );
  assert.equal(
    start?.getAttribute("href"),
    `/dashboard/reservations/${RESERVATION}/inspection/return`,
  );
});

test("starting the inspection closes the prompt: it is not there on the way back", async () => {
  await open(daysAgo(2));
  await press(inspection.startInspection);
  assert.equal(document.querySelector('[role="dialog"]:not([data-ending-style])'), null);
});

test("long after its end, the reservation is returned without the inspection, in one more press", async () => {
  await open(daysAgo(150));
  await press(words.skipInspection);
  assert.deepEqual(sent, [{ id: RESERVATION, status: "completed", catchUp: true }]);
});

test("nothing missing: the return goes at once, as before", async () => {
  missingInspection = null;
  await open(daysAgo(2));
  assert.equal(sent.length, 1);
  assert.equal(document.querySelector('[role="dialog"]'), null);
});

test("a refusal the list could not foresee opens the same prompt", async () => {
  detailFails = true;
  await open(daysAgo(150));
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.catchUp, undefined);
  await press(words.skipInspection);
  assert.equal(sent.at(-1)?.catchUp, true);
});

test("a late fee runs: the return dialog opens with it, though nothing else is left to settle", async () => {
  missingInspection = null;
  lateFee = { estimated: { amount: "30.00" } };
  await open(daysAgo(2));
  assert.deepEqual(sent, []);
  assert.ok(isShown(messages.common.lateFee.title));
  await press(words.confirmReturn);
  assert.deepEqual(sent, [
    { id: RESERVATION, status: "completed", catchUp: false, lateFee: { amount: "30.00" } },
  ]);
});

test("a rule and no fee yet: the return goes at once, and charges none", async () => {
  missingInspection = null;
  lateFee = { estimated: null };
  await open(daysAgo(2));
  assert.deepEqual(sent, [
    { id: RESERVATION, status: "completed", catchUp: false, lateFee: { amount: "0" } },
  ]);
});

test("a fee begun since the list read the reservation is shown before the return is recorded", async () => {
  missingInspection = null;
  lateFee = { estimated: null };
  refusesUnseen = true;
  await open(daysAgo(2));
  assert.deepEqual(
    sent.map((input) => input.lateFee),
    [{ amount: "0" }],
  );
  assert.ok(isShown(messages.common.lateFee.title));
  await press(words.confirmReturn);
  assert.deepEqual(sent.at(-1)?.lateFee, { amount: "30.00" });
});
