import assert from "node:assert/strict";
import { test } from "node:test";

import { type OfferedProcessor, offeredProcessors } from "./util.payment-processors";

const processor = (patch: Partial<OfferedProcessor>): OfferedProcessor => ({
  key: "mollie",
  name: "Mollie",
  chargesCurrency: true,
  opensInCountry: true,
  connection: null,
  ...patch,
});
const shown = (...processors: OfferedProcessor[]) =>
  offeredProcessors({
    chosen: "stripe_connect",
    currency: "EUR",
    canConnect: true,
    processors,
  }).length;

test("a store sees what serves its currency and its country, and what it already connected", () => {
  const connection = {
    mode: "live" as const,
    accountName: null,
    keyHint: "live_…1234",
    refused: false,
  };
  assert.equal(shown(processor({})), 1);
  assert.equal(shown(processor({ opensInCountry: null })), 1);
  assert.equal(shown(processor({ chargesCurrency: false })), 0);
  assert.equal(shown(processor({ opensInCountry: false })), 0);
  assert.equal(shown(processor({ chargesCurrency: false, connection })), 1);
});
