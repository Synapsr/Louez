import "@/lib/testing/install-dom";
// Before the dialog, which builds the oRPC client with the `fetch` it finds.
import { setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { toastManager } from "@louez/ui";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { deferred, mount, pressKey, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// The refund dialog of a payment taken online: what can be refunded, read from Stripe,
// fills the amount; the amount is judged as it is typed; the summary says what follows.
// A double click sends one refund, a retry here of the same values replays, and nothing
// closes the dialog while a send is out; nothing about a refund is kept in the browser.
// The server's guards read as specified: a refund in progress closes the dialog with
// where to look, the same amount again is asked, and only its button confirms it. A
// refusal stays in the dialog; once a refund is returned, the dialog closes and the
// page's server parts are read again. The store's Stripe balance, when Stripe told it,
// shows in the summary. On a Standard account, an amount past it says what Stripe will
// debit, and goes only once its box is ticked, for the amount shown. On an account the
// platform covers (Express), an amount past it is not sent at all: the dialog offers to
// refund the balance available instead, and, to a member who may, the move to the
// store's own Stripe account in the payment settings; a balance Stripe did not tell
// blocks it too.

let refreshes = 0;
mock.module("next/navigation", {
  namedExports: {
    useRouter: () => ({
      refresh: () => {
        refreshes += 1;
      },
    }),
  },
});

// A link as the page renders it, without the app's router: a click goes nowhere.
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

/** Each offer of the store's own Stripe account counted as viewed. */
const migrationViews: Array<Record<string, unknown>> = [];
mock.module("@/lib/product-analytics/stripe-account-migration-client", {
  namedExports: {
    captureStripeAccountMigrationPromptViewed: (properties: Record<string, unknown>) => {
      migrationViews.push(properties);
    },
  },
});

const captured: Array<Record<string, unknown>> = [];
/** Each `stripe_refund_balance_blocked` sent: one per opening that blocked past the balance. */
const blockedEvents: Array<Record<string, unknown>> = [];
mock.module("@/lib/product-analytics/reservation-analytics-client", {
  namedExports: {
    captureStripeRefundRequested: (properties: Record<string, unknown>) => {
      captured.push(properties);
    },
    captureStripeRefundBalanceBlocked: (properties: Record<string, unknown>) => {
      blockedEvents.push(properties);
    },
  },
});

// Loaded once the analytics are mocked.
const loadDialog = () => import("./stripe-refund-dialog");

const words = messages.dashboard.reservations.payment.stripeRefund;
const PAYMENT = "pay_dialog_000000001";

const preview = (patch: Record<string, unknown> = {}) => ({
  paymentId: PAYMENT,
  reservationId: "res_dialog_000000001",
  number: "2031-0042",
  type: "rental",
  paidAt: "2031-05-20T10:00:00.000Z",
  currency: "EUR",
  paid: "120.00",
  refunded: "0.00",
  inFlight: "0.00",
  refundable: "120.00",
  card: { brand: "visa", last4: "4242" },
  creditNote: false,
  stripeBalance: null,
  ...patch,
});

/**
 * A preview whose store holds `available` on Stripe (null: Stripe did not tell it), on a
 * Standard account, or one whose negative balance the platform would advance.
 */
const withBalance = (available: string | null, platformAdvancesNegativeBalance = false) =>
  preview({ stripeBalance: { available, platformAdvancesNegativeBalance, withheld: false } });

const refundAnswer = (status: "pending" | "succeeded" | "failed") => ({
  refund: {
    id: "op_dialog",
    status,
    detail: status === "pending" ? "processing" : null,
    amount: "45.00",
    currency: "EUR",
    reason: "requested_by_customer",
    createdAt: "2031-06-01T10:00:00.000Z",
    stripeRefundId: null,
    refundPaymentId: null,
    failure: status === "failed" ? { code: "balance_insufficient", message: null } : null,
    creditNote: { status: "not_applicable", number: null, needsCorrection: false },
  },
  paymentId: PAYMENT,
  reservationId: "res_dialog_000000001",
  number: "2031-0042",
});

const answer = (data: unknown) =>
  new Response(JSON.stringify({ json: data }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
const refusal = (code: string, details: Record<string, unknown> = {}) =>
  new Response(
    JSON.stringify({
      json: {
        defined: false,
        code: "CONFLICT",
        status: 409,
        message: "English for agents",
        data: { code, retryable: false, details },
      },
    }),
    { status: 409, headers: { "content-type": "application/json" } },
  );

/** Each refund sent: its body and its idempotency key, answered when the test chooses. */
let sends: Array<{
  body: string;
  key: string | null;
  answer: ReturnType<typeof deferred<Response>>;
}>;
let previewAnswer: () => Response;

beforeEach(() => {
  sends = [];
  captured.length = 0;
  blockedEvents.length = 0;
  migrationViews.length = 0;
  refreshes = 0;
  previewAnswer = () => answer(preview());
  setFetchHandler(async (request) => {
    const endpoint = new URL(request.url).pathname.split("/").at(-1);
    if (endpoint === "previewRefund") return previewAnswer();
    if (endpoint === "refund") {
      const send = {
        body: await request.text(),
        key: request.headers.get("idempotency-key"),
        answer: deferred<Response>(),
      };
      sends.push(send);
      return send.answer.promise;
    }
    return answer(null);
  });
});

let unmount: (() => void) | null = null;
/** The page drops the dialog, as it does once closed; what it sends then has gone out. */
const dropDialog = async () => {
  unmount?.();
  unmount = null;
  await new Promise((resolve) => setTimeout(resolve, 0));
};
afterEach(async () => {
  await dropDialog();
  mock.restoreAll();
});

/**
 * Opens the dialog, for a member who may move the store to its own Stripe account, on a
 * payment of its active account, or not.
 */
const open = async ({ canMoveStripeAccount = true }: { canMoveStripeAccount?: boolean } = {}) => {
  unmount?.();
  const { StripeRefundDialog } = await loadDialog();
  const closed = { count: 0 };
  // No garbage collection timer outlives the test.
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
        <StoreProvider
          storeId="store_dialog"
          currency="EUR"
          storeSlug="dialog-store"
          storeName="Dialog store"
        >
          <QueryClientProvider client={queryClient}>
            <StripeRefundDialog
              paymentId={PAYMENT}
              reservationId="res_dialog_000000001"
              reservationStatus="confirmed"
              customerName="Ada Lovelace"
              canMoveStripeAccount={canMoveStripeAccount}
              onClose={() => {
                closed.count += 1;
              }}
            />
          </QueryClientProvider>
        </StoreProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  // Until Stripe's figures are read: the form, or why there is none.
  for (
    let pass = 0;
    pass < 20 && !document.querySelector('[role="dialog"] form, [role="alert"]');
    pass += 1
  ) {
    await settle();
  }
  return closed;
};

const text = () => document.body.textContent?.replace(/\s+/g, " ") ?? "";
const amountInput = () => {
  const input = document.querySelector<HTMLInputElement>('input[name="amount"]');
  assert.ok(input, "the amount field");
  return input;
};
const submitButton = () => {
  const button = document.querySelector<HTMLButtonElement>('button[type="submit"]');
  assert.ok(button, "the confirm button");
  return button;
};
const submit = () => act(() => submitButton().click());
const balanceBox = () => document.querySelector<HTMLElement>('[role="checkbox"]');
const tickBalanceBox = () => {
  const box = balanceBox();
  assert.ok(box, "the balance confirmation");
  act(() => box.click());
};
const ticked = () => balanceBox()?.getAttribute("aria-checked") === "true";
/** A balance warning as the dialog words it, with its amounts. */
const warning = (key: keyof typeof words.balanceWarning, values: Record<string, string>) =>
  Object.entries(values).reduce(
    (sentence, [name, value]) => sentence.replace(`{${name}}`, value),
    words.balanceWarning[key],
  );
/** What the Enter key in a field does: it submits the form, whatever its button says. */
const submitByKey = () => {
  const form = document.querySelector<HTMLFormElement>('[role="dialog"] form');
  assert.ok(form, "the form");
  act(() => {
    form.dispatchEvent(
      new window.Event("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    );
  });
};
const buttonNamed = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === name,
  );
const blockWords = words.balanceBlock;
const migrationWords = messages.dashboard.stripeAccountMigration;
/** The link to the payment settings, where the store moves to its own Stripe account. */
const migrationLink = () =>
  [...document.querySelectorAll<HTMLAnchorElement>("a")].find(
    (link) => link.textContent === migrationWords.start,
  );
/** The block's sentence, with its amounts. */
const blockSentence = (available: string, amount: string) =>
  blockWords.description.replace("{available}", available).replace("{amount}", amount);
const refundNowLabel = (available: string) =>
  blockWords.refundAvailable.replace("{available}", available);
/** Until the page shows what `shown` waits for, a few renders at most. */
const until = async (shown: () => boolean) => {
  for (let pass = 0; pass < 20 && !shown(); pass += 1) await settle();
};

const recordToasts = () => {
  const toasts: Array<{ title?: unknown; description?: unknown }> = [];
  mock.method(toastManager, "add", (toast: { title?: unknown; description?: unknown }) => {
    toasts.push(toast);
    return "toast";
  });
  return toasts;
};

test("the amount starts at what is refundable, and the button carries it", async () => {
  await open();
  assert.equal(amountInput().value, "120.00");
  assert.match(submitButton().textContent ?? "", /Refund €120\.00/);
});

test("the amount is judged as it is typed: above zero, within what is left, in the currency's decimals", async () => {
  await open();
  typeInto(amountInput(), "0");
  await settle();
  assert.ok(text().includes(words.amountInvalid));
  assert.equal(submitButton().disabled, true);
  typeInto(amountInput(), "130");
  await settle();
  assert.ok(text().includes("At most €120.00 can be refunded."));
  typeInto(amountInput(), "10.005");
  await settle();
  assert.ok(text().includes("A EUR amount has at most 2 decimals."));
  typeInto(amountInput(), "45");
  await settle();
  assert.equal(submitButton().disabled, false);
  assert.match(submitButton().textContent ?? "", /Refund €45\.00/);
});

test("the summary: the card, the payment, what was refunded and stays refundable, and what follows", async () => {
  previewAnswer = () => answer(preview({ refunded: "20.00", paid: "140.00" }));
  await open();
  typeInto(amountInput(), "45");
  await settle();
  const shown = text();
  assert.ok(shown.includes("Visa card ending 4242"));
  assert.ok(shown.includes("#2031-0042 · Ada Lovelace"));
  assert.ok(shown.includes("Rental, €140.00 on"));
  assert.ok(shown.includes(`${words.summary.alreadyRefunded}€20.00`));
  assert.ok(shown.includes(`${words.summary.remainingAfter}€75.00`));
  assert.ok(shown.includes(words.summary.balance));
  assert.ok(shown.includes(words.summary.noMessage));
  assert.ok(shown.includes(words.summary.final));
  // The store issues no invoice for it: no credit note announced.
  assert.ok(!shown.includes(words.summary.creditNote));
});

test("a credit note is announced only when one follows", async () => {
  previewAnswer = () => answer(preview({ creditNote: true }));
  await open();
  assert.ok(text().includes(words.summary.creditNote));
});

test("a payment that cannot be refunded now says why instead of the form", async () => {
  previewAnswer = () => refusal("PAYMENT_DISPUTED");
  await open();
  assert.ok(text().includes(words.errors.disputed));
  assert.equal(document.querySelector('input[name="amount"]'), null);
});

test("a double click sends one refund; a refusal stays in the dialog, nothing was refunded, so the next send is free", async () => {
  const closed = await open();
  typeInto(amountInput(), "45");
  await settle();
  act(() => {
    submitButton().click();
    submitButton().click();
  });
  await settle();
  assert.equal(sends.length, 1);
  const [first] = sends;
  assert.ok(first?.key);
  assert.match(first.body, /"amount":"45\.00"/);
  assert.match(first.body, /"reason":"requested_by_customer"/);
  assert.doesNotMatch(first.body, /confirmRepeat/);

  first.answer.resolve(
    refusal("REFUND_EXCEEDS_REFUNDABLE", { refundable: "30.00", currency: "EUR" }),
  );
  await settle();
  assert.ok(text().includes("At most €30.00 can still be refunded on this payment."));
  assert.equal(closed.count, 0);
  assert.equal(captured.at(-1)?.outcome, "REFUND_EXCEEDS_REFUNDABLE");
  submit();
  await settle();
  assert.equal(sends.length, 2);
  assert.notEqual(sends[1]?.key, first.key);
});

test("while a refund is being sent, nothing closes the dialog", async () => {
  // Before anything is sent, Escape closes it, and it has its close button.
  const idle = await open();
  assert.ok(document.querySelector('button[aria-label="Close"]'));
  const idlePopup = document.querySelector<HTMLElement>('[role="dialog"]');
  assert.ok(idlePopup);
  pressKey(idlePopup, "Escape");
  await settle();
  assert.equal(idle.count, 1);

  const closed = await open();
  submit();
  await settle();
  assert.equal(sends.length, 1);
  const cancel = () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === messages.common.cancel,
    );
  await until(() => cancel()?.disabled === true);
  assert.equal(cancel()?.disabled, true);
  assert.equal(document.querySelector('button[aria-label="Close"]'), null);
  const popup = document.querySelector<HTMLElement>('[role="dialog"]');
  assert.ok(popup);
  pressKey(popup, "Escape");
  await settle();
  assert.equal(closed.count, 0);
  assert.ok(document.querySelector('input[name="amount"]'), "still open");
  sends[0]?.answer.resolve(answer(refundAnswer("succeeded")));
  await settle();
  assert.equal(closed.count, 1);
});

test("an outcome not known: a retry here replays with the same key, and the person is told to check the history", async () => {
  await open();
  typeInto(amountInput(), "20");
  await settle();
  submit();
  await settle();
  sends[0]?.answer.resolve(refusal("OPERATION_OUTCOME_UNKNOWN"));
  await settle();
  assert.ok(text().includes(words.errors.outcomeUnknown));
  submit();
  await settle();
  assert.equal(sends[1]?.key, sends[0]?.key);
  // A code the dialog does not know proves nothing was refunded either.
  sends[1]?.answer.resolve(refusal("RESERVATION_BUSY"));
  await settle();
  assert.ok(text().includes(words.errors.outcomeUnknown));
});

test("another refund of the payment in progress: the dialog closes and says where to look", async () => {
  const toasts = recordToasts();
  const closed = await open();
  submit();
  await settle();
  sends[0]?.answer.resolve(refusal("REFUND_ALREADY_IN_PROGRESS"));
  await settle();
  assert.equal(closed.count, 1);
  assert.equal(toasts[0]?.title, words.toast.alreadyInProgress);
  assert.equal(toasts[0]?.description, words.toast.alreadyInProgressDescription);
});

test("the same amount as a refund made a moment ago is asked; only its button sends it again, confirmed, with a new key", async () => {
  const closed = await open();
  typeInto(amountInput(), "20");
  await settle();
  submit();
  await settle();
  sends[0]?.answer.resolve(
    refusal("REFUND_REPEAT_UNCONFIRMED", {
      refundedAt: "2031-06-01T10:05:00.000Z",
      by: "Grace Hopper",
      amount: "20.00",
      currency: "EUR",
    }),
  );
  await settle();
  assert.equal(closed.count, 0);
  const shown = text();
  assert.ok(shown.includes("A refund of €20.00 was made at"), shown);
  assert.ok(shown.includes("by Grace Hopper. Refund the same amount again?"));
  const again = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === "Refund €20.00 again",
  );
  assert.ok(again);
  act(() => again.click());
  await settle();
  assert.equal(sends.length, 2);
  assert.match(sends[1]?.body ?? "", /"confirmRepeat":true/);
  assert.match(sends[1]?.body ?? "", /"amount":"20\.00"/);
  assert.notEqual(sends[1]?.key, sends[0]?.key);
  sends[1]?.answer.resolve(answer(refundAnswer("succeeded")));
  await settle();
  assert.equal(closed.count, 1);
});

test("the confirmation is the request refused: changed, the warning and its button go, and the new amount goes through the usual checks", async () => {
  await open();
  typeInto(amountInput(), "20");
  await settle();
  submit();
  await settle();
  sends[0]?.answer.resolve(
    refusal("REFUND_REPEAT_UNCONFIRMED", {
      refundedAt: "2031-06-01T10:05:00.000Z",
      by: "Grace Hopper",
      amount: "20.00",
      currency: "EUR",
    }),
  );
  await settle();
  const confirmButton = () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === "Refund €20.00 again",
    );
  assert.ok(confirmButton());
  typeInto(amountInput(), "50");
  await settle();
  assert.equal(confirmButton(), undefined);
  assert.ok(!text().includes("Refund the same amount again?"));
  submit();
  await settle();
  assert.equal(sends.length, 2);
  assert.match(sends[1]?.body ?? "", /"amount":"50\.00"/);
  assert.doesNotMatch(sends[1]?.body ?? "", /confirmRepeat/);
  assert.notEqual(sends[1]?.key, sends[0]?.key);
});

test("nothing about a refund is kept in the browser", async () => {
  const calls: string[] = [];
  for (const storage of [window.sessionStorage, window.localStorage]) {
    for (const method of ["getItem", "setItem", "removeItem"] as const) {
      mock.method(storage, method, (...args: unknown[]) => {
        calls.push(`${method}:${String(args[0])}`);
        return null;
      });
    }
  }
  await open();
  submit();
  await settle();
  sends[0]?.answer.resolve(refusal("OPERATION_OUTCOME_UNKNOWN"));
  await settle();
  submit();
  await settle();
  assert.deepEqual(calls, []);
});

test("once a refund is returned the dialog closes, with what became of it", async () => {
  const toasts: Array<{ title?: unknown; type?: unknown }> = [];
  mock.method(toastManager, "add", (toast: { title?: unknown; type?: unknown }) => {
    toasts.push(toast);
    return "toast";
  });
  const closed = await open();
  typeInto(amountInput(), "45");
  await settle();
  submit();
  await settle();
  sends[0]?.answer.resolve(answer(refundAnswer("pending")));
  await settle();
  assert.equal(closed.count, 1);
  // The invoices and credit notes are read again.
  assert.equal(refreshes, 1);
  assert.deepEqual(
    toasts.map((toast) => [toast.title, toast.type]),
    [[words.toast.pending, "info"]],
  );
  assert.deepEqual(captured, [
    {
      reservationId: "res_dialog_000000001",
      reservationStatus: "confirmed",
      scope: "partial",
      reason: "requested_by_customer",
      outcome: "pending",
    },
  ]);
});

test("a refund Stripe made at once reads succeeded", async () => {
  const toasts = recordToasts();
  const closed = await open();
  submit();
  await settle();
  sends[0]?.answer.resolve(answer(refundAnswer("succeeded")));
  await settle();
  assert.equal(closed.count, 1);
  assert.equal(toasts[0]?.title, words.toast.succeeded);
  assert.equal(captured[0]?.scope, "full");
});

test("a refund Stripe refused once asked reads failed, with why", async () => {
  const toasts = recordToasts();
  const closed = await open();
  submit();
  await settle();
  sends[0]?.answer.resolve(answer(refundAnswer("failed")));
  await settle();
  assert.equal(closed.count, 1);
  assert.equal(toasts[0]?.title, words.toast.failed);
  assert.equal(toasts[0]?.description, words.failures.balance);
  assert.equal(captured[0]?.outcome, "failed");
});

test("the store's available Stripe balance shows in the summary; within it, nothing is asked", async () => {
  previewAnswer = () => answer(withBalance("500.00"));
  await open();
  assert.ok(text().includes(`${words.summary.stripeBalance}€500.00`));
  assert.equal(balanceBox(), null);
  assert.ok(!text().includes(words.balanceWarning.confirm));
  assert.equal(submitButton().disabled, false);
  submit();
  await settle();
  assert.equal(sends.length, 1);
  assert.match(sends[0]?.body ?? "", /"amount":"120\.00"/);
});

test("a refund of exactly the balance asks nothing", async () => {
  previewAnswer = () => answer(withBalance("120.00"));
  await open();
  assert.equal(balanceBox(), null);
  assert.equal(submitButton().disabled, false);
});

test("Stripe could not tell the balance: no line, no warning, the refund goes as before", async () => {
  previewAnswer = () => answer(preview({ stripeBalance: null }));
  await open();
  assert.ok(!text().includes(words.summary.stripeBalance));
  assert.equal(balanceBox(), null);
  submit();
  await settle();
  assert.equal(sends.length, 1);
});

test("past the balance: what Stripe will debit, and the refund goes only once the box is ticked", async () => {
  previewAnswer = () => answer(withBalance("30.00"));
  await open();
  assert.ok(text().includes(`${words.summary.stripeBalance}€30.00`));
  assert.ok(
    text().includes(warning("standard", { available: "€30.00", shortfall: "€90.00" })),
    text(),
  );
  assert.ok(text().includes(words.balanceWarning.confirm));
  assert.equal(ticked(), false);
  assert.equal(submitButton().disabled, true);
  // Not sent, whatever submits the form.
  act(() => {
    submitButton().disabled = false;
    submitButton().click();
  });
  await settle();
  assert.equal(sends.length, 0);

  tickBalanceBox();
  await settle();
  assert.equal(ticked(), true);
  assert.equal(submitButton().disabled, false);
  submit();
  await settle();
  assert.equal(sends.length, 1);
  assert.match(sends[0]?.body ?? "", /"amount":"120\.00"/);
  // The box is the dialog's: the request is the same refund.
  assert.doesNotMatch(sends[0]?.body ?? "", /balance|confirm/i);
});

test("past an empty balance, the whole refund is debited", async () => {
  previewAnswer = () => answer(withBalance("0.00"));
  await open();
  typeInto(amountInput(), "45");
  await settle();
  assert.ok(text().includes(warning("standard", { available: "€0.00", shortfall: "€45.00" })));
  assert.equal(submitButton().disabled, true);
});

test("a balance already negative: the negative balance the refund brings it to", async () => {
  previewAnswer = () => answer(withBalance("-20.00"));
  await open();
  typeInto(amountInput(), "100");
  await settle();
  const [before = "", after = ""] = words.balanceWarning.standardNegative.split("{available}");
  assert.ok(text().includes(before), text());
  assert.ok(text().includes(after.replace("{deficit}", "€120.00")), text());
  assert.equal(submitButton().disabled, true);
  tickBalanceBox();
  await settle();
  assert.equal(submitButton().disabled, false);
});

test("an account the platform covers, within its balance: no warning, no box, the refund goes as usual", async () => {
  previewAnswer = () => answer(withBalance("500.00", true));
  await open();
  assert.ok(text().includes(`${words.summary.stripeBalance}€500.00`));
  assert.ok(!text().includes(blockWords.title));
  assert.equal(balanceBox(), null);
  submit();
  await settle();
  assert.equal(sends.length, 1);
  assert.match(sends[0]?.body ?? "", /"amount":"120\.00"/);
});

test("an account the platform covers, past its balance: blocked, by any button or key, with no box to tick", async () => {
  previewAnswer = () => answer(withBalance("30.00", true));
  await open();
  assert.ok(text().includes(blockWords.title), text());
  assert.ok(text().includes(blockSentence("€30.00", "€120.00")), text());
  // No confirmation lets it through, and the Standard warning is not shown.
  assert.equal(balanceBox(), null);
  assert.ok(!text().includes(words.balanceWarning.confirm));
  assert.ok(!text().includes(warning("standard", { available: "€30.00", shortfall: "€90.00" })));
  assert.equal(submitButton().disabled, true);
  act(() => {
    submitButton().disabled = false;
    submitButton().click();
  });
  await settle();
  submitByKey();
  await settle();
  assert.equal(sends.length, 0);
  assert.deepEqual(captured, []);
});

test("past its balance, the balance available is refunded instead: it fills the amount, which then goes as any", async () => {
  previewAnswer = () => answer(withBalance("30.00", true));
  await open();
  const refundNow = buttonNamed(refundNowLabel("€30.00"));
  assert.ok(refundNow, "the button that refunds the balance available");
  act(() => refundNow.click());
  await settle();
  assert.equal(amountInput().value, "30.00");
  assert.ok(!text().includes(blockWords.title));
  assert.ok(text().includes(`${words.summary.remainingAfter}€90.00`));
  assert.equal(submitButton().disabled, false);
  assert.match(submitButton().textContent ?? "", /Refund €30\.00/);
  // Filled, not sent: the person confirms it.
  assert.equal(sends.length, 0);
  submit();
  await settle();
  assert.equal(sends.length, 1);
  assert.match(sends[0]?.body ?? "", /"amount":"30\.00"/);
  sends[0]?.answer.resolve(answer(refundAnswer("succeeded")));
  await settle();
  assert.equal(captured.at(-1)?.scope, "partial");
  assert.equal(captured.at(-1)?.outcome, "succeeded");
});

test("past an empty or negative balance: blocked, and nothing to refund now", async () => {
  for (const [available, shown] of [
    ["0.00", "€0.00"],
    ["-20.00", "-€20.00"],
  ] as const) {
    previewAnswer = () => answer(withBalance(available, true));
    await open();
    typeInto(amountInput(), "45");
    await settle();
    assert.ok(text().includes(blockWords.title), available);
    assert.ok(text().includes(blockSentence(shown, "€45.00")), text());
    const [before = "", after = ""] = blockWords.refundAvailable.split("{available}");
    assert.equal(
      [...document.querySelectorAll("button")]
        .map((button) => button.textContent ?? "")
        .some((label) => label.startsWith(before) && label.endsWith(after)),
      false,
      "no button refunds the balance now",
    );
    assert.equal(submitButton().disabled, true);
  }
  assert.equal(sends.length, 0);
});

test("past its balance, a member who may is offered the store's own Stripe account, in the payment settings", async () => {
  previewAnswer = () => answer(withBalance("30.00", true));
  await open();
  const link = migrationLink();
  assert.ok(link, "the link to the store's own Stripe account");
  assert.equal(link.getAttribute("href"), "/dashboard/settings/payments");
  // It lifts the limit for new payments only: this one's refund stays on its account.
  assert.ok(text().includes(blockWords.accountMigration), text());
  // No support to contact any more: the move is the store's own.
  assert.ok(!text().toLowerCase().includes("support"), text());
  act(() => link.click());
  await settle();
  assert.equal(sends.length, 0);
});

test("the offer counts as viewed once per opening, however many amounts are blocked", async () => {
  previewAnswer = () => answer(withBalance("30.00", true));
  await open();
  await until(() => migrationViews.length > 0);
  for (const amount of ["20", "100", "45", "10", "60"]) {
    typeInto(amountInput(), amount);
    await settle();
  }
  assert.deepEqual(migrationViews, [{ storeId: "store_dialog", surface: "refund_block" }]);
});

test("no offer to a member without manage_settings, or for a payment on an account the store left", async () => {
  previewAnswer = () => answer(withBalance("30.00", true));
  await open({ canMoveStripeAccount: false });
  assert.ok(text().includes(blockWords.title));
  assert.equal(migrationLink(), undefined);
  assert.ok(!text().includes(blockWords.accountMigration));
  assert.deepEqual(migrationViews, []);
});

test("no offer while the balance is not told: only try again in a moment", async () => {
  previewAnswer = () => answer(withBalance(null, true));
  await open();
  assert.ok(text().includes(words.errors.balanceUnavailable), text());
  assert.equal(migrationLink(), undefined);
  assert.deepEqual(migrationViews, []);
});

test("an account the platform covers whose balance Stripe did not tell: nothing is sent, try again in a moment", async () => {
  previewAnswer = () => answer(withBalance(null, true));
  await open();
  assert.ok(text().includes(words.errors.balanceUnavailable), text());
  assert.ok(!text().includes(words.summary.stripeBalance));
  assert.equal(balanceBox(), null);
  assert.equal(submitButton().disabled, true);
  typeInto(amountInput(), "1");
  await settle();
  assert.ok(text().includes(words.errors.balanceUnavailable));
  assert.equal(submitButton().disabled, true);
  submitByKey();
  await settle();
  assert.equal(sends.length, 0);
});

test("a Standard account whose balance Stripe did not tell: no line, no warning, the refund goes", async () => {
  previewAnswer = () => answer(withBalance(null, false));
  await open();
  assert.ok(!text().includes(words.summary.stripeBalance));
  assert.ok(!text().includes(words.errors.balanceUnavailable));
  assert.equal(balanceBox(), null);
  submit();
  await settle();
  assert.equal(sends.length, 1);
});

test("refused for the balance by the server: what it holds, nothing refunded, and the next send is free", async () => {
  const closed = await open();
  typeInto(amountInput(), "45");
  await settle();
  submit();
  await settle();
  sends[0]?.answer.resolve(
    refusal("REFUND_EXCEEDS_AVAILABLE_BALANCE", {
      available: "30.00",
      requested: "45.00",
      currency: "EUR",
    }),
  );
  await settle();
  assert.ok(text().includes(blockSentence("€30.00", "€45.00")), text());
  assert.equal(closed.count, 0);
  assert.equal(captured.at(-1)?.outcome, "refused_balance");
  typeInto(amountInput(), "30");
  await settle();
  submit();
  await settle();
  assert.equal(sends.length, 2);
  assert.notEqual(sends[1]?.key, sends[0]?.key);
  assert.match(sends[1]?.body ?? "", /"amount":"30\.00"/);
});

test("a balance withheld from the person: said, never shown nor blocked; refused, the amount asked only", async () => {
  previewAnswer = () =>
    answer(
      preview({
        stripeBalance: { available: null, platformAdvancesNegativeBalance: true, withheld: true },
      }),
    );
  const closed = await open();
  assert.ok(text().includes(words.balanceWithheld), text());
  assert.ok(!text().includes(blockWords.title));
  assert.equal(migrationLink(), undefined);
  typeInto(amountInput(), "45");
  await settle();
  submit();
  await settle();
  assert.equal(sends.length, 1, "the refund itself checks the balance");
  sends[0]?.answer.resolve(
    refusal("REFUND_EXCEEDS_AVAILABLE_BALANCE", {
      available: null,
      requested: "45.00",
      currency: "EUR",
    }),
  );
  await settle();
  assert.ok(
    text().includes(words.errors.exceedsWithheldBalance.replace("{amount}", "€45.00")),
    text(),
  );
  assert.equal(closed.count, 0);
  assert.equal(captured.at(-1)?.outcome, "refused_balance");
});

test("the server could not read the balance: nothing refunded, try again in a moment, with a new request", async () => {
  await open();
  submit();
  await settle();
  sends[0]?.answer.resolve(refusal("REFUND_BALANCE_UNAVAILABLE"));
  await settle();
  assert.ok(text().includes(words.errors.balanceUnavailable), text());
  assert.equal(captured.at(-1)?.outcome, "REFUND_BALANCE_UNAVAILABLE");
  submit();
  await settle();
  assert.equal(sends.length, 2);
  assert.notEqual(sends[1]?.key, sends[0]?.key);
});

test("a new amount is confirmed again; within the balance the warning goes and the refund goes directly", async () => {
  previewAnswer = () => answer(withBalance("30.00"));
  await open();
  tickBalanceBox();
  await settle();
  assert.equal(submitButton().disabled, false);

  typeInto(amountInput(), "100");
  await settle();
  assert.ok(text().includes(warning("standard", { available: "€30.00", shortfall: "€70.00" })));
  assert.equal(ticked(), false, "ticked for another amount");
  assert.equal(submitButton().disabled, true);

  // Back to the amount ticked: still to confirm again.
  typeInto(amountInput(), "120");
  await settle();
  assert.equal(ticked(), false);
  assert.equal(submitButton().disabled, true);

  typeInto(amountInput(), "30");
  await settle();
  assert.equal(balanceBox(), null);
  assert.ok(!text().includes(words.balanceWarning.confirm));
  assert.equal(submitButton().disabled, false);
  submit();
  await settle();
  assert.equal(sends.length, 1);
  assert.match(sends[0]?.body ?? "", /"amount":"30\.00"/);
});

test("past the balance, the same amount as a refund a moment ago: both confirmations, each its own", async () => {
  previewAnswer = () => answer(withBalance("10.00"));
  await open();
  typeInto(amountInput(), "20");
  await settle();
  tickBalanceBox();
  await settle();
  submit();
  await settle();
  sends[0]?.answer.resolve(
    refusal("REFUND_REPEAT_UNCONFIRMED", {
      refundedAt: "2031-06-01T10:05:00.000Z",
      by: "Grace Hopper",
      amount: "20.00",
      currency: "EUR",
    }),
  );
  await settle();
  const again = () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === "Refund €20.00 again",
    );
  assert.ok(again());
  // The balance warning stays, ticked, for the same amount.
  assert.equal(ticked(), true);
  assert.equal(again()?.disabled, false);

  // Unticked, neither sends.
  tickBalanceBox();
  await settle();
  assert.equal(ticked(), false);
  assert.equal(again()?.disabled, true);
  assert.equal(submitButton().disabled, true);

  tickBalanceBox();
  await settle();
  const button = again();
  assert.ok(button);
  act(() => button.click());
  await settle();
  assert.equal(sends.length, 2);
  assert.match(sends[1]?.body ?? "", /"confirmRepeat":true/);
  assert.match(sends[1]?.body ?? "", /"amount":"20\.00"/);
});

test("blocked past the balance: one event once the dialog is gone, however many amounts are typed", async () => {
  previewAnswer = () => answer(withBalance("30.00", true));
  await open();
  for (const amount of ["100", "45", "31", "20", "50"]) {
    typeInto(amountInput(), amount);
    await settle();
  }
  // Nothing while the dialog is open.
  assert.deepEqual(blockedEvents, []);
  await dropDialog();
  assert.deepEqual(blockedEvents, [
    {
      reservationId: "res_dialog_000000001",
      reservationStatus: "confirmed",
      currency: "EUR",
      // The first amount blocked: the refundable one the dialog opens with.
      requestedMinor: 12_000,
      availableMinor: 3_000,
      outcome: "closed",
    },
  ]);
});

test("blocked, then the balance refunded instead: partial_refund, whatever else was clicked", async () => {
  previewAnswer = () => answer(withBalance("30.00", true));
  await open();
  const refundNow = buttonNamed(refundNowLabel("€30.00"));
  assert.ok(refundNow);
  act(() => refundNow.click());
  await settle();
  submit();
  await settle();
  sends[0]?.answer.resolve(answer(refundAnswer("succeeded")));
  await settle();
  // Back past the balance, then the move: the balance refunded still stands.
  typeInto(amountInput(), "60");
  await settle();
  const link = migrationLink();
  assert.ok(link);
  act(() => link.click());
  await dropDialog();
  assert.equal(blockedEvents.length, 1);
  assert.equal(blockedEvents[0]?.outcome, "partial_refund");
  assert.equal(blockedEvents[0]?.requestedMinor, 12_000);
});

test("blocked, then the move to the store's own Stripe account: account_migration_opened", async () => {
  previewAnswer = () => answer(withBalance("-20.00", true));
  await open();
  const link = migrationLink();
  assert.ok(link);
  act(() => link.click());
  act(() => link.click());
  await dropDialog();
  assert.deepEqual(
    blockedEvents.map(({ outcome, requestedMinor, availableMinor }) => ({
      outcome,
      requestedMinor,
      availableMinor,
    })),
    [{ outcome: "account_migration_opened", requestedMinor: 12_000, availableMinor: -2_000 }],
  );
});

test("no event when nothing was blocked past the balance: Standard, within it, or a balance not told", async () => {
  for (const shown of [
    withBalance("30.00", false),
    withBalance("500.00", true),
    withBalance(null, true),
    preview({ stripeBalance: null }),
  ]) {
    previewAnswer = () => answer(shown);
    await open();
    await dropDialog();
  }
  assert.deepEqual(blockedEvents, []);
});
