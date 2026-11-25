"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Tabs, TabsList, TabsTab } from "@louez/ui";

import { ProductForm } from "../../product-form";
import type {
  ProductFormProps,
  ProductFormSectionKey,
} from "@/app/(dashboard)/dashboard/products/types";

type ProductDetailTab = "reservations" | ProductFormSectionKey;

const TABS: ProductDetailTab[] = ["reservations", "product", "pricing", "stock", "accessories"];

const TAB_CONTENT = [
  "space-y-8",
  "[&_[data-slot=card]]:rounded-none [&_[data-slot=card]]:bg-transparent [&_[data-slot=card]]:shadow-none",
  "[&_[data-slot=card-header]]:[--card-padding:0px] [&_[data-slot=card-panel]]:[--card-padding:0px] [&_[data-slot=card-footer]]:[--card-padding:0px]",
  "[&_[data-slot=card-number]]:hidden",
].join(" ");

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
export const ProductDetailTabs = ({ reservations, inventory, formProps }: ProductDetailTabsProps) => {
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

  const showsInventory = tab === "stock" && inventory !== null && !editingStock;
  const visibleSection =
    tab === "reservations" || showsInventory ? null : (tab as ProductFormSectionKey);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* The tab strip scrolls sideways on a phone rather than wrapping. */}
      <div className="-mx-4 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
        <Tabs value={tab} onValueChange={(value) => go(value as ProductDetailTab)}>
          <TabsList variant="underline" className="gap-x-1">
            {TABS.map((key) => (
              <TabsTab key={key} value={key} className="grow-0 px-3 max-sm:h-11">
                {labels[key]}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* Inside a tab, the sections are the tab's content, not cards of a
          form: no frame, no fill, no inner padding, and no step numbers (they
          belong to the creation flow). What sits inside them keeps its own
          frames. The stock card's « Ouvrir l'inventaire » leads back to the
          inventory. */}
      <div className={TAB_CONTENT}>
        <div hidden={tab !== "reservations"}>{reservations}</div>

        {showsInventory ? inventory : null}

        <ProductForm {...formProps} visibleSection={visibleSection} />
      </div>
    </div>
  );
};
