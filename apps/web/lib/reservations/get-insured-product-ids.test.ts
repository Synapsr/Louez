import assert from "node:assert/strict";
import { mock, test } from "node:test";

test("the PDF and customer account look up only the lines the contract may cover", async () => {
  const calls: unknown[] = [];
  mock.module("@/lib/integrations/tulip/contracts-coverage", {
    namedExports: {
      getTulipCoverageSummary: async (items: unknown) => {
        calls.push(items);
        return { insuredProductIds: ["bike", "legacy"] };
      },
    },
  });
  const { getReservationInsuredProductIds } = await import("./get-insured-product-ids");
  const reservation = {
    tulipContractId: "contract",
    tulipContractStatus: "created",
    items: [
      { productId: "bike", quantity: 1, isCustomItem: false, tulipInsured: true },
      { productId: "bike", quantity: 2, isCustomItem: false, tulipInsured: false },
      { productId: "helmet", quantity: 1, isCustomItem: false, tulipInsured: false },
      { productId: "legacy", quantity: 3, isCustomItem: false, tulipInsured: null },
      { productId: null, quantity: 1, isCustomItem: true, tulipInsured: null },
    ],
  };
  assert.deepEqual(await getReservationInsuredProductIds(reservation), new Set(["bike", "legacy"]));
  assert.deepEqual(
    await getReservationInsuredProductIds({ ...reservation, tulipContractStatus: "cancelled" }),
    new Set(),
  );
  assert.deepEqual(calls, [
    [
      { productId: "bike", quantity: 1 },
      { productId: "legacy", quantity: 3 },
    ],
  ]);
});
