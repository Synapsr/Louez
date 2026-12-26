import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { type CartState, CartProvider, useCartState } from "@/contexts/cart-context";
import { StoreProvider } from "@/contexts/store-context";
import { mount, settle } from "@/lib/testing/dom";
import { getCartStorageKey, parseStoredCart } from "@/lib/utils/util.cart-storage";

// One cart per store: when the store changes under a mounted cart, nothing of
// the former one is shown, or saved, as the new one's.

const stored = (storeSlug: string, productIds: string[], day: number) =>
  JSON.stringify({
    storeSlug,
    lines: productIds.map((productId) => ({ productId, productName: productId, quantity: 1 })),
    period: { startDate: `2030-06-0${day}T07:00:00.000Z`, endDate: "2030-06-20T16:00:00.000Z" },
    pricingMode: "day",
  });

let unmount = () => {};
beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 0 });
  window.localStorage.clear();
});
afterEach(() => {
  unmount();
  mock.timers.reset();
});

for (const [from, to] of [
  [[], ["tent"]],
  [["tent"], []],
] as const) {
  test(`a store's cart of ${from.length} line(s) never passes for the next one's, of ${to.length}`, async () => {
    window.localStorage.setItem(getCartStorageKey("first"), stored("first", [...from], 1));
    window.localStorage.setItem(getCartStorageKey("second"), stored("second", [...to], 2));

    const seen: Array<Pick<CartState, "storeSlug" | "isHydrated" | "isEmpty" | "period">> = [];
    let lines: string[] = [];
    let open: (slug: string) => void = () => {};
    const Probe = () => {
      const { storeSlug, isHydrated, isEmpty, period, items } = useCartState();
      seen.push({ storeSlug, isHydrated, isEmpty, period });
      lines = items.map((item) => item.productId);
      return null;
    };
    const Stores = () => {
      const [slug, setSlug] = useState("first");
      open = setSlug;
      return (
        <StoreProvider storeId={slug} currency="EUR" storeSlug={slug} storeName={slug}>
          <CartProvider>
            <Probe />
          </CartProvider>
        </StoreProvider>
      );
    };
    const queryClient = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
    const written = mock.method(window.Storage.prototype, "setItem");
    ({ unmount } = mount(
      <QueryClientProvider client={queryClient}>
        <Stores />
      </QueryClientProvider>,
    ));
    await settle();
    act(() => open("second"));
    await settle();

    const second = seen.filter((state) => state.storeSlug === "second");
    assert.equal(second[0]?.isHydrated, false, "the new store's cart is not read yet");
    for (const state of second) {
      if (!state.isHydrated) {
        assert.equal(state.isEmpty, false);
        continue;
      }
      assert.equal(state.isEmpty, to.length === 0);
      assert.equal(state.period?.startDate, "2030-06-02T07:00:00.000Z");
    }
    assert.equal(second.at(-1)?.isHydrated, true);
    assert.deepEqual(lines, to);

    const saved = written.mock.calls.filter(
      ({ arguments: [key] }) => key === getCartStorageKey("second"),
    );
    for (const {
      arguments: [, value],
    } of saved) {
      const cart = parseStoredCart(String(value));
      assert.deepEqual(
        cart?.lines.map((line) => line.productId),
        to,
      );
    }
    written.mock.restore();
  });
}
