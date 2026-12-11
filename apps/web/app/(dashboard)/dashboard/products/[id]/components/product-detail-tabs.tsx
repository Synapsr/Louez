"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Settings2 } from "lucide-react";

import { Badge, Button, Tabs, TabsList, TabsTab } from "@louez/ui";
import { cn } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatDate } from "@/lib/utils";


import { ProductForm } from "../../product-form";
import { getStockOption } from "../../utils/util.product-kind-choices";
import { ProductStockModeSummary } from "./product-stock-mode-summary";
import { FLAT_TAB_SECTIONS, HIDE_FORM_SECTION_TITLES } from "./product-detail-tabs.constants";
import type {
  ProductFormProps,
  ProductFormSectionKey,
} from "@/app/(dashboard)/dashboard/products/types";

type ProductDetailTab = "reservations" | ProductFormSectionKey;

const TABS: ProductDetailTab[] = [
  "reservations",
  "product",
  "pricing",
  "stock",
  "accessories",
];

const FLAT_SECTIONS = [
  "space-y-[calc(var(--space-xxl)*4/3)]",
  "[&_[data-slot=card]]:corner-zero [&_[data-slot=card]]:bg-transparent [&_[data-slot=card]]:shadow-none",
  "[&_[data-slot=card-header]]:[--card-padding:0px] [&_[data-slot=card-panel]]:[--card-padding:0px] [&_[data-slot=card-footer]]:[--card-padding:0px]",
  "[&_[data-slot=card-number]]:hidden",
].join(" ");

const TAB_WIDTH = "mx-auto w-full max-w-5xl";

/**
 * Each tab has its fragment, so links land on it: the old edit page's
 * `#section-*` anchors open the matching card, `#section-stock` the stock
 * editor itself (in its dialog over the inventory, for a product tracking
 * units); `#stock` is the inventory, and the old `#history` lands there too:
 * the units' activity follows it.
 */
const tabFromHash = (hash: string): { tab: ProductDetailTab; editingStock: boolean } => {
  switch (hash) {
    case "#section-product":
      return { tab: "product", editingStock: false };
    case "#section-pricing":
      return { tab: "pricing", editingStock: false };
    case "#section-stock":
      return { tab: "stock", editingStock: true };
    case "#stock":
      return { tab: "stock", editingStock: false };
    case "#section-accessories":
      return { tab: "accessories", editingStock: false };
    case "#history":
      return { tab: "stock", editingStock: false };
    default:
      return { tab: "reservations", editingStock: false };
  }
};

const hashFor = (tab: ProductDetailTab, editingStock: boolean) =>
  tab === "reservations"
    ? "#reservations"
    : tab === "stock"
      ? editingStock
        ? "#section-stock"
        : "#stock"
      : `#section-${tab}`;

interface ProductDetailTabsProps {
  /** The Réservations tab: planning and what goes with it. */
  reservations: ReactNode;
  /** The units' activity, for a product that tracks them, under its inventory. */
  history: ReactNode | null;
  /** How many units the inventory lists, beside its name in the switch. */
  inventoryCount: number;
  /** Shown at the end of Produit. */
  createdAt: Date;
  updatedAt: Date;
  /**
   * A product tracking units opens Stock on its inventory (live statuses,
   * service actions); the « Inventaire | Gérer le stock » switch goes from one
   * to the other. Other products show the stock card directly: its counter
   * is the inventory.
   */
  inventory: ReactNode | null;
  /** The product form, edited in place one card per tab. */
  formProps: ProductFormProps;
}

/**
 * The product page's tabs, full width. Réservations first (what one comes to
 * see on a rented product), then the form's own cards — Produit,
 * Tarification, Stock, Accessoires — edited in place: one form behind all of
 * them, so a change survives a tab switch and one bar saves it.
 */
