import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { ProcessorError } from "../contract";
import { readCredentials } from "../manifest";
import { checkoutInput, describeProcessor } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { mercadopago } from "./mercadopago";
import { mercadopagoManifest } from "./mercadopago.manifest";

const accessToken = "APP_USR-7234567890123456-081410-a1b2c3d4e5f60718293a4b5c6d7e8f90-1858095454";
const ORDER = "ORD01J49MMW3SSBK5PSV3DFR32959";
const order = (status: string, extra: object = {}) => ({
  body: {
    id: ORDER,
    type: "online",
    status,
    total_amount: "125.00",
    country_code: "BRA",
    currency: "BRL",
    ...extra,
  },
});
const opened = (extra: object = {}) =>
  order("created", {
    checkout_url: `https://www.mercadopago.com.br/checkout/v1/redirect?order_id=${ORDER}`,
    ...extra,
  });
const payments = (...all: Array<[id: string, status: string]>) => ({
  transactions: {
    payments: all.map(([id, status]) => ({ id, status, amount: "125.00", paid_amount: "120.00" })),
  },
});
const methods = (...types: string[]) => ({
  body: types.map((type) => ({ id: type, payment_type_id: type, status: "active" })),
});

const METHODS = "GET /v1/payment_methods";
const OPEN = "POST /v1/orders";
const READ = `GET /v1/orders/${ORDER}`;
const CLOSE = `POST /v1/orders/${ORDER}/cancel`;

const REFUND = `POST /v1/orders/${ORDER}/refund`;

describeProcessor({
  processor: mercadopago,
  credentials: { accessToken },
  secret: accessToken,
  checkoutId: ORDER,
  currency: "BRL",
  create: { [METHODS]: methods("credit_card", "ticket"), [OPEN]: opened() },
  opens: OPEN,
  open: { [READ]: order("created") },
  paid: {
    [READ]: order("processed", payments(["PAY01REFUSED", "failed"], ["PAY01", "processed"])),
  },
  closed: ["canceled", "expired", "failed"].map((status) => ({ [READ]: order(status) })),
  unknown: { [READ]: order("something_new") },
  close: { calls: { [CLOSE]: order("canceled") }, closes: CLOSE },
  refund: {
    paymentId: "PAY01",
    give: { calls: { [REFUND]: { status: 201, body: {} } }, asks: REFUND },
    list: {
      [READ]: order("processed", {
        transactions: {
          refunds: [
            { id: "REF01", status: "processed", amount: "30.00" },
            { id: "REF02", status: "processing", amount: "10.00" },
            { id: "REF03", status: "failed", amount: "20.00" },
            { id: "REF04", status: "something_new", amount: "5.00" },
          ],
        },
      }),
    },
  },
});

