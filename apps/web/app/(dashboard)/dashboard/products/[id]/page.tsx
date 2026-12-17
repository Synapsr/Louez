import { notFound, redirect } from "next/navigation";

import { and, eq } from "drizzle-orm";
import { getLocale } from "next-intl/server";

import { db } from "@louez/db";
import { products } from "@louez/db";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";

import { serverApi } from "@/lib/api/server-api";
import { getCurrentStore } from "@/lib/store-context";

import { ProductActivityFeed } from "./components/product-activity-feed";
import { ProductCustomerFieldsCard } from "./components/product-customer-fields-card";
import { ProductHeader } from "./components/product-header";
import { productPermissions } from "../util.product-permissions";
import { ProductDetailTabs } from "./components/product-detail-tabs";
import { HIDE_SECTION_TITLE } from "./components/product-detail-tabs.constants";
import { ProductInventorySection } from "./components/product-inventory-section";
import { ProductReservationsSection } from "./components/product-reservations-section";
import { ProductStatsSection } from "./components/product-stats-section";
import { loadProductFormProps } from "./product-form-props";
import {
  getProductFigureSeries,
  getProductInventoryDetail,
  getProductReservationCounts,
  getProductReservationsPage,
  getProductRevenueStats,
  getProductUtilizationRate,
} from "./queries";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

const RESERVATIONS_PAGE_SIZE = 10;

interface ProductPageProps {
  params: Promise<{ id: string }>;
}

