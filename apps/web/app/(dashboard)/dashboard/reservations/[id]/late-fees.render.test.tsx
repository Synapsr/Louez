import "@/lib/testing/install-dom";
// Before the dialogs, which build the oRPC client with the `fetch` it finds.
import { rpcAnswer, setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, beforeEach, mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { act, type ComponentProps, type ReactNode } from "react";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import type { LateFee } from "@louez/api/contracts/late-fees";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount, settle as settleRounds, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// Late fees where the store works: the amount a return dialog shows is the one
// it records, it can be corrected or cancelled with a reason, and the payments
// offer every way to be paid, none of which runs by itself.

mock.module(pathToFileURL(createRequire(import.meta.url).resolve("posthog-js/react")).href, {
  namedExports: { usePostHog: () => ({ capture: () => {} }) },
});
mock.module("next/navigation", { namedExports: { useRouter: () => ({ refresh: () => {} }) } });
const noop = () => {};
mock.module("@/lib/product-analytics/reservation-analytics-client", {
  namedExports: Object.fromEntries(
    [
      "captureReservationViewed",
      "captureReservationActionStarted",
      "captureReservationActionSucceeded",
      "captureReservationActionFailed",
      "captureReservationQuickActionsViewed",
      "captureReservationQuickActionClicked",
      "captureStripeRefundRequested",
      "captureStripeRefundBalanceBlocked",
      "reservationActionErrorCode",
    ].map((name) => [name, noop]),
  ),
});
mock.module("@/lib/product-analytics/stripe-account-migration-client", {
  namedExports: { captureStripeAccountMigrationPromptViewed: noop },
});

/** The query client tells its readers from timers: a few turns of the event loop, whatever the load. */
const settle = async () => {
  for (let turn = 0; turn < 5; turn += 1) {
    await settleRounds();
    await act(() => new Promise<void>((resolve) => void setTimeout(resolve, 0)));
  }
};

const words = messages.dashboard.reservations;
const RESERVATION = "res_late_fee_00000001";
const YESTERDAY = new Date(Date.now() - 27 * 60 * 60 * 1000);
const RULE = { method: "fixed_per_day", amount: "22.50", graceMinutes: 60, cap: "50.00" } as const;

let preview: Record<string, unknown>;
/** The next return is refused: a late fee began since the amount it was sent with was read. */
let refusesUnseen: boolean;
/** As the server refuses a return that says no fee was shown, while there is one. */
const lateFeeUnseen = () =>
  new Response(
    JSON.stringify({
      json: {
        defined: false,
        code: "CONFLICT",
        status: 409,
        message: "English for agents",
        data: {
          code: "LATE_FEE_REASON_REQUIRED",
          i18nKey: "errors.lateFee.reasonRequired",
          details: { computed: "45.00", currency: "EUR" },
        },
      },
    }),
    { status: 409, headers: { "content-type": "application/json" } },
  );
/** Every call sent, by procedure, with its input. */
let calls: Array<{ endpoint: string; input: Record<string, unknown> }>;
const sent = (endpoint: string) =>
  calls.filter((call) => call.endpoint === endpoint).map((call) => call.input);

beforeEach(() => {
  calls = [];
  refusesUnseen = false;
  preview = {
    currency: "EUR",
    dueAt: YESTERDAY.toISOString(),
    returnedAt: new Date().toISOString(),
    late: true,
    lateMinutes: 1620,
    computed: "45.00",
    maxAmount: "50.00",
    suggestedOnly: false,
    ruleSnapshot: RULE,
  };
  setFetchHandler(async (request) => {
    const url = new URL(request.url);
    const endpoint = url.pathname.split("/").at(-1) ?? "";
    const query = url.searchParams.get("data");
    const body = query ?? (await request.text());
    calls.push({ endpoint, input: body ? (JSON.parse(body).json ?? {}) : {} });
    if (endpoint === "previewLateFee") return rpcAnswer(preview);
    if (refusesUnseen && (endpoint === "recordReturn" || endpoint === "updateStatus")) {
      refusesUnseen = false;
      return lateFeeUnseen();
    }
    if (endpoint === "updateStatus") return rpcAnswer({ warnings: [] });
    if (endpoint === "recordReturn") {
      return rpcAnswer({ customerEmail: { status: "queued" }, maintenanceConflicts: [] });
    }
    return rpcAnswer({ success: true });
  });
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const show = async (node: ReactNode) => {
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <StoreProvider storeId="store_late" currency="EUR" storeSlug="late" storeName="Late">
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
            {node}
          </QueryClientProvider>
        </StoreProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  await settle();
};

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button, [role=menuitem]")].find(
    (element) => element.textContent?.trim() === label,
  );
const press = async (label: string) => {
  const target = button(label);
  assert.ok(target, `no "${label}" on screen`);
  await act(async () => target.click());
  await settle();
};
const text = () => document.body.textContent ?? "";
const amountField = () =>
  document.querySelector<HTMLInputElement>('[role="dialog"] input[inputmode="decimal"]');

// ── The return, complete ─────────────────────────────────────────────────────

type ReturnProps = ComponentProps<
  Awaited<typeof import("./return-confirm-dialog")>["ReturnConfirmDialog"]
>;

const openReturn = async (patch: Partial<ReturnProps> = {}) => {
  const { ReturnConfirmDialog } = await import("./return-confirm-dialog");
  const confirmed: unknown[] = [];
  await show(
    <ReturnConfirmDialog
      open
      onOpenChange={noop}
      lateFee={{ reservationId: RESERVATION, endDate: YESTERDAY, hasRule: true }}
      rentalAmount={80}
      rentalPaid={80}
      depositAmount={0}
      depositCollected={0}
      depositReturned={0}
      hasActiveAuthorization={false}
      currency="EUR"
      onConfirm={(lateFee) => confirmed.push(lateFee)}
      {...patch}
    />,
  );
  return confirmed;
};

test("a late return shows how late and how much, and records that amount", async () => {
  const confirmed = await openReturn();
  assert.match(text(), /Late\sfees\s·\s1\sday\s3\shr/);
  assert.equal(amountField()?.value, "45");
  await press(words.smartActions.confirmReturn);
  assert.deepEqual(confirmed, [{ amount: "45.00" }]);
  assert.equal(sent("previewLateFee").length, 1);
});

test("the amount is corrected in place, and never above the cap", async () => {
  const confirmed = await openReturn();
  const field = amountField();
  assert.ok(field);
  typeInto(field, "60");
  await settle();
  assert.match(text(), /€50\.00 at most/);
  assert.equal(button(words.smartActions.confirmReturn)?.disabled, true);
  typeInto(field, "20,5");
  await settle();
  await press(words.smartActions.confirmReturn);
  assert.deepEqual(confirmed, [{ amount: "20.50" }]);
});

test("nothing is charged only by cancelling the fees with a reason: zero is not enough", async () => {
  await openReturn();
  const field = amountField();
  assert.ok(field);
  typeInto(field, "0");
  await settle();
  assert.ok(text().includes(words.lateFee.zeroNeedsReason));
  assert.equal(button(words.smartActions.confirmReturn)?.disabled, true);
  assert.ok(button(words.lateFee.waive), "the way to charge nothing stays at hand");
});

test("the amount being confirmed does not move when the page reads its own again", async () => {
  const { ReturnConfirmDialog } = await import("./return-confirm-dialog");
  const { reservationsQueries } = await import("@/lib/queries/reservations.queries");
  const confirmed: unknown[] = [];
  let refreshPage: () => Promise<unknown> = async () => {};
  // The page behind the dialog, with its own estimate, read again every minute.
  const Page = () => {
    const queryClient = useQueryClient();
    const { data } = useQuery(reservationsQueries.lateFeePreview({ id: RESERVATION }));
    // Everything read again, as when the phone app comes back to the front.
    refreshPage = () => queryClient.invalidateQueries();
    return <p>page: {data?.computed}</p>;
  };
  await show(
    <>
      <Page />
      <ReturnConfirmDialog
        open
        onOpenChange={noop}
        lateFee={{ reservationId: RESERVATION, endDate: YESTERDAY, hasRule: true }}
        rentalAmount={80}
        rentalPaid={80}
        depositAmount={0}
        depositCollected={0}
        depositReturned={0}
        hasActiveAuthorization={false}
        currency="EUR"
        onConfirm={(fee) => confirmed.push(fee)}
      />
    </>,
  );
  assert.equal(amountField()?.value, "45");
  preview.computed = "50.00";
  await act(async () => void (await refreshPage()));
  await settle();
  assert.ok(text().includes("page: 50.00"));
  assert.equal(amountField()?.value, "45");
  await press(words.smartActions.confirmReturn);
  assert.deepEqual(confirmed, [{ amount: "45.00" }]);
});

test("the fees are cancelled with a reason, and restored", async () => {
  const confirmed = await openReturn();
  await press(words.lateFee.waive);
  await press(words.lateFee.waiveReasons.goodwill);
  assert.equal(amountField(), null);
  await press(words.smartActions.confirmReturn);
  assert.deepEqual(confirmed, [{ waive: true, reason: "goodwill" }]);
  await press(words.lateFee.restore);
  assert.equal(amountField()?.value, "45");
});

test("due seven days ago or more, the fee waits to be added, and the help says why", async () => {
  preview.suggestedOnly = true;
  const confirmed = await openReturn();
  assert.ok(button("Add €45.00"));
  assert.ok(!text().includes(words.lateFee.suggested));
  const help = document.querySelector<HTMLButtonElement>(
    `[aria-label="${messages.common.lateFee.helpLabel}"]`,
  );
  assert.ok(help);
  await act(async () => help.click());
  await settle();
  assert.ok(text().includes(words.lateFee.suggestedHelp));
  await press(words.smartActions.confirmReturn);
  await press("Add €45.00");
  await press(words.smartActions.confirmReturn);
  assert.deepEqual(confirmed, [undefined, { amount: "45.00" }]);
});

test("on time, or without a rule, nothing is read nor said", async () => {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const confirmed = await openReturn({
    lateFee: { reservationId: RESERVATION, endDate: tomorrow, hasRule: true },
  });
  assert.ok(!text().includes(messages.common.lateFee.title));
  await press(words.smartActions.confirmReturn);
  assert.deepEqual(confirmed, [{ amount: "0" }]);
  unmount?.();
  const without = await openReturn({
    lateFee: { reservationId: RESERVATION, endDate: YESTERDAY, hasRule: false },
  });
  await press(words.smartActions.confirmReturn);
  assert.deepEqual(without, [undefined]);
  assert.deepEqual(sent("previewLateFee"), []);
});

// ── The return, in part ──────────────────────────────────────────────────────

test("in part, the amount follows what is ticked; the price is said unchanged until then", async () => {
  const { PartialReturnDialog } = await import("./partial-return-dialog");
  await show(
    <PartialReturnDialog
      reservationId={RESERVATION}
      endDate={YESTERDAY}
      items={[
        {
          id: "line_bikes",
          quantity: 2,
          isCustomItem: false,
          productId: "bike",
          productSnapshot: { name: "Bike" },
          product: { name: "Bike", stockKind: "returnable" },
          assignedUnits: [],
          returns: [],
        },
      ]}
      emailEnabled={false}
      maintenanceAllowed={false}
      customerEmail={null}
      customerName="Ada Lovelace"
      depositHeld={false}
      currency="EUR"
      hasLateFeeRule
      onClose={noop}
    />,
  );
  assert.ok(text().includes(words.partialReturn.priceUnchanged));
  const oneMore = document.querySelector<HTMLButtonElement>(
    '[aria-label="Quantity returned: Bike +1"]',
  );
  assert.ok(oneMore, "the button that adds one");
  await act(async () => oneMore.click());
  await settle();
  assert.ok(!text().includes(words.partialReturn.priceUnchanged));
  assert.equal(amountField()?.value, "45");
  preview.computed = "50.00";
  await act(async () => oneMore.click());
  await settle();
  assert.equal(amountField()?.value, "50");
  assert.deepEqual(
    sent("previewLateFee").map((input) => input.lines),
    [
      [{ reservationItemId: "line_bikes", quantity: 1 }],
      [{ reservationItemId: "line_bikes", quantity: 2 }],
    ],
  );
  await press(words.partialReturn.submit);
  assert.deepEqual(sent("recordReturn")[0]?.lateFee, { amount: "50.00" });
});

test("in part, a fee begun while the dialog showed none is shown before anything is recorded", async () => {
  const { PartialReturnDialog } = await import("./partial-return-dialog");
  // Due in a moment: on time as the dialog opens.
  await show(
    <PartialReturnDialog
      reservationId={RESERVATION}
      endDate={new Date(Date.now() + 60_000)}
      items={[
        {
          id: "line_bikes",
          quantity: 1,
          isCustomItem: false,
          productId: "bike",
          productSnapshot: { name: "Bike" },
          product: { name: "Bike", stockKind: "returnable" },
          assignedUnits: [],
          returns: [],
        },
      ]}
      emailEnabled={false}
      maintenanceAllowed={false}
      customerEmail={null}
      customerName="Ada Lovelace"
      depositHeld={false}
      currency="EUR"
      hasLateFeeRule
      onClose={noop}
    />,
  );
  const oneMore = document.querySelector<HTMLButtonElement>(
    '[aria-label="Quantity returned: Bike +1"]',
  );
  assert.ok(oneMore);
  await act(async () => oneMore.click());
  await settle();
  assert.equal(amountField(), null);
  refusesUnseen = true;
  await press(words.partialReturn.submit);
  assert.deepEqual(sent("recordReturn")[0]?.lateFee, { amount: "0" });
  assert.equal(amountField()?.value, "45");
  await press(words.partialReturn.submit);
  assert.deepEqual(sent("recordReturn")[1]?.lateFee, { amount: "45.00" });
});

// ── From the page ────────────────────────────────────────────────────────────

type Transitions = ReturnType<
  Awaited<typeof import("./use-reservation-transitions")>["useReservationTransitions"]
>;
/** The page's status changes, with its dialogs; damages are declared at once, as asked. */
const openPage = async (endDate: Date, whileDeclaring = noop) => {
  const { useReservationTransitions } = await import("./use-reservation-transitions");
  const asked: string[] = [];
  let transitions: Transitions | null = null;
  const Page = () => {
    transitions = useReservationTransitions({
      readOnly: false,
      reservationId: RESERVATION,
      status: "ongoing",
      customerName: "Ada Lovelace",
      rentalAmount: 80,
      rentalPaid: 80,
      depositAmount: 0,
      depositCollected: 0,
      depositReturned: 0,
      depositHeld: 0,
      hasActiveAuthorization: false,
      currency: "EUR",
      inspectionEnabled: false,
      inspectionMode: "optional",
      hasDepartureInspection: false,
      hasReturnInspection: false,
      contractSigned: true,
      contractSignatureMode: "optional",
      catchUp: false,
      endDate,
      hasLateFeeRule: true,
      preparation: null,
      onPaymentAction: (kind, _amount, onClosed) => {
        asked.push(kind);
        whileDeclaring();
        onClosed?.({ kind, done: true });
      },
      onLateFeeOwed: () => asked.push("lateFee"),
    });
    return <>{transitions.dialogs}</>;
  };
  await show(<Page />);
  return {
    asked,
    returnWithDamage: async () => {
      await act(async () => void (await transitions?.returnWithDamage()));
      await settle();
    },
  };
};

test("returned with damage, the fee is read then: late since the page opened, it is shown first", async () => {
  // The page was read before the return was late: it knows of no fee.
  const page = await openPage(YESTERDAY);
  await page.returnWithDamage();
  assert.deepEqual(page.asked, []);
  assert.equal(amountField()?.value, "45");
  await press(words.payment.recordDamage);
  assert.deepEqual(
    sent("updateStatus").map((input) => input.lateFee),
    [{ amount: "45.00" }],
  );
  assert.deepEqual(page.asked, ["damage", "lateFee"]);
});

test("returned with damage on time, a fee begun while the damage was declared is shown before the return", async () => {
  const late = { ...preview };
  preview = { ...preview, late: false, computed: "0.00", lateMinutes: 0 };
  const page = await openPage(YESTERDAY, () => {
    preview = late;
    refusesUnseen = true;
  });
  await page.returnWithDamage();
  assert.deepEqual(page.asked, ["damage"]);
  assert.deepEqual(sent("updateStatus")[0]?.lateFee, { amount: "0" });
  assert.equal(amountField()?.value, "45");
  await press(words.smartActions.confirmReturn);
  assert.deepEqual(sent("updateStatus")[1]?.lateFee, { amount: "45.00" });
});

test("undoing a partial return says when its late fees go with it, or that they are paid", async () => {
  const { CancelReturnDialog } = await import("./cancel-return-dialog");
  for (const lateFees of [
    { kind: "cancelled" },
    { kind: "none" },
    { kind: "paid", paid: 20 },
  ] as const) {
    await show(
      <CancelReturnDialog
        reservationId={RESERVATION}
        entry={{
          id: "ret_late",
          reservationItemId: "line_bikes",
          actionKey: "action",
          quantity: 1,
          units: [],
          returnedAt: new Date(),
          returnedByUserId: null,
          cancelledAt: null,
          cancelledByUserId: null,
        }}
        productName="Bike"
        endDate={YESTERDAY}
        lateFees={lateFees}
        currency="EUR"
        onClose={noop}
      />,
    );
    const { kind } = lateFees;
    assert.equal(text().includes(words.partialReturn.cancelLateFee), kind === "cancelled");
    assert.equal(/already paid €20\.00 in late fees/.test(text()), kind === "paid");
    assert.equal(button(words.partialReturn.cancelConfirm)?.disabled, kind === "paid");
    unmount?.();
    unmount = null;
  }
});

// ── The payments ─────────────────────────────────────────────────────────────

const lateFee = (patch: Partial<LateFee> = {}): LateFee => ({
  ruleSnapshot: RULE,
  estimated: null,
  applied: "45.00",
  waived: "0.00",
  fees: [
    {
      id: "fee_1",
      returnId: null,
      reservationItemId: null,
      quantity: null,
      dueAt: YESTERDAY,
      returnedAt: new Date(),
      computed: "45.00",
      amount: "45.00",
      suggested: false,
      waivedAt: null,
      waiveReason: null,
    },
  ],
  paid: "0.00",
  due: "45.00",
  ...patch,
});

type SectionProps = ComponentProps<
  Awaited<typeof import("./unified-payment-section")>["UnifiedPaymentSection"]
>;
const payment = (
  patch: Partial<SectionProps["payments"][number]>,
): SectionProps["payments"][number] => ({
  id: "pay_late_fee_00000001",
  amount: "0.00",
  currency: "EUR",
  type: "rental",
  method: "cash",
  status: "completed",
  notes: null,
  paidAt: new Date("2031-05-20T10:00:00Z"),
  createdAt: new Date("2031-05-20T10:00:00Z"),
  refundOfPaymentId: null,
  retainedFromPaymentId: null,
  capturedAmount: null,
  authorizationExpiresAt: null,
  releaseOwedAt: null,
  stripeRefundId: null,
  stripePaymentIntentId: null,
  stripeCheckoutSessionId: null,
  stripeAccountId: null,
  sessionSettledAt: null,
  ...patch,
});

const openPayments = async (patch: Partial<SectionProps> = {}) => {
  const { UnifiedPaymentSection } = await import("./unified-payment-section");
  await show(
    <UnifiedPaymentSection
      reservationId={RESERVATION}
      reservationNumber="2031-0042"
      depositAmount="100.00"
      totalAmount="80.00"
      lateFee={lateFee()}
      payments={[payment({ amount: "80.00" })]}
      refunds={[]}
      disputes={[]}
      stripeAccess={{
        canRefund: false,
        canOpenStripe: false,
        activeStripeAccountId: null,
        dashboardKindByAccount: {},
        sharedAccountIds: [],
      }}
      status="completed"
      currency="EUR"
      depositStatus="none"
      depositAuthorizationExpiresAt={null}
      stripePaymentMethodId={null}
      customer={{ firstName: "Ada", lastName: "Lovelace", email: "ada@late.test" }}
      stripeConfigured
      defaultPaymentMethod="cash"
      ledgerOpen
      {...patch}
    />,
  );
};
const block = () => document.getElementById("payment-late-fee");
const openMenu = async (attribute: string, index = 0) => {
  const trigger = document.querySelectorAll<HTMLButtonElement>(`[data-attr="${attribute}"]`)[index];
  assert.ok(trigger, `no menu ${attribute}`);
  await act(async () => trigger.click());
  await settle();
};
const menuItem = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
    item.textContent?.startsWith(label),
  );

test("the payments show the late fees apart from the rental, with every way to be paid", async () => {
  await openPayments();
  assert.match(block()?.textContent ?? "", /Late fees€45\.00.*Due€45\.00/);
  assert.ok(button(words.lateFee.sendLink));
  // No deposit held nor blocked: nothing to take the fees from.
  assert.equal(button(words.lateFee.capture), undefined);
  assert.equal(button(words.lateFee.keep), undefined);
  const record = block()?.querySelector<HTMLButtonElement>(
    '[data-attr="reservation-detail.late-fee-record"]',
  );
  await act(async () => record?.click());
  await settle();
  await press("Record · €45.00");
  assert.deepEqual(sent("recordPayment"), [
    {
      reservationId: RESERVATION,
      payload: { type: "late_fee", amount: "45.00", method: "cash" },
    },
  ]);
});

test("a live card hold is charged the late fees and the damages at once, with a reason for the damages", async () => {
  await openPayments({
    depositStatus: "authorized",
    depositAuthorizationExpiresAt: new Date(Date.now() + 86_400_000),
  });
  await press(words.lateFee.capture);
  const fees = document.querySelector<HTMLInputElement>("#captureLateFee");
  const other = document.querySelector<HTMLInputElement>("#captureAmount");
  assert.equal(fees?.value, "45.00");
  assert.equal(other?.value, "");
  assert.ok(other);
  typeInto(other, "20");
  await settle();
  await press(`${words.deposit.confirmCapture} · €65.00`);
  assert.deepEqual(sent("captureDepositHold"), [], "damages need a reason");
  typeInto(other, "");
  await settle();
  await press(`${words.deposit.confirmCapture} · €45.00`);
  assert.deepEqual(sent("captureDepositHold"), [
    {
      reservationId: RESERVATION,
      payload: { amount: "45.00", lateFeeAmount: "45.00", reason: "" },
    },
  ]);
});

test("a deposit held in cash keeps the late fees, and gives back the rest", async () => {
  await openPayments({
    payments: [
      payment({ amount: "80.00" }),
      payment({ id: "pay_late_fee_00000002", type: "deposit", amount: "100.00" }),
    ],
  });
  await press(words.lateFee.keep);
  await press("Record · €45.00");
  assert.deepEqual(sent("recordPayment"), [
    {
      reservationId: RESERVATION,
      payload: { type: "late_fee", amount: "45.00", method: "other", fromDeposit: true },
    },
  ]);
  unmount?.();
  await openPayments({
    lateFee: lateFee({ paid: "45.00", due: "0.00" }),
    payments: [
      payment({ amount: "80.00" }),
      payment({ id: "pay_late_fee_00000002", type: "deposit", amount: "100.00" }),
      payment({
        id: "pay_late_fee_00000003",
        type: "late_fee",
        method: "other",
        amount: "45.00",
        retainedFromPaymentId: "pay_late_fee_00000002",
      }),
    ],
  });
  assert.match(text(), /Amount to return€55\.00/);
  assert.equal(button(words.lateFee.keep), undefined);
});

test("the fees are changed or cancelled after the return, never under what was paid", async () => {
  await openPayments();
  await openMenu("reservation-detail.late-fee-actions");
  await press(words.lateFee.waive);
  await press(words.lateFee.waive);
  assert.deepEqual(sent("updateLateFee"), [
    { id: RESERVATION, lateFee: { waive: true, reason: "goodwill" } },
  ]);
  unmount?.();
  // Paid in part: the cancellation stays in the menu, disabled, with why.
  await openPayments({ lateFee: lateFee({ paid: "20.00", due: "25.00" }) });
  await openMenu("reservation-detail.late-fee-actions");
  const blocked = menuItem(words.lateFee.waive);
  assert.ok(blocked);
  assert.ok(blocked.hasAttribute("data-disabled"));
  assert.ok(blocked.textContent?.includes(words.lateFee.waiveBlocked));
  await act(async () => blocked.click());
  await settle();
  assert.equal(button(words.lateFee.waiveTitle), undefined);
  assert.equal(document.querySelector('[role="radiogroup"]'), null);
  unmount?.();
  const { LateFeeDialog } = await import("./late-fee-dialog");
  const submitted: unknown[] = [];
  await show(
    <LateFeeDialog
      mode="edit"
      standing={{ applied: 45, paid: 20, due: 25, suggested: 0, waived: null }}
      cap={50}
      currency="EUR"
      isPending={false}
      onSubmit={(request) => submitted.push(request)}
      onClose={noop}
    />,
  );
  const field = amountField();
  assert.ok(field);
  assert.match(text(), /€20\.00 at least/);
  typeInto(field, "10");
  await settle();
  assert.match(text(), /already paid €20\.00/);
  assert.equal(button(messages.common.save)?.disabled, true);
  typeInto(field, "30");
  await settle();
  await press(messages.common.save);
  assert.deepEqual(submitted, [{ amount: "30.00" }]);
  unmount?.();
  await show(
    <LateFeeDialog
      mode="edit"
      standing={{ applied: 45, paid: 0, due: 45, suggested: 0, waived: null }}
      cap={50}
      currency="EUR"
      isPending={false}
      onSubmit={noop}
      onClose={noop}
    />,
  );
  const empty = amountField();
  assert.ok(empty);
  typeInto(empty, "0");
  await settle();
  assert.ok(text().includes(words.lateFee.zeroNeedsReason));
  assert.equal(button(messages.common.save)?.disabled, true);
});

test("a proposal seven days late is added from the payments; a cancelled fee says why", async () => {
  const [fee] = lateFee().fees;
  assert.ok(fee);
  await openPayments({
    lateFee: lateFee({
      applied: "0.00",
      due: "0.00",
      fees: [{ ...fee, amount: "0.00", suggested: true }],
    }),
  });
  await press("Add €45.00");
  assert.deepEqual(sent("updateLateFee"), [{ id: RESERVATION, lateFee: { amount: "45.00" } }]);
  unmount?.();
  await openPayments({
    lateFee: lateFee({
      applied: "0.00",
      due: "0.00",
      fees: [{ ...fee, amount: "0.00", waivedAt: new Date(), waiveReason: "schedule_error" }],
    }),
  });
  assert.match(block()?.textContent ?? "", /Waived: Wrong time/);
});

test("the payment link asks for the late fees, and opens on them", async () => {
  await openPayments();
  await press(words.lateFee.sendLink);
  const chosen = document.querySelector(
    '[role="radio"][aria-checked="true"], [role="radio"][data-checked]',
  );
  assert.ok(chosen);
  assert.match(text(), /Ask for the late fees still owed/);
  await press(words.requestPaymentModal.send);
  assert.deepEqual(sent("requestPayment"), [
    {
      reservationId: RESERVATION,
      payload: { type: "late_fee", channels: { email: true, sms: false } },
    },
  ]);
});

test("an invoiced payment is refunded, with its credit note, and no longer deleted", async () => {
  const labels = messages.dashboard.reservations.payment;
  const rowMenu = "reservation-detail.payment-row-actions";
  await openPayments({ payments: [payment({ amount: "80.00" })] });
  await openMenu(rowMenu);
  assert.ok(!menuItem(messages.common.delete)?.hasAttribute("data-disabled"));
  await act(async () => menuItem(labels.refundAction)?.click());
  await settle();
  assert.ok(!text().includes(labels.stripeRefund.summary.creditNote));
  unmount?.();

  await openPayments({ payments: [payment({ amount: "80.00", invoiced: true })] });
  await openMenu(rowMenu);
  const blocked = menuItem(messages.common.delete);
  assert.ok(blocked);
  assert.ok(blocked.hasAttribute("data-disabled"));
  assert.ok(blocked.textContent?.includes(labels.deleteBlocked.invoiced));
  await act(async () => blocked.click());
  await settle();
  assert.ok(!text().includes(labels.deleteConfirmTitle));
  await act(async () => menuItem(labels.refundAction)?.click());
  await settle();
  assert.ok(text().includes(labels.stripeRefund.summary.creditNote));
  assert.deepEqual(sent("deletePayment"), []);
});

test("the refund of a late fee is listed as one, not as the rental's", async () => {
  await openPayments({
    payments: [
      payment({ amount: "80.00" }),
      payment({ id: "pay_late_fee_00000002", type: "late_fee", amount: "20.00" }),
      payment({
        id: "pay_late_fee_00000003",
        amount: "20.00",
        refundOfPaymentId: "pay_late_fee_00000002",
      }),
    ],
  });
  const rows = [
    ...(document.getElementById("reservation-payment-history")?.children[0]?.children ?? []),
  ]
    .map((row) => row.textContent ?? "")
    .filter((row) => row.includes("€20.00"));
  assert.equal(rows.length, 2);
  for (const row of rows) assert.match(row, /^Late fees/);
  assert.equal(rows.filter((row) => row.includes(words.payment.refundBadge)).length, 1);
});
