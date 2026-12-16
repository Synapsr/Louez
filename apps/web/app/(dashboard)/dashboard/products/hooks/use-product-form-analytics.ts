"use client";

import { useCallback, useEffect, useRef } from "react";

import { usePostHog } from "posthog-js/react";

import type { PricingKind } from "@louez/types";

import { useStore } from "@/contexts/store-context";
import {
  productAnalyticsEvents,
  productFormAnalyticsBaseProperties,
} from "@/lib/product-analytics/analytics-events";

import type { StockOption } from "../utils/util.product-kind-choices";
import type { ProductTemplateId } from "../utils/util.product-templates";

/** Where the form is: a new product, the edit page, or the product page's tabs. */
export type ProductFormMode = "create" | "edit" | "product_page";

/** A new product's folded sections (product-form-create-card.tsx). */
export type ProductFormSectionId = "promotion" | "accessories" | "delivery";

interface ProductFormAnalyticsOptions {
  mode: ProductFormMode;
  /** The form holds changes not saved yet: leaving it then is an abandonment. */
  isDirty: () => boolean;
}

/**
 * The product form's PostHog events, on the store's group
 * (docs/analytics/product-form.md). Codes, counts and seconds only: never a
 * name, a description or a price. `product_form_viewed` goes when the form
 * shows; `product_form_abandoned` when it is left with unsaved changes (the
 * page closed, or another page opened) and never after a save.
 */
export const useProductFormAnalytics = ({ mode, isDirty }: ProductFormAnalyticsOptions) => {
  const posthog = usePostHog();
  const { storeId } = useStore();
  const startedAt = useRef(Date.now());
  const template = useRef<ProductTemplateId | null>(null);
  const openedSections = useRef(new Set<ProductFormSectionId>());
  const settled = useRef(false);
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  const capture = useCallback(
    (event: string, properties: Record<string, unknown>, beacon = false) => {
      posthog?.capture(
        event,
        {
          ...productFormAnalyticsBaseProperties,
          store_id: storeId,
          $groups: { store: storeId },
          mode,
          ...properties,
        },
        // The page is going away: the request must outlive it.
        beacon ? { transport: "sendBeacon" } : undefined,
      );
    },
    [mode, posthog, storeId],
  );

  const seconds = () => Math.round((Date.now() - startedAt.current) / 1000);

  useEffect(() => {
    capture(productAnalyticsEvents.productFormViewed, {});
    startedAt.current = Date.now();
    settled.current = false;

    const abandon = () => {
      if (settled.current || !isDirtyRef.current()) return;
      settled.current = true;
      capture(
        productAnalyticsEvents.productFormAbandoned,
        {
          seconds: seconds(),
          template: template.current,
          sections_opened: [...openedSections.current],
        },
        true,
      );
    };
    window.addEventListener("pagehide", abandon);
    return () => {
      window.removeEventListener("pagehide", abandon);
      // Another page of the app opened (a link, « Annuler »).
      abandon();
    };
  }, [capture]);

  return {
    templatesOpened: useCallback(
      () => capture(productAnalyticsEvents.productFormTemplatesOpened, {}),
      [capture],
    ),
    templateApplied: useCallback(
      (id: ProductTemplateId) => {
        template.current = id === "blank" ? null : id;
        capture(productAnalyticsEvents.productFormTemplateApplied, {
          template: id,
          seconds: seconds(),
        });
      },
      [capture],
    ),
    sectionOpened: useCallback(
      (section: ProductFormSectionId) => {
        openedSections.current.add(section);
        capture(productAnalyticsEvents.productFormSectionOpened, { section });
      },
      [capture],
    ),
    pricingKindChanged: useCallback(
      (pricingKind: PricingKind) =>
        capture(productAnalyticsEvents.productFormPricingKindChanged, {
          pricing_kind: pricingKind,
        }),
      [capture],
    ),
    stockKindChanged: useCallback(
      (option: StockOption) =>
        capture(productAnalyticsEvents.productFormStockKindChanged, { stock_option: option }),
      [capture],
    ),
    /**
     * Saved. After « Créer et dupliquer » the form stays for the next product:
     * the clock, the template and the sections start over for it.
     */
    submitted: useCallback(
      (intent: "save" | "save-and-duplicate") => {
        capture(productAnalyticsEvents.productFormSubmitted, {
          intent,
          seconds: seconds(),
          template: template.current,
          sections_opened: [...openedSections.current],
        });
        if (intent === "save-and-duplicate") {
          startedAt.current = Date.now();
          template.current = null;
          openedSections.current = new Set();
          return;
        }
        // The product page saves in place and stays: its form, clean again,
        // can still be left with new changes.
        if (mode !== "product_page") settled.current = true;
      },
      [capture, mode],
    ),
  };
};

export type ProductFormAnalytics = ReturnType<typeof useProductFormAnalytics>;
