import "@/lib/testing/install-dom";
// Before the page, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { act, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Window as HappyWindow } from "happy-dom";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { QuickAddProvider } from "@/components/storefront/product/quick-add-provider";
import { HeaderSearchCapsule } from "@/components/storefront/shell/header-search-capsule";
import { CartProvider, useCartActions, useCartState } from "@/contexts/cart-context";
import { StoreProvider } from "@/contexts/store-context";
import type { ProductPageBooking, ProductPageProduct } from "@/lib/storefront/product-page.loader";
import { mount, settle, tick } from "@/lib/testing/dom";
import { getCartStorageKey } from "@/lib/utils/util.cart-storage";
import type { RentalPeriodRules } from "@/lib/utils/util.rental-period";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import { BookingPanelView, type BookingPanelViewProps } from "./booking-panel-view";

// The page's own link, as the router gives it.
let search = "";
mock.module("next/navigation", {
  namedExports: {
    useSearchParams: () => new URLSearchParams(search),
    useRouter: () => ({ push: () => {}, replace: () => {} }),
    usePathname: () => "/",
  },
});

// Confirms these dates as the page mounts: a page's effects run before the
// cart around it reads its storage.
let confirmedOnMount: { startDate: string; endDate: string } | null = null;
const ConfirmingView = (props: BookingPanelViewProps) => {
  const { setPeriodOverride } = props;
  useEffect(() => {
    if (!confirmedOnMount) return;
    const { startDate, endDate } = confirmedOnMount;
    confirmedOnMount = null;
    cartReadOnConfirm = cart.isHydrated;
    setPeriodOverride({ start: new Date(startDate), end: new Date(endDate) });
  }, [setPeriodOverride]);
  return <BookingPanelView {...props} />;
};
mock.module("./booking-panel-view", { namedExports: { BookingPanelView: ConfirmingView } });

let BookingPanel: typeof import("./booking-panel").BookingPanel;
before(async () => {
  ({ BookingPanel } = await import("./booking-panel"));
});

// The dates confirmed on a product page, beside the header's. An empty cart
// takes them, so the header and the next product show them. A cart with lines,
// or one not read yet, keeps its own: the dates then stay on that page.

const RULES: RentalPeriodRules = {
  pricingMode: "day",
  minRentalMinutes: 24 * 60,
  advanceNoticeMinutes: 0,
  timezone: "Europe/Paris",
};
const BOOKING: ProductPageBooking = {
  isAvailable: true,
  unavailableReason: null,
  maxQuantity: 5,
  attributeAxes: [],
  attributeValues: {},
  combinations: [],
  units: [],
  advanceNoticeMinutes: 0,
  minRentalMinutes: 24 * 60,
  maxRentalMinutes: null,
  businessHours: undefined,
  timezone: "Europe/Paris",
};
const product = (id: string): ProductPageProduct => ({
  id,
  name: id,
  slug: id,
  description: null,
  images: [],
  videoUrl: null,
  price: "10",
  deposit: null,
  pricingKind: "duration",
  pricingMode: "day",
  basePeriodMinutes: null,
  enforceStrictTiers: false,
  pricingTiers: [],
  seasonalPricings: [],
  stockKind: "returnable",
  deliveryMode: "inherit",
  trackUnits: false,
  category: null,
});

const TENT = "prd_tent_000000000001";
const KAYAK = "prd_kayak_00000000001";
const CART_KEY = getCartStorageKey("shop");

/** From the opening of a June day to the closing of another, in Paris. */
const june = (from: number, to: number) => ({
  startDate: new Date(Date.UTC(2030, 5, from, 7)).toISOString(),
  endDate: new Date(Date.UTC(2030, 5, to, 16)).toISOString(),
});

const browser = window as unknown as HappyWindow;
let unmount = () => {};
let queryClient: QueryClient | null = null;
let cart: ReturnType<typeof useCartState>;
let actions: ReturnType<typeof useCartActions>;
let cartReadOnConfirm: boolean | null = null;
let visit: (productId: string) => void;

beforeEach(() => {
  mock.timers.enable({
    apis: ["setTimeout", "setInterval", "Date"],
    now: new Date("2030-06-03T07:45:00.000Z"),
  });
  browser.happyDOM.setViewport({ width: 390, height: 844 });
  window.localStorage.clear();
  search = "";
  confirmedOnMount = null;
  cartReadOnConfirm = null;
});
afterEach(() => {
  unmount();
  unmount = () => {};
  queryClient?.clear();
  queryClient = null;
  document.body.innerHTML = "";
  mock.timers.reset();
});

const CartProbe = () => {
  cart = useCartState();
  actions = useCartActions();
  return null;
};

/** One product page at a time, under the header and cart every page shares. */
const Shop = () => {
  const [productId, setProductId] = useState(TENT);
  visit = setProductId;
  return (
    <>
      <header>
        <HeaderSearchCapsule rules={RULES} />
      </header>
      <main>
        <BookingPanel
          key={productId}
          product={product(productId)}
          booking={BOOKING}
          accessories={[]}
          information={null}
        />
      </main>
    </>
  );
};

/** An answer reaches the page on the next turn of the clock. */
const answered = async () => {
  await settle();
  await tick(300);
  await settle();
};

const openShop = async () => {
  controlledRpc({
    calendar: Array.from({ length: 62 }, () => ({ available: true })),
    get: {
      products: [TENT, KAYAK].map((productId) => ({ productId, availableQuantity: 5 })),
      businessHoursValidation: { valid: true, errors: [] },
      advanceNoticeValidation: { valid: true },
    },
  });
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  unmount = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
          <StoreProvider
            storeId="store"
            currency="EUR"
            storeSlug="shop"
            storeName="Shop"
            timezone="Europe/Paris"
            periodRules={RULES}
          >
            <CartProvider>
              <CartProbe />
              <QuickAddProvider>
                <Shop />
              </QuickAddProvider>
            </CartProvider>
          </StoreProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  ).unmount;
  await answered();
};

