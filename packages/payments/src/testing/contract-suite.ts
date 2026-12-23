import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { type CheckoutInput, type PaymentProcessor, ProcessorError } from "../contract";
import { readCredentials } from "../manifests";
import { fakeApi } from "./fake-api";

type Answer = { status?: number; body?: unknown };

/** One processor's own answers to the situations every processor must read alike. */
export interface ProcessorFixture {
  processor: PaymentProcessor;
  credentials: Record<string, string>;
  /** The secret that no message may hold. */
  secret: string;
  checkoutId: string;
  read: string;
  close: string;
  /** What `read` answers while the page is open, once it was paid 125.00 EUR (or INR), and
   * for each way it can end unpaid. */
  open: Answer;
  paid: Answer;
  closed: Answer[];
  /** Every call `createCheckout` makes, with its answer. */
  create: Record<string, Answer>;
  currency: string;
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
      assert.equal(sent.filter(({ method }) => method === "POST").length, 1);
    });

    test("an open page may still be paid", async () => {
      fakeApi({ [fixture.read]: fixture.open });
      const read = await processor.readCheckout(credentials, checkoutId);
      assert.equal(read.state, "open");
    });

    test("a paid page says what was taken", async () => {
      fakeApi({ [fixture.read]: fixture.paid });
      const read = await processor.readCheckout(credentials, checkoutId);
      assert.equal(read.state, "paid");
      if (read.state !== "paid") return;
      assert.equal(read.payment.amountMinor, 12_500);
      assert.equal(read.payment.currency, currency);
      assert.notEqual(read.payment.id, "");
    });

    test("every way a page ends unpaid is closed", async () => {
      for (const answer of fixture.closed) {
        fakeApi({ [fixture.read]: answer });
        assert.deepEqual(await processor.readCheckout(credentials, checkoutId), {
          state: "closed",
        });
        mock.restoreAll();
      }
    });

    test("a status it does not know is open: Louez never calls it over", async () => {
      const body = { ...(fixture.open.body as object), status: "something_new" };
      fakeApi({ [fixture.read]: { body } });
      assert.equal((await processor.readCheckout(credentials, checkoutId)).state, "open");
    });

    test("no answer, a server error or a page of HTML is never taken for a state", async () => {
      for (const answer of ["no_answer", { status: 502 }, { body: "<html>" }] as const) {
        fakeApi({ [fixture.read]: answer });
        await assert.rejects(
          processor.readCheckout(credentials, checkoutId),
          (error) => error instanceof ProcessorError && error.kind === "unavailable",
        );
        mock.restoreAll();
      }
    });

    test("a revoked key is told apart", async () => {
      fakeApi({ [fixture.read]: { status: 401, body: { error: "revoked" } } });
      await assert.rejects(
        processor.readCheckout(credentials, checkoutId),
        (error) => error instanceof ProcessorError && error.kind === "unauthorized",
      );
    });

    test("no message holds the key or the customer", async () => {
      const answers = Object.fromEntries(
        Object.keys(fixture.create).map((call) => [
          call,
          { status: 400, body: { error: `${fixture.secret} camille@example.com` } },
        ]),
      );
      fakeApi(answers);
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
      const sent = fakeApi({ [fixture.close]: [{ body: {} }, { status: 422, body: {} }] });
      await processor.closeCheckout(credentials, checkoutId);
      assert.equal(sent.length, 1);
      await assert.rejects(processor.closeCheckout(credentials, checkoutId), ProcessorError);
    });
  });
}
