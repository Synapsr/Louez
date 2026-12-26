import assert from "node:assert/strict";
import { test } from "node:test";

import {
  type CheckoutState,
  type PaymentProcessor,
  ProcessorError,
  type ProcessorPayment,
  PROCESSOR_MANIFESTS,
} from "@louez/payments";

import { readPage } from "./read-page";

const PAYMENT: ProcessorPayment = { id: "pay", amountMinor: 100, currency: "EUR", paidAt: null };
const PAGE = { state: "open", url: "https://pay.test/1" } as const;
const PAID = { state: "paid", payment: PAYMENT } as const;

/** A processor whose page goes through `states`, one per read, and what was asked of it. */
const processorOf = (states: CheckoutState[], calls: Partial<PaymentProcessor> = {}) => {
  const asked: string[] = [];
  let turn = 0;
  const processor: PaymentProcessor = {
    manifest: PROCESSOR_MANIFESTS.paypal,
    checkAccount: async () => ({ mode: "live", name: null, pending: null }),
    createCheckout: async () => ({ checkoutId: "1", url: PAGE.url }),
    readCheckout: async () => states[Math.min(turn++, states.length - 1)] ?? { state: "closed" },
    closeCheckout: async () => void asked.push("close"),
    ...calls,
  };
  return { processor, asked };
};
const taking = (states: CheckoutState[], refusal?: ProcessorError) => {
  const { processor, asked } = processorOf(states);
  const takePayment: PaymentProcessor["takePayment"] = async (_key, _page, { hold }) => {
    asked.push(hold ? "hold" : "take");
    if (refusal) throw refusal;
  };
  return { processor: { ...processor, takePayment }, asked };
};
const read = (processor: PaymentProcessor, options = {}) => readPage(processor, {}, "1", options);

test("a page is closed at its processor, and what it says next decides", async () => {
  for (const next of [{ state: "closed" }, PAID, PAGE] as const) {
    const { processor, asked } = processorOf([PAGE, next]);
    assert.deepEqual(await read(processor, { close: true }), next);
    assert.deepEqual(asked, ["close"]);
  }
  const { processor } = processorOf([PAGE], {
    closeCheckout: async () => {
      throw new ProcessorError("refused", "too late");
    },
  });
  assert.deepEqual(await read(processor, { close: true }), PAGE);
});

test("what the customer agreed to is taken for a booking that waits for it", async () => {
  const { processor, asked } = taking([{ state: "agreed", hold: false }, PAID]);
  assert.deepEqual(await read(processor, { take: true }), PAID);
  assert.deepEqual(asked, ["take"]);
});

test("a deposit agreed to is blocked, not taken", async () => {
  const held = {
    state: "held",
    hold: { id: "h_1", amountMinor: 100, currency: "EUR", expiresAt: new Date() },
  } as const;
  const { processor, asked } = taking([{ state: "agreed", hold: true }, held]);
  assert.deepEqual(await read(processor, { take: true }), held);
  assert.deepEqual(asked, ["hold"]);
});

test("for any other it is over, and nothing is taken", async () => {
  for (const options of [{}, { close: true }, { close: true, take: true }]) {
    const { processor, asked } = taking([{ state: "agreed", hold: false }]);
    assert.deepEqual(await read(processor, options), { state: "closed" });
    assert.deepEqual(asked, []);
  }
});

test("a page nobody agreed to yet ends with Louez, and stays open until then", async () => {
  const { processor, asked } = taking([PAGE]);
  assert.deepEqual(await read(processor, { take: true }), PAGE);
  assert.deepEqual(await read(processor, { close: true }), { state: "closed" });
  assert.deepEqual(asked, []);
});

test("one the processor still settles is not over, even closed", async () => {
  const { processor } = taking([{ state: "open", url: null }]);
  assert.deepEqual(await read(processor, { close: true }), { state: "open", url: null });
});

test("a payment refused ends the page; no answer says nothing", async () => {
  const refused = taking(
    [{ state: "agreed", hold: false }],
    new ProcessorError("refused", "declined"),
  );
  assert.deepEqual(await read(refused.processor, { take: true }), { state: "closed" });
  const silent = taking(
    [{ state: "agreed", hold: false }],
    new ProcessorError("unavailable", "no answer"),
  );
  await assert.rejects(read(silent.processor, { take: true }), ProcessorError);
});
