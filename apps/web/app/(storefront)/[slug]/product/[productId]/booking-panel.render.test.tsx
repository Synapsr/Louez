import "@/lib/testing/install-dom";
// Before the page, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { act, useEffect, useMemo, useSyncExternalStore } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Window as HappyWindow } from "happy-dom";
import { NextIntlClientProvider } from "next-intl";

import { toastManager } from "@louez/ui";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { CartProvider, useCartActions, useCartState } from "@/contexts/cart-context";
import { CatalogPeriodProvider } from "@/contexts/catalog-period-context";
import { StoreProvider } from "@/contexts/store-context";
import type { ProductPageBooking, ProductPageProduct } from "@/lib/storefront/product-page.loader";
import { mount, settle, tick } from "@/lib/testing/dom";
import { getCartStorageKey } from "@/lib/utils/util.cart-storage";
import type { RentalPeriodRules } from "@/lib/utils/util.rental-period";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { BookingPanelViewProps } from "./booking-panel-view";

// The router: the browser's address, which a page may also replace itself.
const addressListeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  addressListeners.add(listener);
  return () => addressListeners.delete(listener);
};
const replaceState = window.history.replaceState.bind(window.history);
window.history.replaceState = (...args: Parameters<typeof replaceState>) => {
  replaceState(...args);
  for (const listener of addressListeners) listener();
};
const useAddress = (part: "pathname" | "search") =>
  useSyncExternalStore(subscribe, () => window.location[part]);
mock.module("next/navigation", {
  namedExports: {
    useSearchParams: () => {
      const search = useAddress("search");
      return useMemo(() => new URLSearchParams(search), [search]);
    },
    useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {} }),
    usePathname: () => useAddress("pathname"),
  },
});

// Confirms these dates as the page mounts: a page's effects run before the
// cart around it reads its storage.
let BookingPanelView: typeof import("./booking-panel-view").BookingPanelView;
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

