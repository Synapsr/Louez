import "@/lib/testing/install-dom";
// Before the section, which builds the oRPC client with the `fetch` it finds.
import { setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { act, type ComponentProps } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// The deposit's return from the payment section: a deposit taken by capturing the
// customer's card hold is given back as one received by hand is, from the same
// button, its dialog filled with what is still held less the damages recorded in
// the reservation's currency.

mock.module("next/navigation", { namedExports: { useRouter: () => ({ refresh: () => {} }) } });
// Analytics and the referral offer reach PostHog, which needs a real browser.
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

setFetchHandler(
  async () =>
    new Response(JSON.stringify({ json: null }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
);

// Loaded once the router and the analytics are mocked.
const loadSection = () => import("./unified-payment-section");

const words = messages.dashboard.reservations.payment;

type Section = Awaited<ReturnType<typeof loadSection>>["UnifiedPaymentSection"];
type Payment = ComponentProps<Section>["payments"][number];

let sequence = 0;
const payment = (patch: Partial<Payment>): Payment => ({
  id: `pay_section_${String(++sequence).padStart(9, "0")}`,
  amount: "0.00",
  currency: "EUR",
  type: "rental",
  method: "cash",
  status: "completed",
  notes: null,
  paidAt: new Date("2031-05-20T10:00:00Z"),
  createdAt: new Date("2031-05-20T10:00:00Z"),
  refundOfPaymentId: null,
  capturedAmount: null,
  authorizationExpiresAt: null,
  releaseOwedAt: null,
  stripeRefundId: null,
  stripePaymentIntentId: null,
  checkoutSessionId: null,
  processor: null,
  processorPaymentId: null,
  stripeAccountId: null,
  sessionSettledAt: null,
  ...patch,
});

/** A returned rental, paid, whose €100 deposit was taken by capturing the card hold. */
const CAPTURED = [
  payment({ type: "rental", amount: "80.00" }),
  payment({
    type: "deposit_hold",
    method: "stripe",
    amount: "100.00",
    stripePaymentIntentId: "pi_section_hold",
  }),
  payment({
    type: "deposit_capture",
    method: "stripe",
    amount: "100.00",
    stripePaymentIntentId: "pi_section_hold",
  }),
];

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const render = async (payments: Payment[], { status = "completed" }: { status?: string } = {}) => {
  const { UnifiedPaymentSection } = await loadSection();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <StoreProvider
          storeId="store_section"
          currency="EUR"
          storeSlug="section-store"
          storeName="Section store"
        >
          <QueryClientProvider client={queryClient}>
            <UnifiedPaymentSection
              reservationId="res_section_000000001"
              reservationNumber="2031-0042"
              depositAmount="100.00"
              totalAmount="80.00"
              payments={payments}
              refunds={[]}
              disputes={[]}
              stripeAccess={{
                canRefund: false,
                canOpenStripe: false,
                activeStripeAccountId: null,
                dashboardKindByAccount: {},
                sharedAccountIds: [],
              }}
              status={status}
              startDate={new Date("2031-05-05T09:00:00Z")}
              endDate={new Date("2031-05-07T09:00:00Z")}
              currency="EUR"
              depositStatus="captured"
              depositAuthorizationExpiresAt={null}
              stripePaymentMethodId={null}
              customer={{ firstName: "Ada", lastName: "Lovelace", email: "ada@section.test" }}
              onlineDeposit={null}
              onlinePayments={false}
              defaultPaymentMethod="cash"
              paymentModalOpen={false}
              onPaymentModalOpenChange={() => {}}
              ledgerOpen
            />
          </QueryClientProvider>
        </StoreProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  await settle();
  // The payments open in their panel, rendered in a portal on the body.
  return document.body;
};

/** The deposit block's "Amount to return" row: its label, then the amount. */
const amountToReturnRow = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("div")).find((row) => {
    const cells = Array.from(row.children);
    return cells.length === 2 && cells[0]?.textContent === words.amountToReturn;
  });

/** Opens the return dialog from its button, and reads the amount it is filled with. */
const openReturn = async (container: HTMLElement) => {
  const button = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
    (candidate) => candidate.textContent?.trim() === words.returnDeposit,
  );
  assert.ok(button, "the Return deposit button");
  assert.equal(button.disabled, false, "the Return deposit button is usable");
  act(() => button.click());
  await settle();
  const input = document.querySelector<HTMLInputElement>(
    `[role="dialog"] input[aria-label="${words.amountToReturn}"]`,
  );
  assert.ok(input, "the amount to return");
  return input.value;
};

test("a deposit taken by capturing the card hold can be given back, the dialog filled with it", async () => {
  const container = await render(CAPTURED);
  const row = amountToReturnRow(container);
  assert.ok(row, "the amount still to return");
  assert.equal(row.children[1]?.textContent, "€100.00");
  assert.equal(await openReturn(container), "100.00");
});

test("the damages taken off it are those in the reservation's currency", async () => {
  const container = await render([
    ...CAPTURED,
    payment({ type: "damage", amount: "30.00" }),
    payment({
      type: "damage",
      method: "stripe",
      amount: "50.00",
      currency: "USD",
      stripePaymentIntentId: "pi_section_damage",
    }),
  ]);
  assert.equal(await openReturn(container), "70.00");
});

test("damages that reach the deposit leave a part to give back, as the server allows", async () => {
  const container = await render([...CAPTURED, payment({ type: "damage", amount: "100.00" })]);
  // Nothing is suggested once the damages take it all, but the return stays open.
  assert.equal(await openReturn(container), "");
});

test("a request records money and its deposit like a booking (prod)", async () => {
  const container = await render([], { status: "pending" });
  const labels = Array.from(container.querySelectorAll<HTMLElement>("button")).map(
    (button) => button.getAttribute("aria-label") ?? button.textContent?.trim() ?? "",
  );
  assert.ok(labels.includes(words.recordRental), "the rental's record button");
  assert.ok(labels.includes(words.recordDeposit), "the deposit's record button");
  const footer = container.querySelector<HTMLButtonElement>(
    '[data-attr="reservation-detail.ledger-record-payment"]',
  );
  assert.ok(footer, "the panel's Record a payment");
  assert.equal(footer.disabled, false);
});
