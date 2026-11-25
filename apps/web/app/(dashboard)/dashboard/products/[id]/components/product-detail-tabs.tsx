"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Tabs, TabsList, TabsTab } from "@louez/ui";
import { cn } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatDate } from "@/lib/utils";

import { PanelSegmentedControl } from "@/components/online-store/panel/panel-segmented-control";

import { ProductForm } from "../../product-form";
import { HIDE_FORM_SECTION_TITLES } from "./product-detail-tabs.constants";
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
  /** The units' activity, for a product that tracks them, in Historique. */
  history: ReactNode | null;
  /** How many units the inventory lists, beside its name in the switch. */
  inventoryCount: number;
  /** Shown in Produit (created) and Historique (last changed). */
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
  stats,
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
  const tInventory = useTranslations("dashboard.inventory");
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
    history: tInventory("history.title"),
  };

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
            {TABS.map((key) => (
              <TabsTab key={key} value={key} className="grow-0 px-3 max-sm:h-11">
                {labels[key]}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* Réservations opens on the product's figures, tiles kept. Below and
          in the other tabs, the sections are the tab's content, not cards of a
          form: no frame, no fill, no inner padding, no step numbers (they
          belong to the creation flow), and no title repeating the tab's name.
          What sits inside them keeps its own frames. */}
      <div hidden={tab !== "reservations"} className="space-y-6 sm:space-y-8">
        {stats}
        <div className={FLAT_SECTIONS}>{reservations}</div>
      </div>

      {/* Réservations takes the page's width (a planning wants it); the
          other tabs are a form or a list and keep the width the app gives
          its forms (`max-w-5xl`, like the wide settings pages and the
          reservation editor), from the tabs' left edge. */}
      {/* Historique: when the product last changed, then what its units went
          through. */}
      <div hidden={tab !== "history"} className={cn(FLAT_SECTIONS, TAB_WIDTH)}>
        <p className="text-muted-foreground text-sm">
          {t("detail.quickFacts.updatedAt")} {formatDate(updatedAt, undefined, formatLocale)}
        </p>
        {history}
      </div>

      <div className={cn(FLAT_SECTIONS, HIDE_FORM_SECTION_TITLES, TAB_WIDTH)}>
        {/* A product tracking units: its Stock tab has two views, the
            inventory (live statuses, service actions) and the stock card. */}
        {tab === "stock" && inventory !== null ? (
          <div className="flex">
            <PanelSegmentedControl
              aria-label={labels.stock}
              value={editingStock ? "manage" : "inventory"}
              onChange={(next) => go("stock", next === "manage")}
              options={[
                {
                  value: "inventory",
                  label: t("detail.inventory.title"),
                  count: inventoryCount,
                },
                { value: "manage", label: t("detail.inventory.manageStock") },
              ]}
            />
          </div>
        ) : null}

        {showsInventory ? inventory : null}

        <ProductForm
          {...formProps}
          visibleSection={visibleSection}
          productFootnote={
            <p className="text-muted-foreground text-xs">
              {t("detail.quickFacts.createdAt")} {formatDate(createdAt, undefined, formatLocale)}
            </p>
          }
        />
      </div>
    </div>
  );
};
