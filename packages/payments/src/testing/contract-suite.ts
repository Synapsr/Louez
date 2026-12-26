import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { type CheckoutInput, type PaymentProcessor, ProcessorError } from "../contract";
import { readCredentials } from "../manifests";
import { fakeApi, type SentRequest } from "./fake-api";

type Answer = { status?: number; body?: unknown } | "no_answer";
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
  /** Null for one that only takes deposits. */
  paid: Answers | null;
  closed: Answers[];
  unknown: Answers;
  /** The same once the customer agreed, for a processor with a `takePayment`. */
  agreed?: Answers;
  /** What `closeCheckout` calls, and the one call among them that closes the page. Null
   * when the processor has none: its pages must then end by themselves. */
  close: { calls: Answers; closes: string } | null;
  /** How it keeps a deposit on a card: for a manifest whose `deposit` is `hold` or `imprint`. */
  hold?: HoldFixture;
  /** How it gives a deposit back: for a manifest whose `deposit` is `refund`. */
  refund?: RefundFixture;
}

/** One call Louez makes, with every answer it needs on its way. */
type Step = { calls: Answers; asks: string };

interface HoldFixture {
  /** The page's id, where a page that blocks an amount has another than one that takes it. */
  checkoutId?: string;
  holdId: string;
  /** What `createCheckout` calls for a page that blocks the amount. */
  create: Step;
  /** What `readCheckout` calls once the card holds the 12 500 minor units. */
  held: Answers;
  /** What `holds.read` calls while they are blocked, once 3 000 of them were taken, for each
   * way nothing is blocked any more, and with a state no documentation names. */
  live: Answers;
  captured: Answers;
  /** The same while the processor charges what was taken: for an `imprint`. */
  collecting?: Answers;
  /** Null when the processor does not say how much it took. */
  capturedMinor: 3_000 | null;
  released: Answers[];
  unknown: Answers;
  capture: Step;
  release: Step;
}