export default async function ProductPage({ params }: ProductPageProps) {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const { id } = await params;
  const locale = await getLocale();

  const product = await db.query.products.findFirst({
    where: and(eq(products.id, id), eq(products.storeId, store.id)),
    with: {
      category: true,
      categoryLinks: {
        orderBy: (links, { asc }) => [asc(links.position)],
        with: {
          category: true,
        },
      },
      pricingTiers: {
        orderBy: (tiers, { asc }) => [asc(tiers.displayOrder)],
      },
      seasonalPricings: {
        orderBy: (pricing, { asc }) => [asc(pricing.startDate)],
        with: {
          tiers: {
            orderBy: (tiers, { asc }) => [asc(tiers.displayOrder)],
          },
        },
      },
      accessories: {
        orderBy: (acc, { asc }) => [asc(acc.displayOrder)],
        with: {
          accessory: {
            columns: {
              id: true,
              name: true,
              price: true,
              images: true,
            },
          },
        },
      },
      tulipMapping: true,
    },
  });

  if (!product) {
    notFound();
  }

  const currency = store.settings?.currency || "EUR";

  // categoryLinks mirrors products.categoryId (see `replaceProductCategories`
  // in actions.ts) but legacy rows may only have the single `category`
  // relation populated — fall back to that so the header always has
  // something to show for categorized products.
  const categories =
    product.categoryLinks.length > 0
      ? product.categoryLinks.flatMap((link) => (link.category ? [link.category] : []))
      : product.category
        ? [product.category]
        : [];

  const [
    revenueStats,
    figureSeries,
    reservationCounts,
    inventoryDetail,
    reservationsPage,
    unitActivity,
    formProps,
  ] = await Promise.all([
      getProductRevenueStats({
        storeId: store.id,
        productId: id,
        timezone: store.settings?.timezone,
      }),
      getProductFigureSeries({
        storeId: store.id,
        productId: id,
        timezone: store.settings?.timezone,
      }),
      getProductReservationCounts({ storeId: store.id, productId: id }),
      getProductInventoryDetail({
        storeId: store.id,
        productId: id,
        trackUnits: product.trackUnits,
      }),
      getProductReservationsPage({
        storeId: store.id,
        productId: id,
        page: 0,
        pageSize: RESERVATIONS_PAGE_SIZE,
        storeCurrency: currency,
      }),
      product.trackUnits
        ? serverApi().then((api) => api.products.getActivity({ id }))
        : Promise.resolve({ items: [], nextCursor: null }),
      // The tabs edit the product in place with the product form.
      loadProductFormProps(store, id),
    ]);

  if (!formProps) {
    notFound();
  }

  const activeUnitCount =
    inventoryDetail.mode === "tracked"
      ? inventoryDetail.units.filter((unit) => unit.lifecycleStatus === "active").length
      : 0;

  const utilization =
    product.stockKind === "untracked"
      ? null
      : await getProductUtilizationRate({
          storeId: store.id,
          productId: id,
          trackUnits: product.trackUnits,
          totalUnits: product.trackUnits ? activeUnitCount : product.quantity,
        });

  return (
    <div className="space-y-xl sm:space-y-xxl">
      <DashboardBreadcrumbLabel label={product.name} />

      <ProductHeader
        product={{
          id: product.id,
          name: product.name,
          images: product.images,
          status: product.status,
          categories: categories.map((category) => ({ id: category.id, name: category.name })),
        }}
        storeSlug={store.slug}
        canDelete={productPermissions(store.role).canDelete}
        dates={{ createdAt: product.createdAt, updatedAt: product.updatedAt }}
        figures={
          <ProductStatsSection
            revenueStats={revenueStats}
            series={figureSeries}
            reservationCounts={reservationCounts}
            utilization={utilization}
            inventoryDetail={inventoryDetail}
            stockKind={product.stockKind}
            currency={currency}
            layout="line"
          />
        }
      />

      <ProductDetailTabs
        storeId={store.id}
        productId={product.id}
        formProps={formProps}
        inventoryCount={inventoryDetail.mode === "tracked" ? inventoryDetail.units.length : 0}
        history={
          product.trackUnits ? (
            <ProductActivityFeed
              initialPage={unitActivity}
              locale={locale}
              productId={product.id}
              referenceDate={new Date().toISOString()}
              embedded
            />
          ) : null
        }
        inventory={
          product.trackUnits && product.stockKind !== "untracked" ? (
            <ProductInventorySection
              productId={product.id}
              inventoryDetail={inventoryDetail}
              stockKind={product.stockKind}
              variantAxes={formProps.product.bookingAttributeAxes ?? []}
              embedded
            />
          ) : null
        }
        reservations={
          // The planning takes the page's width. `min-w-0`: the timeline is
          // wider than a phone viewport, and a grid item defaults to
          // `min-width: auto` — without it its min-content pushes the whole
          // page past the viewport instead of scrolling inside its container.
          // The custom fields asked when booking it follow.
          <div className="grid gap-[calc(var(--space-xxl)*4/3)]">
            <div data-tab-section className={`min-w-0 ${HIDE_SECTION_TITLE}`}>
              <ProductReservationsSection
                reservationsPage={reservationsPage}
                currency={currency}
                timezone={store.settings?.timezone}
                productId={product.id}
                trackUnits={product.trackUnits}
                stockKind={product.stockKind}
                units={
                  inventoryDetail.mode === "tracked"
                    ? inventoryDetail.units
                        .filter((unit) => unit.lifecycleStatus === "active")
                        .map((unit) => ({
                          id: unit.id,
                          identifier: unit.identifier,
                        }))
                    : []
                }
                quantity={product.quantity}
                canCreate={product.status !== "archived"}
                storeId={store.id}
                calendarProduct={{
                  id: product.id,
                  name: product.name,
                  quantity: product.quantity,
                  images: product.images,
                  trackUnits: product.trackUnits,
                  stockKind: product.stockKind,
                  units:
                    inventoryDetail.mode === "tracked"
                      ? inventoryDetail.units
                          .filter((unit) => unit.lifecycleStatus === "active")
                          .map((unit) => ({ id: unit.id, identifier: unit.identifier }))
                      : [],
                }}
              />
            </div>

            <div data-tab-section>
              <ProductCustomerFieldsCard productId={product.id} />
            </div>
          </div>
        }
      />
    </div>
  );
}