describe("Mercado Pago", () => {
  afterEach(() => mock.restoreAll());

  const sentOrder = async (currency: string, ...types: string[]) => {
    mock.restoreAll();
    const sent = fakeApi({ [METHODS]: methods(...types), [OPEN]: opened({ currency }) });
    await mercadopago.createCheckout({ accessToken }, checkoutInput(currency));
    return { body: JSON.parse(sent[1]?.body ?? "{}"), headers: sent[1]?.headers };
  };

  test("reads the token of an application, not its public key nor an older test token", () => {
    const reads = (value: string) => readCredentials(mercadopagoManifest, { accessToken: value });
    assert.ok(reads(accessToken));
    assert.equal(reads("APP_USR-7d3cd2a1-1111-2222-3333-444455556666"), null);
    assert.equal(reads(accessToken.replace("APP_USR-", "TEST-")), null);
  });

  test("never offers what is paid later, and a transfer only where it is instant", async () => {
    const types = ["credit_card", "ticket", "atm", "bank_transfer", "digital_currency", "ticket"];
    const refused = async (currency: string) =>
      (await sentOrder(currency, ...types)).body.config.payment_method.not_allowed_types;
    assert.deepEqual(await refused("BRL"), ["ticket", "atm", "digital_currency"]);
    assert.deepEqual(await refused("COP"), ["ticket", "atm", "digital_currency"]);
    assert.deepEqual(await refused("MXN"), ["ticket", "atm", "bank_transfer", "digital_currency"]);
    const { body } = await sentOrder("CLP", "credit_card", "account_money");
    assert.equal(body.config.payment_method, undefined);
  });

  test("an order says its amount, its end and its reference as Mercado Pago reads them", async () => {
    const { body, headers } = await sentOrder("BRL", "credit_card");
    assert.equal(body.total_amount, "125");
    assert.equal(body.items[0].unit_price, "125");
    assert.equal(body.expiration_time, "PT30M");
    assert.equal(headers?.get("x-idempotency-key"), "pay_louez_0123456789a");
    assert.equal((await sentOrder("CLP", "credit_card")).body.total_amount, "12500");
    assert.equal((await sentOrder("COP", "credit_card")).body.total_amount, "125");
  });

  test("a refund names its payment, its amount and its own key", async () => {
    const sent = fakeApi({ [REFUND]: { status: 201, body: {} } });
    const payment = { checkoutId: ORDER, paymentId: "PAY01", currency: "COP" };
    const request = { ...payment, amountMinor: 3_000_000, reference: "ref_1" };
    await mercadopago.refunds?.give({ accessToken }, request);
    assert.deepEqual(JSON.parse(sent[0]?.body ?? "{}"), {
      transactions: [{ id: "PAY01", amount: "30000" }],
    });
    assert.equal(sent[0]?.headers.get("x-idempotency-key"), "ref_1");
  });

  test("a page in another currency than the store's is given to nobody", async () => {
    fakeApi({ [METHODS]: methods("credit_card"), [OPEN]: opened({ currency: "ARS" }) });
    await assert.rejects(
      mercadopago.createCheckout({ accessToken }, checkoutInput("BRL")),
      (error) => error instanceof ProcessorError && error.kind === "refused",
    );
  });

  test("an open order is gone back to on its country's site, one under review is not", async () => {
    const url = async (answer: object) => {
      mock.restoreAll();
      fakeApi({ [READ]: answer });
      const read = await mercadopago.readCheckout({ accessToken }, ORDER);
      return read.state === "open" ? read.url : read.state;
    };
    const page = `/checkout/v1/redirect?order_id=${ORDER}`;
    assert.equal(await url(order("created")), `https://www.mercadopago.com.br${page}`);
    assert.equal(
      await url(order("action_required", { currency: "CLP" })),
      `https://www.mercadopago.cl${page}`,
    );
    assert.equal(await url(order("processing")), null);
  });

  test("money given back since was still taken, for what the store asked", async () => {
    fakeApi({ [READ]: order("refunded", payments(["PAY01", "refunded"])) });
    assert.deepEqual(await mercadopago.readCheckout({ accessToken }, ORDER), {
      state: "paid",
      payment: { id: "PAY01", amountMinor: 12_500, currency: "BRL", paidAt: null },
    });
  });

  test("a wrong token is told apart, though Mercado Pago answers 400 to it", async () => {
    fakeApi({ [METHODS]: { status: 400, body: { message: "invalid_token" } } });
    await assert.rejects(
      mercadopago.createCheckout({ accessToken }, checkoutInput("BRL")),
      (error) => error instanceof ProcessorError && error.kind === "unauthorized",
    );
  });

  test("says when the account is of another country than the store's currency", async () => {
    const user = { id: 1, nickname: "TIENDA", site_id: "MLA" };
    fakeApi({
      "GET /users/me": [
        { body: { ...user, tags: ["normal"] } },
        { body: { ...user, tags: ["test_user"] } },
      ],
    });
    assert.deepEqual(await mercadopago.checkAccount({ accessToken }, "ARS"), {
      mode: "live",
      name: "TIENDA",
      pending: null,
    });
    const other = await mercadopago.checkAccount({ accessToken }, "BRL");
    assert.equal(other.mode, "test");
    assert.equal(other.pending, "no_payment_method");
  });
});
