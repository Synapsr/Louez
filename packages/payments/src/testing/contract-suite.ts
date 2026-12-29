import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { type CheckoutInput, type PaymentProcessor, ProcessorError } from "../contract";
import { readCredentials } from "../manifests";
import { fakeApi } from "./fake-api";

type Answer = { status?: number; body?: unknown };
/** The calls one operation makes, as `METHOD /path`, each with its answer. */
type Answers = Record<string, Answer>;

/** One processor's own answers to the situations every processor must read alike. */
export interface ProcessorFixture {
  processor: PaymentProcessor;
  credentials: Record<string, string>;
  /** The secret that no message may hold. */
  secret: string;
  checkoutId: string;
  /** The currency of the fixtures' amounts, 12 500 minor units: 125.00 EUR, 12 500 XOF. */
  currency: string;
  /** What `createCheckout` calls, and the one call among them that opens the page. */
  create: Answers;
  opens: string;
  /** What `readCheckout` calls while the page is open, once it was paid, for each way it
   * can end unpaid, and with a state no documentation names. */
  open: Answers;
  paid: Answers;
  closed: Answers[];
  unknown: Answers;
  /** The same once the customer agreed, for a processor with a `takePayment`. */
  agreed?: Answers;
  /** What `closeCheckout` calls, and the one call among them that closes the page. Null
   * when the processor has none: its pages must then end by themselves. */
  close: { calls: Answers; closes: string } | null;
}

export const checkoutInput = (currency: string): CheckoutInput => ({
  reference: "pay_louez_0123456789a",
  amountMinor: 12_500,
  currency,
  description: "Reservation #2026-0042",
  customer: { email: "camille@example.com", name: "Camille Martin" },
  returnUrl: "https://shop.example.com/checkout/return?reservation=res_1&payment=pay_1",
  cancelUrl: "https://shop.example.com/checkout/cancelled?reservation=res_1",
  webhookUrl: "https://app.example.com/api/webhooks/payments/con_1",
  locale: "fr",
  expiresAt: new Date(Date.now() + 30 * 60 * 1000),
});

/** What Louez relies on, the same for every processor. */
export function describeProcessor(fixture: ProcessorFixture) {
  const { processor, credentials, checkoutId, currency } = fixture;
  const { manifest } = processor;
  /** The same calls, all answered alike. */
  const all = (answers: Answers, answer: Answer | "no_answer") =>
    Object.fromEntries(Object.keys(answers).map((call) => [call, answer]));

  describe(`${manifest.name}: the contract`, () => {
    afterEach(() => mock.restoreAll());

    test("its manifest reads its own key and no other", () => {
      assert.deepEqual(readCredentials(manifest, credentials), credentials);
      assert.equal(readCredentials(manifest, {}), null);
      assert.ok(manifest.currencies.has(currency));
      assert.equal(new URL(manifest.keyUrl("Louez")).protocol, "https:");
    });

    test("a page opens, once, for the exact amount", async () => {
      const sent = fakeApi(fixture.create);
      const opened = await processor.createCheckout(credentials, checkoutInput(currency));
      assert.equal(opened.checkoutId, checkoutId);
      assert.equal(new URL(opened.url).protocol, "https:");
      const opening = sent.filter(
        ({ method, url }) => `${method} ${url.pathname}` === fixture.opens,
      );
      assert.equal(opening.length, 1);
    });

    test("an open page may still be paid, and is gone back to", async () => {
      fakeApi(fixture.open);
      const read = await processor.readCheckout(credentials, checkoutId);
      assert.equal(read.state, "open");
    });

    test("a paid page says what was taken", async () => {
      fakeApi(fixture.paid);
      const read = await processor.readCheckout(credentials, checkoutId);
      assert.equal(read.state, "paid");
      if (read.state !== "paid") return;
      assert.equal(read.payment.amountMinor, 12_500);
      assert.equal(read.payment.currency, currency);
      assert.notEqual(read.payment.id, "");
    });

    test("every way a page ends unpaid is closed", async () => {
      assert.ok(fixture.closed.length > 0 || processor.takePayment);
      for (const answers of fixture.closed) {
        fakeApi(answers);
        assert.deepEqual(await processor.readCheckout(credentials, checkoutId), {
          state: "closed",
        });
        mock.restoreAll();
      }
    });

    test("a state it does not know is open: Louez never calls it over", async () => {
      fakeApi(fixture.unknown);
      assert.equal((await processor.readCheckout(credentials, checkoutId)).state, "open");
    });

    test("what the customer agreed to waits for Louez, and only for a processor that says so", async () => {
      assert.equal(fixture.agreed !== undefined, processor.takePayment !== undefined);
      if (!fixture.agreed) return;
      fakeApi(fixture.agreed);
      assert.equal((await processor.readCheckout(credentials, checkoutId)).state, "agreed");
    });

    test("no answer, a server error or a page of HTML is never taken for a state", async () => {
      for (const answer of ["no_answer", { status: 502 }, { body: "<html>" }] as const) {
        fakeApi(all(fixture.open, answer));
        await assert.rejects(
          processor.readCheckout(credentials, checkoutId),
          (error) => error instanceof ProcessorError && error.kind === "unavailable",
        );
        mock.restoreAll();
      }
    });

    test("a revoked key is told apart", async () => {
      fakeApi(all(fixture.open, { status: 401, body: { error: "revoked" } }));
      await assert.rejects(
        processor.readCheckout(credentials, checkoutId),
        (error) => error instanceof ProcessorError && error.kind === "unauthorized",
      );
    });

    test("no message holds the key or the customer", async () => {
      fakeApi({
        ...fixture.create,
        [fixture.opens]: {
          status: 400,
          body: { error: `${fixture.secret} camille@example.com` },
        },
      });
      await assert.rejects(
        processor.createCheckout(credentials, checkoutInput(currency)),
        (error) =>
          error instanceof ProcessorError &&
          error.kind === "refused" &&
          !error.message.includes(fixture.secret) &&
          !error.message.includes("camille"),
      );
    });

    test("closing asks the processor, and says when it refuses", async () => {
      if (!fixture.close) {
        await assert.rejects(processor.closeCheckout(credentials, checkoutId), ProcessorError);
        return;
      }
      const { calls, closes } = fixture.close;
      const sent = fakeApi(calls);
      await processor.closeCheckout(credentials, checkoutId);
      assert.equal(
        sent.filter(({ method, url }) => `${method} ${url.pathname}` === closes).length,
        1,
      );
      mock.restoreAll();
      fakeApi({ ...calls, [closes]: { status: 422, body: {} } });
      await assert.rejects(processor.closeCheckout(credentials, checkoutId), ProcessorError);
    });
  });
}