const click = async (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector);
  assert.ok(element, `${selector} is shown`);
  act(() => element.click());
  await answered();
};

const PAGE_DATES = 'main [data-period-field="start"]';
const HEADER_DATES = "header form > button";

/** Opens a picker and taps two June days, without confirming them. */
const draft = async (trigger: string, from: number, to: number) => {
  await click(trigger);
  for (const day of [from, to]) {
    const isoDay = `2030-06-${String(day).padStart(2, "0")}`;
    await click(`td[data-day="${isoDay}"]:not([data-outside]) button`);
  }
};

const confirm = async (trigger: string, from: number, to: number) => {
  await draft(trigger, from, to);
  await click('[data-demo-target="period-apply"]');
};

/** The days the page's two fields show, both in June. */
const pageDays = () =>
  [...document.querySelectorAll("main [data-period-field]")].flatMap((field) =>
    [...(field.textContent ?? "").matchAll(/(\d+) Jun/g)].map(([, day]) => Number(day)),
  );
/** The days the header's chip shows, as in "Jun 10 – 14". */
const headerDays = () =>
  (document.querySelector(HEADER_DATES)?.textContent?.match(/\d+/g) ?? []).map(Number);

const storedPeriod = () => JSON.parse(window.localStorage.getItem(CART_KEY) ?? "{}").period;

const storeCart = (lines: unknown[], period = june(5, 7)) =>
  window.localStorage.setItem(
    CART_KEY,
    JSON.stringify({ storeSlug: "shop", lines, period, pricingMode: "day" }),
  );
const TENT_LINE = { productId: TENT, productName: "Tent", quantity: 1 };

test("an empty cart takes the dates confirmed on a product: the header and the next product show them", async () => {
  await openShop();
  await confirm(PAGE_DATES, 10, 14);

  assert.deepEqual(pageDays(), [10, 14]);
  assert.deepEqual(headerDays(), [10, 14]);
  assert.deepEqual(cart.period, june(10, 14));
  assert.deepEqual(storedPeriod(), june(10, 14), "and a later visit finds them");

  act(() => visit(KAYAK));
  await answered();
  assert.deepEqual(pageDays(), [10, 14]);
});

test("with an empty cart, the header's dates replace those confirmed on the product", async () => {
  await openShop();
  await confirm(PAGE_DATES, 10, 14);
  await confirm(HEADER_DATES, 18, 21);

  assert.deepEqual(cart.period, june(18, 21));
  assert.deepEqual(pageDays(), [18, 21]);
});

for (const [name, days] of [
  ["new dates", [18, 21]],
  ["the very dates the cart held on arrival", [5, 7]],
] as const) {
  test(`a page opened on a link's dates shows ${name} once confirmed, and so does the cart`, async () => {
    storeCart([]);
    search = new URLSearchParams(june(10, 14)).toString();
    await openShop();
    assert.deepEqual(pageDays(), [10, 14], "the link's dates come first");

    await confirm(PAGE_DATES, days[0], days[1]);
    assert.deepEqual(pageDays(), days);
    assert.deepEqual(headerDays(), days);
    assert.deepEqual(cart.period, june(days[0], days[1]));
  });
}

test("a cart with lines keeps its dates: those confirmed stay on the product's page", async () => {
  storeCart([TENT_LINE]);
  await openShop();
  assert.equal(cart.resolutionStatus, "loading", "its lines are not resolved yet");
  await confirm(PAGE_DATES, 10, 14);

  assert.deepEqual(pageDays(), [10, 14]);
  assert.deepEqual(headerDays(), [5, 7]);
  assert.deepEqual(cart.period, june(5, 7));
  assert.deepEqual(storedPeriod(), june(5, 7));
  assert.deepEqual(
    cart.items.map(({ startDate, endDate }) => ({ startDate, endDate })),
    [june(5, 7)],
  );
});

for (const [name, lines] of [
  ["with lines", [TENT_LINE]],
  ["without a line", []],
] as const) {
  test(`dates confirmed before a cart ${name} is read leave its own unchanged`, async () => {
    storeCart([...lines]);
    confirmedOnMount = june(10, 14);
    await openShop();

    assert.equal(cartReadOnConfirm, false, "the cart was not read yet");
    assert.deepEqual(pageDays(), [10, 14]);
    assert.deepEqual(headerDays(), [5, 7]);
    assert.deepEqual(storedPeriod(), june(5, 7));

    if (lines.length > 0) return;
    await confirm(HEADER_DATES, 18, 21);
    assert.deepEqual(pageDays(), [18, 21], "the header's later dates replace them");
  });
}

test("once the cart is emptied, the header's dates replace those kept on the page", async () => {
  storeCart([TENT_LINE]);
  await openShop();
  await confirm(PAGE_DATES, 10, 14);

  act(() => actions.removeItem(TENT));
  await answered();
  assert.deepEqual(pageDays(), [10, 14], "removing a line changes no date");

  await confirm(HEADER_DATES, 18, 21);
  assert.deepEqual(pageDays(), [18, 21]);
});

test("dates chosen and not confirmed change nothing", async () => {
  await openShop();
  await draft(PAGE_DATES, 10, 14);
  act(() => visit(KAYAK));
  await answered();

  assert.equal(cart.period, null);
  assert.deepEqual(pageDays(), []);
  assert.deepEqual(headerDays(), []);
});