interface RefundFixture {
  paymentId: string;
  give: Step;
  /** What `refunds.list` calls: 3 000 minor units given back, then 1 000 on their way, then
   * 2 000 that failed, then 500 in a state no documentation names. */
  list: Answers;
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

export const proof = {
  name: "wheel.jpg",
  type: "image/jpeg",
  bytes: new Uint8Array([0xff, 0xd8, 0xff]),
};
export const claim = { reason: "Bent wheel", proof };

/** What Louez relies on, the same for every processor. */
export function describeProcessor(fixture: ProcessorFixture) {
  const { processor, credentials, checkoutId, currency } = fixture;
  const { manifest } = processor;
  const keepsOnCard = manifest.deposit === "hold" || manifest.deposit === "imprint";
  const pageInput = (): CheckoutInput => ({
    ...checkoutInput(currency),
    ...(manifest.depositOnly ? { hold: true } : {}),
  });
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
      const opened = await processor.createCheckout(credentials, pageInput());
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
      assert.equal(fixture.paid === null, manifest.depositOnly === true);
      if (!fixture.paid) return;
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
        processor.createCheckout(credentials, pageInput()),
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

    test("it does what its manifest says of a deposit, and nothing else", () => {
      assert.equal(processor.holds !== undefined, keepsOnCard);
      assert.equal(processor.refunds !== undefined, manifest.deposit === "refund");
      assert.equal(fixture.hold !== undefined, keepsOnCard);
      assert.equal(fixture.hold?.collecting !== undefined, manifest.deposit === "imprint");
      assert.equal(fixture.refund !== undefined, manifest.deposit === "refund");
    });
  });

  const asked = (sent: SentRequest[], call: string) =>
    sent.filter(({ method, url }) => `${method} ${url.pathname}` === call).length;
  /** Sent once whatever comes back, and a refusal is said. */
  const isAskedOnce = async ({ calls, asks }: Step, ask: () => Promise<unknown>) => {
    const sent = fakeApi(calls);
    await ask();
    assert.equal(asked(sent, asks), 1);
    mock.restoreAll();
    for (const [answer, kind] of [
      [{ status: 422, body: {} }, "refused"],
      ["no_answer", "unavailable"],
    ] as const) {
      const again = fakeApi({ ...calls, [asks]: answer });
      await assert.rejects(ask, (error) => error instanceof ProcessorError && error.kind === kind);
      assert.equal(asked(again, asks), 1);
      mock.restoreAll();
    }
  };

  const { hold: held, refund: given } = fixture;
  const { holds, refunds } = processor;
  if (held && holds) {
    const page = held.checkoutId ?? checkoutId;
    const reference = { checkoutId: page, holdId: held.holdId, currency };
    const stateOf = (answers: Answers) => {
      mock.restoreAll();
      fakeApi(answers);
      return holds.read(credentials, reference);
    };

    describe(`${manifest.name}: a deposit blocked on the card`, () => {
      afterEach(() => mock.restoreAll());

      test("a page opens that only blocks the amount", async () => {
        const sent = fakeApi(held.create.calls);
        const input = { ...checkoutInput(currency), hold: true };
        const opened = await processor.createCheckout(credentials, input);
        assert.equal(opened.checkoutId, page);
        assert.equal(asked(sent, held.create.asks), 1);
      });

      test("a blocked amount is held, never paid, and says until when", async () => {
        fakeApi(held.held);
        const read = await processor.readCheckout(credentials, page);
        assert.equal(read.state, "held");
        if (read.state !== "held") return;
        assert.equal(read.hold.id, held.holdId);
        assert.equal(read.hold.amountMinor, 12_500);
        assert.equal(read.hold.currency, currency);
        assert.ok(read.hold.expiresAt.getTime() > Date.now() + 86_400_000);
      });

      test("a hold is live, taken or released, and live when nobody knows", async () => {
        assert.deepEqual(await stateOf(held.live), { state: "held" });
        assert.deepEqual(await stateOf(held.captured), {
          state: "captured",
          amountMinor: held.capturedMinor,
        });
        for (const answers of held.released) {
          assert.deepEqual(await stateOf(answers), { state: "released" });
        }
        assert.deepEqual(await stateOf(held.unknown), { state: "held" });
        if (held.collecting) {
          assert.deepEqual(await stateOf(held.collecting), { state: "collecting" });
        }
      });

      test("taking and releasing are asked once", async () => {
        await isAskedOnce(held.capture, () => holds.capture(credentials, reference, 3_000, claim));
        if (manifest.asksProof) {
          const sent = fakeApi({});
          await assert.rejects(
            holds.capture(credentials, reference, 3_000, { ...claim, proof: null }),
            (error) => error instanceof ProcessorError && error.kind === "refused",
          );
          assert.equal(sent.length, 0);
          mock.restoreAll();
        }
        await isAskedOnce(held.release, () => holds.release(credentials, reference));
      });
    });
  }

  if (given && refunds) {
    const payment = { checkoutId, paymentId: given.paymentId, currency };

    describe(`${manifest.name}: a deposit paid, then given back`, () => {
      afterEach(() => mock.restoreAll());

      test("a refund is asked once", async () => {
        const request = { ...payment, amountMinor: 3_000, reference: "ref_louez_0123456789a" };
        await isAskedOnce(given.give, () => refunds.give(credentials, request));
      });

      test("every refund is listed, with what became of it", async () => {
        fakeApi(given.list);
        const listed = await refunds.list(credentials, payment);
        assert.deepEqual(
          listed.map(({ amountMinor, state }) => [amountMinor, state]),
          [
            [3_000, "given"],
            [1_000, "pending"],
            [2_000, "failed"],
            [500, "pending"],
          ],
        );
        assert.equal(new Set(listed.map(({ id }) => id)).size, 4);
      });
    });
  }
}
