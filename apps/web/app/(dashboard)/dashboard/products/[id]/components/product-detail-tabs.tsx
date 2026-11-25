"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Tabs, TabsList, TabsTab } from "@louez/ui";
import { cn } from "@louez/utils";

import { ProductForm } from "../../product-form";
import type {
  ProductFormProps,
  ProductFormSectionKey,
} from "@/app/(dashboard)/dashboard/products/types";

type ProductDetailTab = "reservations" | ProductFormSectionKey | "history";

const TABS: ProductDetailTab[] = [
  "reservations",
  "product",
  "pricing",
  "stock",
  "accessories",
  "history",
];

const FLAT_SECTIONS = [
  "space-y-8",
  "[&_[data-slot=card]]:rounded-none [&_[data-slot=card]]:bg-transparent [&_[data-slot=card]]:shadow-none",
  "[&_[data-slot=card-header]]:[--card-padding:0px] [&_[data-slot=card-panel]]:[--card-padding:0px] [&_[data-slot=card-footer]]:[--card-padding:0px]",
  "[&_[data-slot=card-number]]:hidden",
].join(" ");

const TAB_WIDTH = "max-w-5xl";

/**
 * Each tab has its fragment, so links land on it: the old edit page's
 * `#section-*` anchors open the matching card, `#section-stock` the stock
 * editor itself; `#stock` is the inventory.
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
      return { tab: "history", editingStock: false };
    default:
      return { tab: "reservations", editingStock: false };
  }
};

const hashFor = (tab: ProductDetailTab, editingStock: boolean) =>
  tab === "reservations"
    ? "#reservations"
    : tab === "history"
      ? "#history"
      : tab === "stock"
      ? editingStock
        ? "#section-stock"
        : "#stock"
      : `#section-${tab}`;

interface ProductDetailTabsProps {
  /** The product's figures (revenue, bookings, use, stock), atop Réservations. */
  stats: ReactNode;
  /** The Réservations tab: planning and what goes with it. */
  reservations: ReactNode;
  /** The Historique tab, for a product whose units leave a trail; else no tab. */
  history: ReactNode | null;
  /**
   * A product tracking units opens Stock on its inventory (live statuses,
   * service actions); « Gérer le stock » switches to the stock card. Other
   * products show the stock card directly: its counter is the inventory.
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
  stats,
  reservations,
  history,
  inventory,
  formProps,
}: ProductDetailTabsProps) => {
  const t = useTranslations("dashboard.products");
  const tInventory = useTranslations("dashboard.inventory");
  const [tab, setTab] = useState<ProductDetailTab>("reservations");
  const [editingStock, setEditingStock] = useState(false);
  const hasHistory = history !== null;

  useEffect(() => {
    const sync = () => {
      const next = tabFromHash(window.location.hash);
      // No history on this product: an old `#history` link opens the first tab.
      setTab(next.tab === "history" && !hasHistory ? "reservations" : next.tab);
      setEditingStock(next.editingStock);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [hasHistory]);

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
    history: tInventory("history.title"),
  };
  const tabs = hasHistory ? TABS : TABS.filter((key) => key !== "history");

  const showsInventory = tab === "stock" && inventory !== null && !editingStock;
  const visibleSection =
    tab === "reservations" || tab === "history" || showsInventory
      ? null
      : (tab as ProductFormSectionKey);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* The tab strip scrolls sideways on a phone rather than wrapping. */}
      <div className="-mx-4 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
        <Tabs value={tab} onValueChange={(value) => go(value as ProductDetailTab)}>
          <TabsList variant="underline" className="gap-x-1">
            {tabs.map((key) => (
              <TabsTab key={key} value={key} className="grow-0 px-3 max-sm:h-11">
                {labels[key]}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* Réservations opens on the product's figures, tiles kept. Below and
          in the other tabs, the sections are the tab's content, not cards of a
          form: no frame, no fill, no inner padding, and no step numbers (they
          belong to the creation flow). What sits inside them keeps its own
          frames. The stock card's « Ouvrir l'inventaire » leads back to the
          inventory. */}
      <div hidden={tab !== "reservations"} className="space-y-6 sm:space-y-8">
        {stats}
        <div className={FLAT_SECTIONS}>{reservations}</div>
      </div>

      {/* Réservations takes the page's width (a planning wants it); the
          other tabs are a form or a list and keep the width the app gives
          its forms (`max-w-5xl`, like the wide settings pages and the
          reservation editor), from the tabs' left edge. */}
      {history ? (
        <div hidden={tab !== "history"} className={cn(FLAT_SECTIONS, TAB_WIDTH)}>
          {history}
        </div>
      ) : null}

      <div className={cn(FLAT_SECTIONS, TAB_WIDTH)}>
        {showsInventory ? inventory : null}

        <ProductForm {...formProps} visibleSection={visibleSection} />
      </div>
    </div>
  );
};