let BookingPanel: typeof import("./booking-panel").BookingPanel;
let ProductBreadcrumb: typeof import("./product-breadcrumb").ProductBreadcrumb;
let ProductGrid: typeof import("@/components/storefront/product/product-grid").ProductGrid;
let QuickAddProvider: typeof import("@/components/storefront/product/quick-add-provider").QuickAddProvider;
let HeaderSearchCapsule: typeof import("@/components/storefront/shell/header-search-capsule").HeaderSearchCapsule;
let CatalogNavigationProvider: typeof import("@/contexts/catalog-navigation-context").CatalogNavigationProvider;
let useCatalogParams: typeof import("../../catalog/use-catalog-params").useCatalogParams;
let useCatalogPeriod: typeof import("../../catalog/use-catalog-period").useCatalogPeriod;
before(async () => {
  ({ BookingPanelView } = await import("./booking-panel-view"));
  mock.module("./booking-panel-view", { namedExports: { BookingPanelView: ConfirmingView } });
  ({ BookingPanel } = await import("./booking-panel"));
  ({ ProductBreadcrumb } = await import("./product-breadcrumb"));
  ({ ProductGrid } = await import("@/components/storefront/product/product-grid"));
  ({ QuickAddProvider } = await import("@/components/storefront/product/quick-add-provider"));
  ({ HeaderSearchCapsule } = await import("@/components/storefront/shell/header-search-capsule"));
  ({ CatalogNavigationProvider } = await import("@/contexts/catalog-navigation-context"));
  ({ useCatalogParams } = await import("../../catalog/use-catalog-params"));
  ({ useCatalogPeriod } = await import("../../catalog/use-catalog-period"));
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

const dated = (path: string, from: number, to: number) =>
  `${path}?${new URLSearchParams(june(from, to))}`;

const browser = window as unknown as HappyWindow;
let unmount = () => {};
let queryClient: QueryClient | null = null;
let cart: ReturnType<typeof useCartState>;
let actions: ReturnType<typeof useCartActions>;
let cartReadOnConfirm: boolean | null = null;

beforeEach(() => {
  mock.timers.enable({
    apis: ["setTimeout", "setInterval", "Date"],
    now: new Date("2030-06-03T07:45:00.000Z"),
  });
  browser.happyDOM.setViewport({ width: 390, height: 844 });
  window.localStorage.clear();
  window.sessionStorage.clear();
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

/** The catalog's address, period and grid, without its filter rail. */
const NO_CATEGORIES: [] = [];
const Catalog = () => {
  const { filters, update } = useCatalogParams(NO_CATEGORIES);
  const { period } = useCatalogPeriod({ filters, update, pricingMode: "day" });
  return (
    <ProductGrid
      period={period}
      products={[TENT, KAYAK].map((id) => ({ ...product(id), images: null, quantity: 5 }))}
    />
  );
};

const ProductPage = ({ id }: { id: string }) => (
  <>
    <ProductBreadcrumb productName={id} category={null} />
    <BookingPanel product={product(id)} booking={BOOKING} accessories={[]} information={null} />
  </>
);

/** One page at a time, under the header and cart every page shares. */
const Shop = () => {
  const path = useAddress("pathname");
  const productId = path.split("/product/")[1];
  return (
    <>
      <header>
        <HeaderSearchCapsule rules={RULES} />
      </header>
      <main>{productId ? <ProductPage key={productId} id={productId} /> : <Catalog />}</main>
    </>
  );
};

/** An answer reaches the page on the next turn of the clock. */
const answered = async () => {
  await settle();
  await tick(300);
  await settle();
};

/** Goes to a page as a link does: the one left is gone, its address stays in the history. */
const visit = async (href: string) => {
  act(() => {
    window.history.pushState(null, "", href);
    for (const listener of addressListeners) listener();
  });
  await answered();
};

/** Follows the link a page shows, with all its address carries. */
const follow = async (selector: string) => {
  const href = document.querySelector(selector)?.getAttribute("href");
  assert.ok(href, `${selector} is a link`);
  await visit(href);
};
const toCatalog = () => follow('main nav a[href^="/catalog"]');
const toProduct = (id: string) => follow(`main [data-product-id="${id}"] a`);

const openShop = async (href = `/product/${TENT}`) => {
  window.history.pushState(null, "", href);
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
            <CatalogNavigationProvider>
              <CartProvider>
                <CartProbe />
                <CatalogPeriodProvider>
                  <QuickAddProvider>
                    <Shop />
                  </QuickAddProvider>
                </CatalogPeriodProvider>
              </CartProvider>
            </CatalogNavigationProvider>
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
const LINE_INPUT = {
  ...TENT_LINE,
  productImage: null,
  price: 10,
  deposit: 0,
  maxQuantity: 5,
  pricingMode: "day",
  pricingKind: "duration",
} satisfies Parameters<typeof actions.addItem>[0];

test("an empty cart takes the dates confirmed on a product: the header and the next product show them", async () => {
  await openShop();
  await confirm(PAGE_DATES, 10, 14);

  assert.deepEqual(pageDays(), [10, 14]);
  assert.deepEqual(headerDays(), [10, 14]);
  assert.deepEqual(cart.period, june(10, 14));
  assert.deepEqual(storedPeriod(), june(10, 14), "and a later visit finds them");

  await visit(`/product/${KAYAK}`);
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
    await openShop(dated(`/product/${TENT}`, 10, 14));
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
  await visit(`/product/${KAYAK}`);

  assert.equal(cart.period, null);
  assert.deepEqual(pageDays(), []);
  assert.deepEqual(headerDays(), []);
});

test("dates confirmed on a product with an empty cart outlast the way back to the catalog, whose other filters stay", async () => {
  await openShop(`${dated("/catalog", 5, 7)}&search=cargo&category=bikes&sort=priceDesc`);
  await toProduct(TENT);
  assert.deepEqual(pageDays(), [5, 7]);
  await confirm(PAGE_DATES, 10, 14);

  await toCatalog();
  const address = new URLSearchParams(window.location.search);
  assert.deepEqual(Object.fromEntries(address), {
    ...june(10, 14),
    search: "cargo",
    category: "bikes",
    sort: "priceDesc",
  });

  await toProduct(KAYAK);
  assert.deepEqual(pageDays(), [10, 14]);
  assert.deepEqual(headerDays(), [10, 14]);
});

test("so do dates chosen in the header from a product, and those the cart was then filled with", async () => {
  await openShop(dated("/catalog", 5, 7));
  await toProduct(TENT);
  await confirm(HEADER_DATES, 10, 14);
  act(() => actions.addItem({ ...LINE_INPUT, ...june(10, 14) }));
  await answered();

  await toCatalog();
  await toProduct(KAYAK);
  assert.deepEqual(pageDays(), [10, 14]);
  assert.deepEqual(cart.period, june(10, 14));
});

test("the catalog's own dates, chosen later, are not taken over by former ones", async () => {
  await openShop(dated("/catalog", 5, 7));
  await toProduct(TENT);
  await confirm(PAGE_DATES, 10, 14);
  await toCatalog();
  await confirm(HEADER_DATES, 18, 21);
  assert.equal(
    new URLSearchParams(window.location.search).get("startDate"),
    june(18, 21).startDate,
  );

  // An address opened since, with dates of its own, is the visitor's last word.
  await visit(`/product/${TENT}`);
  await visit(dated("/catalog", 24, 27));
  await toProduct(KAYAK);
  assert.deepEqual(pageDays(), [24, 27]);
});

test("with lines in the cart, dates confirmed on a product leave the catalog and the next product as they were", async () => {
  storeCart([TENT_LINE]);
  await openShop(dated("/catalog", 5, 7));
  await toProduct(TENT);
  await confirm(PAGE_DATES, 10, 14);
  assert.deepEqual(pageDays(), [10, 14]);

  await toCatalog();
  assert.equal(new URLSearchParams(window.location.search).get("startDate"), june(5, 7).startDate);
  await toProduct(KAYAK);
  assert.deepEqual(pageDays(), [5, 7]);
  assert.deepEqual(cart.period, june(5, 7));
});

test("a link's dates, once replaced, do not come back when the cart is cleared", async () => {
  await openShop(dated(`/product/${TENT}`, 5, 7));
  assert.equal(cart.period, null);
  await confirm(PAGE_DATES, 10, 14);
  act(() => actions.addItem({ ...LINE_INPUT, ...june(10, 14) }));
  await answered();
  act(() => actions.clearCart());
  await answered();

  assert.equal(cart.period, null);
  assert.deepEqual(pageDays(), []);
});

test("with lines in the cart, the header's dates chosen on a product do not change the catalog's address either", async () => {
  storeCart([TENT_LINE]);
  await openShop(dated("/catalog", 5, 7));
  await toProduct(TENT);
  await confirm(HEADER_DATES, 10, 14);
  assert.deepEqual(cart.period, june(10, 14));

  await toCatalog();
  assert.equal(new URLSearchParams(window.location.search).get("startDate"), june(5, 7).startDate);
});

test("a period under the store's minimum says the minimum in words", async (t) => {
  const shown = t.mock.method(toastManager, "add", () => "toast");
  // From 9:00 to 18:00 on one day, under the day the store asks for.
  await openShop(dated(`/product/${TENT}`, 10, 10));
  await click('[data-demo-target="product-reserve"]');
  assert.deepEqual(
    shown.mock.calls.map((call) => call.arguments[0]?.title),
    ["The minimum rental duration is 1 day"],
  );
});