export const ProductDetailTabs = ({
  reservations,
  history,
  createdAt,
  updatedAt,
  inventory,
  inventoryCount,
  formProps,
}: ProductDetailTabsProps) => {
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations("dashboard.products");
  const [tab, setTab] = useState<ProductDetailTab>("reservations");
  const [editingStock, setEditingStock] = useState(false);

  useEffect(() => {
    const sync = () => {
      const next = tabFromHash(window.location.hash);
      setTab(next.tab);
      setEditingStock(next.editingStock);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const go = useCallback((next: ProductDetailTab, nextEditingStock = false) => {
    setTab(next);
    setEditingStock(nextEditingStock);
    window.history.replaceState(null, "", hashFor(next, nextEditingStock));
  }, []);

  const labels: Record<ProductDetailTab, string> = {
    reservations: t("detail.reservations.title"),
    product: t("form.productSection"),
    pricing: t("form.pricing"),
    stock: t("form.stock"),
    accessories: t("form.accessories"),
  };

  // A product tracking units: Stock shows its inventory, then its units'
  // activity; « Gérer le stock » opens the stock card in a dialog over them.
  const showsInventory = tab === "stock" && inventory !== null;
  const visibleSection =
    tab === "reservations" || showsInventory ? null : (tab as ProductFormSectionKey);

  return (
    <div className="space-y-xl sm:space-y-xxl">
      {/* The tab strip scrolls sideways on a phone rather than wrapping. The
          pills touch (no gap): with the sidebar open on a tablet the five
          tabs ran 3px past the page. */}
      <div className="-mx-xl overflow-x-auto edge-b-s px-xl sm:mx-zero sm:px-zero">
        <Tabs value={tab} onValueChange={(value) => go(value as ProductDetailTab)}>
          <TabsList variant="underline" className="gap-x-zero">
            {TABS.map((key) => (
              <TabsTab key={key} value={key} className="grow-0 px-l pointer-coarse:h-11">
                {labels[key]}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* The figures live in the header, read on every tab. In the tabs, the
          sections are the tab's content, not cards of a form: no frame, no
          fill, no inner padding, no step numbers (they belong to the creation
          flow), and no title repeating the tab's name. What sits inside them
          keeps its own frames. */}
      <div hidden={tab !== "reservations"} className={FLAT_TAB_SECTIONS}>
        {reservations}
      </div>

      {/* Réservations takes the page's width (a planning wants it); the
          other tabs are a form or a list and keep the width the app gives
          its forms (`max-w-5xl`, like the wide settings pages and the
          reservation editor), centred like them. */}
      <div className={cn(FLAT_SECTIONS, HIDE_FORM_SECTION_TITLES, TAB_WIDTH)}>
        {showsInventory ? (
          <div className="space-y-xxl">
            {/* How the stock is followed first: the inventory reads by it. */}
            <ProductStockModeSummary
              option={getStockOption({
                stockKind: formProps.product?.stockKind ?? undefined,
                trackUnits: formProps.product?.trackUnits,
              })}
              action={
                <Button variant="outline" onClick={() => go("stock", true)}>
                  <Settings2 data-slot="icon" className="size-4" />
                  {t("detail.inventory.manageStock")}
                </Button>
              }
            />
            <section className="space-y-l" aria-labelledby="product-inventory-title">
              <h2 id="product-inventory-title" className="flex items-center gap-m text-body-l font-heavy">
                {t("detail.inventory.title")}
                <Badge variant="secondary" size="sm" className="tabular-nums">
                  {inventoryCount}
                </Badge>
              </h2>
              {inventory}
            </section>
          </div>
        ) : null}

        {showsInventory && history ? <div>{history}</div> : null}

        <ProductForm
          {...formProps}
          visibleSection={visibleSection}
          stockDialog={
            inventory !== null
              ? {
                  open: tab === "stock" && editingStock,
                  onOpenChange: (open) => go("stock", open),
                }
              : undefined
          }
          productFootnote={
            <p className="text-muted-foreground text-body-s">
              {t("detail.quickFacts.createdAt")} {formatDate(createdAt, undefined, formatLocale)}
              {" · "}
              {t("detail.quickFacts.updatedAt")} {formatDate(updatedAt, undefined, formatLocale)}
            </p>
          }
        />
      </div>
    </div>
  );
};
