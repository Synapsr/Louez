"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PricingKind, PricingMode, StockKind } from "@louez/types";
import {
  Button,
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DropdownMenuContent,
  DropdownMenuItem,
  StepActions,
  toastManager,
} from "@louez/ui";
import {
  createInitialProductImageHistory,
  getCurrencySymbol,
  minutesToPriceDuration,
  priceDurationToMinutes,
  tierDisplayMaxUnit,
} from "@louez/utils";
import {
  type PricingTierInput as LegacyPricingTierInput,
  type ProductUnitInput,
  type RateTierInput,
  createProductSchema,
} from "@louez/validations";

import {
  PageHeader,
  PageHeaderActions,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";

import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SplitButton } from "@/components/shared/split-button";

import { useAppForm } from "@/hooks/form/form";
import { useLeaveGuard } from "@/hooks/use-leave-guard";
import { apiErrorKey } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import { categoriesQueries } from "@/lib/queries/categories.queries";
import { productsQueries } from "@/lib/queries/products.queries";

import { ProductAssuranceSection } from "./components/product-assurance-section";
import { ProductFormCreateCard } from "./components/product-form-create-card";
import {
  ProductFormHelpPanel,
  type ProductFormHelpTopic,
} from "./components/product-form-help-panel";
import { ProductFormPublicationCard } from "./components/product-form-publication-card";
import { ProductFormSectionAccessories } from "./components/product-form-section-accessories";
import { ProductFormSectionProduct } from "./components/product-form-section-product";
import { ProductFormSectionDelivery } from "./components/product-form-section-delivery";
import { ProductFormSectionStock } from "./components/product-form-section-stock";
import { ProductFormStepPricing } from "./components/product-form-step-pricing";
import { ProductFormSummaryPanel } from "./components/product-form-summary-panel";
import { productFormFieldPlace } from "./utils/util.product-form-field-section";
import { ProductImageCropDialog } from "./components/product-image-crop-dialog";
import { ProductImageEnhanceDialog } from "./components/product-image-enhance-dialog";
import { ProductImageEnhancePromoDialog } from "./components/product-image-enhance-promo-dialog";
import { ProductFormTemplatesDialog } from "./components/product-form-templates-dialog";
import {
  type ProductFormSectionId,
  useProductFormAnalytics,
} from "./hooks/use-product-form-analytics";
import { useProductFormMedia } from "./hooks/use-product-form-media";
import { useProductFormMutations } from "./hooks/use-product-form-mutations";
import { getStockOption } from "./utils/util.product-kind-choices";
import { PRODUCT_TEMPLATES, type ProductTemplateId } from "./utils/util.product-templates";
import { toProductSaveInput } from "./utils/util.product-save-input";
import type {
  ProductFormSectionKey,
  BookingAttributeAxisData,
  Category,
  ProductFormComponentApi,
  ProductFormProps,
  ProductFormValues,
  SeasonalPricingData,
} from "./types";
import { FirstProductDialog } from "@/components/dashboard/test-reservation/first-product-dialog";

type ProductFormSubmitIntent = "save" | "save-and-duplicate";
const PRODUCT_COPY_DRAFT_STORAGE_KEY = "louez:product-copy-draft";

interface ProductFormSubmitMeta {
  intent: ProductFormSubmitIntent;
}

function buildProductCopyDraft<T extends ProductFormValues>(value: T, copySuffix: string): T {
  const copyName = value.name.endsWith(copySuffix) ? value.name : `${value.name} ${copySuffix}`;

  return {
    ...value,
    name: copyName,
    status: "active",
    units: (value.units ?? []).map((unit) => {
      if (!("purchasedAt" in unit) || !(unit.purchasedAt instanceof Date)) {
        return unit;
      }

      return {
        ...unit,
        purchasedAt: unit.purchasedAt.toISOString().slice(0, 10),
      };
    }),
  } as T;
}

function saveProductCopyDraft(value: ProductFormValues) {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(PRODUCT_COPY_DRAFT_STORAGE_KEY, JSON.stringify(value));
}

function clearProductCopyDraft() {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(PRODUCT_COPY_DRAFT_STORAGE_KEY);
}

function pricingModeToUnit(mode: PricingMode): "hour" | "day" | "week" {
  if (mode === "hour") return "hour";
  if (mode === "week") return "week";
  return "day";
}

function pricingModeToMinutes(mode: PricingMode): number {
  if (mode === "hour") return 60;
  if (mode === "week") return 10080;
  return 1440;
}

function getDuplicateRateTierIndexes(rateTiers: RateTierInput[] | undefined): number[] {
  if (!rateTiers?.length) return [];

  const byPeriod = new Map<number, number[]>();

  rateTiers.forEach((tier, index) => {
    const period = priceDurationToMinutes(tier.duration, tier.unit);
    const existing = byPeriod.get(period);
    if (existing) {
      existing.push(index);
      return;
    }
    byPeriod.set(period, [index]);
  });

  const duplicates = new Set<number>();
  for (const indexes of byPeriod.values()) {
    if (indexes.length < 2) continue;
    indexes.forEach((index) => duplicates.add(index));
  }

  return Array.from(duplicates).sort((a, b) => a - b);
}

export function ProductForm({
  product,
  stockKindChangeBlockers = [],
  categories,
  currency = "EUR",
  storeTaxSettings,
  storeTimezone,
  storeTheme,
  availableAccessories = [],
  showAiContext = false,
  imageEnhanceEnabled = false,
  imageBackgroundRemovalEnabled = false,
  canDelete = false,
  visibleSection,
  stockDialog,
  onRevealField,
  isFirstProduct = false,
  storeDelivery,
  pageHeader,
}: ProductFormProps) {
  const router = useRouter();
  const t = useTranslations("dashboard.products.form");
  const tDetail = useTranslations("dashboard.products.detail");
  const tCommon = useTranslations("common");
  const tValidation = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const currencySymbol = getCurrencySymbol(currency);

  const isEditMode = !!product;
  // A saved product is edited on its page, in place, one card per tab.
  const isInPlace = isEditMode;
  const hideSection = (key: ProductFormSectionKey) => isInPlace && visibleSection !== key;

  // The right column of a new product is sticky with the page's own scroll:
  // its top offset keeps its bottom on screen when it is taller than the
  // window, so it never needs a scrollbar of its own.
  const asideRef = useRef<HTMLElement>(null);
  const [asideTop, setAsideTop] = useState(16);
  // A new product's help column speaks to the part being filled.
  const [helpTopic, setHelpTopic] = useState<ProductFormHelpTopic>("product");
  useEffect(() => {
    const aside = asideRef.current;
    if (!aside) return;
    const update = () => setAsideTop(Math.min(16, window.innerHeight - aside.offsetHeight - 16));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(aside);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);
  // The store's first live product, just created: its dialog offers the test
  // reservation, then the product list opens.
  const [firstProductId, setFirstProductId] = useState<string | null>(null);
  // The product's delivery mode, only where the store lets products set their own.
  const showsDeliveryMode = storeDelivery.perProductMode;
  const queryClient = useQueryClient();
  const {
    isSaving,
    submitProduct,
    markImagesPersisted,
    getActionErrorMessage,
    getActionErrorDetails,
  } = useProductFormMutations({
    productId: product?.id,
    initialImages: product?.images ?? [],
    initialImageHistory: product?.imageHistory ?? [],
  });

  // Categories live in the React Query cache, the server-rendered list shown
  // until it loads; creations update the cache directly (no router.refresh needed).
  const categoriesQuery = useQuery(categoriesQueries.list());
  const allCategories: Category[] = categoriesQuery.data?.items ?? categories;

  const createCategoryMutation = useMutation(
    orpc.dashboard.categories.create.mutationOptions({
      onSuccess: (created) => {
        queryClient.setQueryData(
          categoriesQueries.list().queryKey,
          (prev: typeof categoriesQuery.data) =>
            prev && !prev.items.some((category) => category.id === created.id)
              ? { ...prev, items: [...prev.items, created] }
              : prev,
        );
        void queryClient.invalidateQueries({
          queryKey: orpc.dashboard.categories.key(),
        });
      },
    }),
  );
  const isCreatingCategory = createCategoryMutation.isPending;
  const [duplicateRateTierIndexes, setDuplicateRateTierIndexes] = useState<number[]>([]);
  const [pendingDuplicateRateTierIndexes, setPendingDuplicateRateTierIndexes] = useState<
    number[] | null
  >(null);
  const hasShownDuplicateRateToastRef = useRef(false);
  const markMediaUploadsPersistedRef = useRef<() => void>(() => undefined);

  // Seasonal pricing state (edit mode only)
  const [seasonalPricings, setSeasonalPricings] = useState<SeasonalPricingData[]>([]);
  const [selectedSeasonalPeriodId, setSelectedSeasonalPeriodId] = useState<string | null>(null);
  const [isLoadingSeasonalPricings, setIsLoadingSeasonalPricings] = useState(false);

  // Seasons save themselves (see use-seasonal-pricing-draft): the form keeps
  // its own copy, read fresh from the API each time it loads them.
  const loadSeasonalPricings = useCallback(
    (productId: string) => {
      setIsLoadingSeasonalPricings(true);
      queryClient
        .fetchQuery({ ...productsQueries.seasonalPricings(productId), staleTime: 0 })
        .then((result) => setSeasonalPricings(result.items))
        .catch(() => undefined)
        .finally(() => setIsLoadingSeasonalPricings(false));
    },
    [queryClient],
  );

  useEffect(() => {
    if (!product?.id) return;
    loadSeasonalPricings(product.id);
  }, [product?.id, loadSeasonalPricings]);

  // When seasonal pricings are emptied (signal to reload), refetch
  useEffect(() => {
    if (!product?.id || seasonalPricings.length > 0) return;
    if (isLoadingSeasonalPricings) return;
    // Only reload if we had a selected period (meaning a duplicate happened)
    if (!selectedSeasonalPeriodId) return;
    loadSeasonalPricings(product.id);
  }, [
    product?.id,
    seasonalPricings.length,
    isLoadingSeasonalPricings,
    selectedSeasonalPeriodId,
    loadSeasonalPricings,
  ]);

  // Convert product pricing tiers to input format
  const initialPricingTiers: LegacyPricingTierInput[] =
    product?.pricingTiers?.map((tier) => ({
      id: tier.id,
      minDuration: tier.minDuration ?? 1,
      discountPercent: parseFloat(tier.discountPercent || "0"),
    })) ?? [];

  const initialRateTiers: RateTierInput[] = (() => {
    if (!product?.pricingTiers?.length) return [];
    const basePrice = parseFloat(product.price || "0") || 0;
    const fallbackMode = (product.pricingMode ?? "day") as PricingMode;
    const tierMaxUnit = tierDisplayMaxUnit(
      product.basePeriodMinutes
        ? minutesToPriceDuration(product.basePeriodMinutes).unit
        : fallbackMode,
    );

    return product.pricingTiers
      .map((tier) => {
        if (tier.price && tier.period) {
          const durationInfo = minutesToPriceDuration(tier.period, tierMaxUnit);
          return {
            id: tier.id,
            price: tier.price,
            duration: durationInfo.duration,
            unit: durationInfo.unit,
            // UI-only: always derive from price/period vs base, never trust persisted legacy value.
            discountPercent: undefined,
          };
        }

        const minDuration = tier.minDuration ?? 1;
        const discount = parseFloat(tier.discountPercent || "0");
        const minutes = minDuration * pricingModeToMinutes(fallbackMode);
        const durationInfo = minutesToPriceDuration(minutes, tierMaxUnit);
        const effectivePerLegacyUnit = basePrice * (1 - discount / 100);
        const totalPrice = effectivePerLegacyUnit * minDuration;

        return {
          id: tier.id,
          price: totalPrice.toFixed(2),
          duration: durationInfo.duration,
          unit: durationInfo.unit,
          discountPercent: discount,
        };
      })
      .sort(
        (a, b) =>
          priceDurationToMinutes(a.duration, a.unit) - priceDurationToMinutes(b.duration, b.unit),
      );
  })();

  // Convert product units to input format
  const initialUnits: ProductUnitInput[] =
    product?.units?.map((unit) => ({
      id: unit.id,
      identifier: unit.identifier,
      attributes: unit.attributes || {},
      hasActiveAssignment: unit.hasActiveAssignment ?? false,
    })) ?? [];

  const initialBookingAttributeAxes: BookingAttributeAxisData[] =
    product?.bookingAttributeAxes?.map((axis, index) => ({
      key: axis.key,
      label: axis.label,
      position: axis.position ?? index,
    })) ?? [];

  const productFormSchema = useMemo(() => createProductSchema(tValidation), [tValidation]);
  const validationFieldLabels = useMemo(
    () =>
      new Map([
        ["accessories", t("accessories")],
        ["basePriceDuration", t("baseRate")],
        ["bookingAttributeAxes", t("stock")],
        ["categoryIds", t("category")],
        ["deliveryMode", t("deliveryMode.title")],
        ["deposit", t("deposit")],
        ["description", t("description")],
        ["images", t("photos")],
        ["name", t("name")],
        // Only fixed pricing validates the flat `price` field on its own.
        ["price", t("fixedPrice")],
        ["promotion", t("promotion.title")],
        ["quantity", t("stock")],
        ["rateTiers", t("additionalRates")],
        ["status", t("publication")],
        ["stockKind", t("stock")],
        ["units", t("stock")],
        ["videoUrl", t("video")],
      ]),
    [t],
  );

  const onRevealFieldRef = useRef(onRevealField);
  onRevealFieldRef.current = onRevealField;

  const scrollToFirstError = useCallback(() => {
    if (typeof window === "undefined") return;
    window.setTimeout(() => {
      // The first one on screen: a hidden tab's fields have no box.
      const firstInvalidElement = Array.from(
        document.querySelectorAll<HTMLElement>(
          '[aria-invalid="true"], [data-invalid="true"], p.text-destructive',
        ),
      ).find((element) => element.getClientRects().length > 0);
      firstInvalidElement?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      firstInvalidElement?.focus({ preventScroll: true });
    }, 120);
  }, []);

  const initialBasePriceDuration = (() => {
    if (product?.basePeriodMinutes) {
      const period = minutesToPriceDuration(product.basePeriodMinutes);
      return {
        price: product.price || "",
        duration: period.duration,
        unit: period.unit,
      };
    }

    return {
      price: product?.price || "",
      duration: 1,
      unit: pricingModeToUnit((product?.pricingMode ?? "day") as PricingMode),
    };
  })();

  const initialPricingKind: PricingKind = product?.pricingKind ?? "duration";
  const initialStockKind: StockKind = product?.stockKind ?? "returnable";

  const defaultSubmitMeta: ProductFormSubmitMeta = { intent: "save" };
  const form = useAppForm({
    onSubmitMeta: defaultSubmitMeta,
    defaultValues: {
      name: product?.name || "",
      description: product?.description || "",
      aiContext: product?.aiContext || "",
      categoryIds: product?.categoryIds ?? (product?.categoryId ? [product.categoryId] : []),
      price: product?.price || "",
      basePriceDuration: initialBasePriceDuration,
      deposit: product?.deposit ?? "",
      quantity: product?.quantity != null ? product.quantity.toString() : "1",
      status: (product?.status ?? "active") as "draft" | "active" | "archived",
      images: product?.images ?? [],
      imageHistory: createInitialProductImageHistory(
        product?.images ?? [],
        product?.imageHistory ?? [],
      ),
      stockKind: initialStockKind,
      deliveryMode: product?.deliveryMode ?? "inherit",
      pricingKind: initialPricingKind,
      pricingMode: (product?.pricingMode ?? "day") as PricingMode,
      pricingTiers: initialPricingTiers,
      rateTiers: initialRateTiers,
      enforceStrictTiers: product?.enforceStrictTiers ?? true,
      taxSettings: product?.taxSettings ?? { inheritFromStore: true },
      promotion: product?.promotion ?? null,
      videoUrl: product?.videoUrl || "",
      accessories: product?.accessories ?? [],
      trackUnits: product?.trackUnits || false,
      units: initialUnits,
      bookingAttributeAxes: initialBookingAttributeAxes,
    },
    validationLogic: revalidateLogic({
      mode: "submit",
      modeAfterSubmission: "change",
    }),
    validators: { onDynamic: productFormSchema },
    onSubmitInvalid: ({ value }) => {
      const validationResult = productFormSchema.safeParse(value);
      const validationDetails = validationResult.success
        ? []
        : Array.from(
            new Set(
              validationResult.error.issues.map((issue) => {
                const rootField = String(issue.path[0] ?? "");
                const fieldLabel = validationFieldLabels.get(rootField);
                return fieldLabel ? `${fieldLabel} : ${issue.message}` : issue.message;
              }),
            ),
          );

      toastManager.add({
        title: t("validationError"),
        description: validationDetails.slice(0, 3).join(" · ") || undefined,
        type: "error",
      });
      // In place, the faulty field may sit on another tab (or in the stock
      // dialog): open it first, so the field brought into view is on screen.
      const firstIssue = validationResult.success ? undefined : validationResult.error.issues[0];
      const place = firstIssue ? productFormFieldPlace(String(firstIssue.path[0] ?? "")) : null;
      if (isInPlace && place && onRevealFieldRef.current) {
        onRevealFieldRef.current(place);
      }
      scrollToFirstError();
    },
    onSubmit: async ({ value, meta }) => {
      const copyDraft =
        meta.intent === "save-and-duplicate" ? buildProductCopyDraft(value, t("copySuffix")) : null;

      if (copyDraft) {
        saveProductCopyDraft(copyDraft);
      } else {
        clearProductCopyDraft();
      }

      try {
        const saved = await submitProduct(toProductSaveInput(value, showsDeliveryMode));
        analyticsRef.current?.submitted(meta.intent);
        markMediaUploadsPersistedRef.current();
        setDuplicateRateTierIndexes([]);
        setPendingDuplicateRateTierIndexes(null);

        if (copyDraft) {
          // Keep the empty defaults: replacing them with the copy would make the
          // next render's options look changed, and TanStack Form would reset
          // the untouched form back to them, emptying the copy.
          form.reset(copyDraft, { keepDefaultValues: true });
          toastManager.add({
            title: t("productCreated"),
            description: t("productCreatedCopyReady"),
            type: "success",
          });
          window.setTimeout(clearProductCopyDraft, 2000);
          window.setTimeout(() => {
            const nameInput = document.querySelector<HTMLInputElement>('input[name="name"]');
            nameInput?.scrollIntoView({ behavior: "smooth", block: "center" });
            nameInput?.focus({ preventScroll: true });
            nameInput?.select();
          }, 50);
          return;
        }

        if (product) {
          toastManager.add({ title: t("productUpdated"), type: "success" });
          // Stay on the tab: what was saved becomes the new baseline, and
          // the page around it (figures, inventory) reloads. Saved from the
          // stock dialog, it closes on the inventory.
          form.reset(value);
          stockDialogRef.current?.onOpenChange(false);
          router.refresh();
          return;
        }

        // As on main: the store's first live product gets its dialog, which
        // offers the test reservation; any other product a plain toast. Both
        // then return to the product list.
        if (isFirstProduct && value.status === "active") {
          setFirstProductId(saved.id);
          return;
        }
        toastManager.add({ title: t("productCreated"), type: "success" });
        router.push("/dashboard/products");
      } catch (error) {
        if (copyDraft) {
          clearProductCopyDraft();
        }

        const details = getActionErrorDetails(error);
        const isDuplicateRatePeriodsError =
          details?.code === "duplicate_rate_periods" &&
          Array.isArray(details.duplicateRateTierIndexes) &&
          details.duplicateRateTierIndexes.length > 0;

        if (isDuplicateRatePeriodsError) {
          const duplicateIndexes = details.duplicateRateTierIndexes ?? [];
          setPendingDuplicateRateTierIndexes(duplicateIndexes);

          toastManager.add({
            title: t("pricingTiers.duplicateDurationError"),
            type: "error",
          });
          return;
        }

        toastManager.add({
          title: getActionErrorMessage(error),
          type: "error",
        });
      }
    },
  });

  const watchedValues = useStore(form.store, (s) => s.values);
  const submissionAttempts = useStore(form.store, (s) => s.submissionAttempts);
  const rateTiersSubmitError = useStore(
    form.store,
    (s) => s.fieldMeta.rateTiers?.errorMap?.onSubmit,
  );
  const hasUnitsSubmitError = useStore(form.store, (s) =>
    Boolean(s.fieldMeta.units?.errorMap?.onSubmit),
  );
  const isDirty = useStore(form.store, (s) => s.isDirty);
  // Unsaved changes, on the product page as in creation: closing the tab,
  // a link out of the page (back arrow, sidebar) and « Annuler » ask first.
  const leaveGuard = useLeaveGuard(isDirty);

  // The form's events (docs/analytics/product-form.md): codes and seconds only.
  const analytics = useProductFormAnalytics({
    mode: isEditMode ? "product_page" : "create",
    isDirty: () => form.state.isDirty,
  });
  const { pricingKindChanged, stockKindChanged } = analytics;
  const analyticsRef = useRef(analytics);
  analyticsRef.current = analytics;
  // A change the person made, not one a template or a restored copy made.
  const silentChangeRef = useRef(false);
  const stockOption = getStockOption(watchedValues);
  const trackedKindsRef = useRef({ pricingKind: watchedValues.pricingKind, stockOption });
  useEffect(() => {
    const previous = trackedKindsRef.current;
    trackedKindsRef.current = { pricingKind: watchedValues.pricingKind, stockOption };
    if (silentChangeRef.current) {
      silentChangeRef.current = false;
      return;
    }
    if (watchedValues.pricingKind && watchedValues.pricingKind !== previous.pricingKind) {
      pricingKindChanged(watchedValues.pricingKind);
    }
    if (stockOption !== previous.stockOption) stockKindChanged(stockOption);
  }, [pricingKindChanged, stockKindChanged, stockOption, watchedValues.pricingKind]);

  const handleTemplateApplied = useCallback(
    (id: ProductTemplateId) => {
      const template = PRODUCT_TEMPLATES.find((candidate) => candidate.id === id);
      // The template's own event says what it set: no kind change on top.
      if (
        template &&
        (template.pricingKind !== (watchedValues.pricingKind ?? "duration") ||
          template.stock !== stockOption)
      ) {
        silentChangeRef.current = true;
      }
      analytics.templateApplied(id);
    },
    [analytics, stockOption, watchedValues.pricingKind],
  );

  // A new product's folded sections holding a field the last submit refused.
  const sectionErrorKey = useStore(form.store, (s) => {
    const hasError = (name: string) =>
      ((s.fieldMeta as Record<string, { errors?: unknown[] } | undefined>)[name]?.errors?.length ??
        0) > 0;
    const sections: ProductFormSectionId[] = [];
    if (hasError("promotion")) sections.push("promotion");
    if (hasError("accessories")) sections.push("accessories");
    if (hasError("deliveryMode")) sections.push("delivery");
    return sections.join(",");
  });
  const sectionsWithErrors = useMemo(
    () => (sectionErrorKey ? (sectionErrorKey.split(",") as ProductFormSectionId[]) : []),
    [sectionErrorKey],
  );
  const imagesPreviews = useStore(form.store, (s) => s.values.images ?? []);
  const imageHistory = useStore(form.store, (s) => s.values.imageHistory ?? []);
  const media = useProductFormMedia({
    form: form as unknown as ProductFormComponentApi,
    productId: product?.id,
    productName: watchedValues.name,
    imagesPreviews,
    imageHistory,
    imageEnhanceEnabled,
    imageBackgroundRemovalEnabled,
  });

  useEffect(() => {
    markMediaUploadsPersistedRef.current = media.markUploadsPersisted;
  }, [media.markUploadsPersisted]);

  useEffect(() => {
    if (product || typeof window === "undefined") return;

    const storedDraft = window.sessionStorage.getItem(PRODUCT_COPY_DRAFT_STORAGE_KEY);
    if (!storedDraft) return;

    try {
      const parsedDraft: unknown = JSON.parse(storedDraft);
      const validationResult = productFormSchema.safeParse(parsedDraft);
      if (!validationResult.success) {
        clearProductCopyDraft();
        return;
      }

      silentChangeRef.current = true;
      form.reset(validationResult.data, { keepDefaultValues: true });
      markImagesPersisted(validationResult.data.images, validationResult.data.imageHistory);
      markMediaUploadsPersistedRef.current();
      clearProductCopyDraft();
    } catch {
      clearProductCopyDraft();
    }
  }, [form, markImagesPersisted, product, productFormSchema]);

  const handleReset = useCallback(() => {
    form.reset();
  }, [form]);

  // The stock dialog's Annuler (or Échap) undoes what changed while it was
  // open, and only that: unsaved changes made in other tabs before it stay.
  const stockDialogRef = useRef(stockDialog);
  stockDialogRef.current = stockDialog;
  const stockSnapshotRef = useRef<{
    values: Record<string, unknown>;
    wasDirty: boolean;
  } | null>(null);
  const isStockDialogOpen = stockDialog?.open ?? false;
  useEffect(() => {
    stockSnapshotRef.current = isStockDialogOpen
      ? {
          values: { ...(form.state.values as Record<string, unknown>) },
          wasDirty: form.state.isDirty,
        }
      : null;
  }, [form, isStockDialogOpen]);
  const cancelStockDialog = useCallback(() => {
    const snapshot = stockSnapshotRef.current?.values;
    if (stockSnapshotRef.current && !stockSnapshotRef.current.wasDirty) {
      // Nothing was pending when it opened: back to what is saved, and the
      // save bar stays away.
      form.reset();
    } else if (snapshot) {
      const current = form.state.values as Record<string, unknown>;
      for (const key of Object.keys({ ...snapshot, ...current })) {
        if (current[key] !== snapshot[key]) {
          form.setFieldValue(key as never, snapshot[key] as never);
        }
      }
    }
    stockDialogRef.current?.onOpenChange(false);
  }, [form]);

  const handleCreateCategory = useCallback(
    async (name: string): Promise<string | null> => {
      const trimmed = name.trim();
      if (!trimmed) return null;

      try {
        const created = await createCategoryMutation.mutateAsync({
          name: trimmed,
        });
        toastManager.add({ title: t("categoryCreated"), type: "success" });
        return created.id;
      } catch (error) {
        const key = apiErrorKey(error);
        toastManager.add({
          title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
          type: "error",
        });
        return null;
      }
    },
    [createCategoryMutation.mutateAsync, t, tErrors],
  );

  const clearSubmitError = useCallback(
    (name: "name" | "price" | "quantity" | "units" | "rateTiers") => {
      form.setFieldMeta(name, (prev) => ({
        ...prev,
        errorMap: {
          ...prev?.errorMap,
          onSubmit: undefined,
        },
      }));
    },
    [form],
  );

  const clearDuplicateRateTierErrors = useCallback(() => {
    setDuplicateRateTierIndexes((prev) => (prev.length > 0 ? [] : prev));
    setPendingDuplicateRateTierIndexes(null);
    clearSubmitError("rateTiers");
  }, [clearSubmitError]);

  // Fixed pricing keeps any rate tiers around in form state but never submits
  // them, so their duplicates must not block the save.
  const localDuplicateRateTierIndexes = useMemo(
    () =>
      watchedValues.pricingKind === "fixed"
        ? []
        : getDuplicateRateTierIndexes(watchedValues.rateTiers as RateTierInput[]),
    [watchedValues.pricingKind, watchedValues.rateTiers],
  );
  const effectiveDuplicateRateTierIndexes = useMemo(
    () =>
      Array.from(new Set([...duplicateRateTierIndexes, ...localDuplicateRateTierIndexes])).sort(
        (a, b) => a - b,
      ),
    [duplicateRateTierIndexes, localDuplicateRateTierIndexes],
  );

  useEffect(() => {
    if (!pendingDuplicateRateTierIndexes?.length) return;

    setDuplicateRateTierIndexes(pendingDuplicateRateTierIndexes);
    form.setFieldMeta("rateTiers", (prev) => ({
      ...prev,
      isTouched: true,
      errorMap: {
        ...prev?.errorMap,
        onSubmit: t("pricingTiers.duplicateDurationError"),
      },
    }));

    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        document
          .getElementById("section-pricing")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }

    setPendingDuplicateRateTierIndexes(null);
  }, [form, pendingDuplicateRateTierIndexes, t]);

  useEffect(() => {
    const hasDuplicateRates = localDuplicateRateTierIndexes.length > 0;
    const hasSubmitted = submissionAttempts > 0;

    if (!hasDuplicateRates || !hasSubmitted) {
      hasShownDuplicateRateToastRef.current = false;
      return;
    }

    form.setFieldMeta("rateTiers", (prev) => ({
      ...prev,
      isTouched: true,
      errorMap: {
        ...prev?.errorMap,
        onSubmit: t("pricingTiers.duplicateDurationError"),
      },
    }));

    if (!hasShownDuplicateRateToastRef.current) {
      toastManager.add({
        title: t("pricingTiers.duplicateDurationError"),
        type: "error",
      });
      hasShownDuplicateRateToastRef.current = true;
    }
  }, [form, localDuplicateRateTierIndexes, submissionAttempts, t, rateTiersSubmitError]);

  const selectedCategories = allCategories.filter((c) =>
    (watchedValues.categoryIds ?? []).includes(c.id),
  );

  const effectivePricingMode: PricingMode =
    watchedValues.basePriceDuration?.unit === "week"
      ? "week"
      : watchedValues.basePriceDuration?.unit === "day"
        ? "day"
        : "hour";

  const durationPriceLabel =
    effectivePricingMode === "day"
      ? t("pricePerDay")
      : effectivePricingMode === "hour"
        ? t("pricePerHour")
        : t("pricePerWeek");
  const priceLabel =
    watchedValues.pricingKind === "fixed" ? t("fixedPriceLabel") : durationPriceLabel;
  const stockSection = product ? (
    <ProductFormSectionStock
      form={form as unknown as ProductFormComponentApi}
      canDelete={canDelete}
      productId={product.id}
      stockKindChangeBlockers={stockKindChangeBlockers}
      watchedValues={watchedValues}
      currency={currency}
      disabled={isSaving}
      showValidationErrors={hasUnitsSubmitError || submissionAttempts > 0}
      prominentMode={isInPlace}
      // With a stock dialog, the section only ever renders inside it.
      inDialog={Boolean(stockDialog)}
    />
  ) : null;

  const accessoriesSection = (
    <div id="section-accessories" className="scroll-mt-8" hidden={hideSection("accessories")}>
      <ProductFormSectionAccessories
        form={form as unknown as ProductFormComponentApi}
        availableAccessories={availableAccessories}
        currency={currency}
        disabled={isSaving}
        asTab={isInPlace}
      />
    </div>
  );

  const publicationCard = (
    <ProductFormPublicationCard form={form as unknown as ProductFormComponentApi} />
  );

  // Hidden, no section or table of contents entry says anything of it, and
  // the save leaves the mode to the server (`toProductSaveInput`).
  const deliverySection = showsDeliveryMode ? (
    <div id="section-delivery" className="scroll-mt-8" hidden={hideSection("stock")}>
      <ProductFormSectionDelivery
        form={form as unknown as ProductFormComponentApi}
        storeDelivery={storeDelivery}
        disabled={isSaving}
      />
    </div>
  ) : null;

  // A saved product: its cards, one per tab of its page.
  if (isEditMode) {
    return (
      <>
        <form.AppForm>
          <form.Form>
            <div className="relative flex gap-[calc(var(--space-xxl)*5/3)]">
              <div className="min-w-0 flex-1 space-y-xxl">
                <div id="section-product" className="scroll-mt-8" hidden={hideSection("product")}>
                  <ProductFormSectionProduct
                    hideDescription={isInPlace}
                    form={form as unknown as ProductFormComponentApi}
                    showAiContext={showAiContext}
                    categories={allCategories}
                    onCreateCategory={handleCreateCategory}
                    isCreatingCategory={isCreatingCategory}
                    onNameInputChange={(event, handleChange) => {
                      form.setFieldMeta("name", (prev) => ({
                        ...prev,
                        errorMap: { ...prev?.errorMap, onSubmit: undefined },
                      }));
                      handleChange(event.target.value);
                    }}
                    imagesPreviews={imagesPreviews}
                    isDragging={media.isDragging}
                    isUploadingImages={media.isUploadingImages}
                    handleImageUpload={media.handleImageUpload}
                    handleDragOver={media.handleDragOver}
                    handleDragEnter={media.handleDragEnter}
                    handleDragLeave={media.handleDragLeave}
                    handleDrop={media.handleDrop}
                    removeImage={media.removeImage}
                    reorderImages={media.reorderImages}
                    recropImage={media.recropImage}
                    canRecrop={true}
                    imageEnhance={media.imageEnhance}
                    imageHistory={imageHistory}
                    selectImageVersion={media.selectImageVersion}
                    deleteImageVersion={media.deleteImageVersion}
                  />
                </div>

                <div id="section-pricing" className="scroll-mt-8" hidden={hideSection("pricing")}>
                  <ProductFormStepPricing
                    form={form as unknown as ProductFormComponentApi}
                    watchedValues={watchedValues}
                    currency={currency}
                    currencySymbol={currencySymbol}
                    isSaving={isSaving}
                    duplicateRateTierIndexes={effectiveDuplicateRateTierIndexes}
                    onRateTiersEdit={clearDuplicateRateTierErrors}
                    stockKindLocked={stockKindChangeBlockers.length > 0}
                    storeTaxSettings={storeTaxSettings}
                    storeTimezone={storeTimezone}
                    showValidationErrors={submissionAttempts > 0}
                    productId={product?.id}
                    seasonalPricings={seasonalPricings}
                    selectedSeasonalPeriodId={selectedSeasonalPeriodId}
                    onSelectSeasonalPeriod={setSelectedSeasonalPeriodId}
                    onSeasonalPricingsChange={setSeasonalPricings}
                    isLoadingSeasonalPricings={isLoadingSeasonalPricings}
                    canDeleteSeasons={canDelete}
                    // On the product page: the shared settings in a column of
                    // their own, the insurance closing it.
                    layout={isInPlace ? "columns" : "stack"}
                    asideExtra={
                      isInPlace && product?.id ? (
                        <ProductAssuranceSection productId={product.id} />
                      ) : undefined
                    }
                  />
                </div>

                {stockDialog ? null : (
                  <div id="section-stock" className="scroll-mt-8" hidden={hideSection("stock")}>
                    {stockSection}
                  </div>
                )}

                {deliverySection}

                {accessoriesSection}
              </div>
            </div>

            {/* Under the stock dialog the bar would be out of reach: the
                dialog has its own buttons. */}
            <FloatingSaveBar
              isDirty={isDirty && !isStockDialogOpen}
              isLoading={isSaving}
              onReset={handleReset}
            />
            {leaveGuard.dialog}

            {stockDialog ? (
              <Dialog
                open={stockDialog.open}
                onOpenChange={(open) =>
                  open ? stockDialog.onOpenChange(true) : cancelStockDialog()
                }
              >
                <DialogPopup className="sm:max-w-4xl">
                  {/* A dense data dialog (the stock mode, every unit, the
                      series): a plain header, no Ciel nor key (DA.md, « En-tête
                      héros des dialogues »), so the table starts high. */}
                  <DialogHeader>
                    <DialogTitle>{tDetail("inventory.manageStock")}</DialogTitle>
                  </DialogHeader>
                  {/* The stock section as the dialog's content: no card nor
                      frame of its own, no title repeating the dialog's. */}
                  <DialogPanel>
                    <div id="section-stock">{stockSection}</div>
                  </DialogPanel>
                  <DialogFooter>
                    <Button
                      data-dismiss
                      type="button"
                      variant="outline"
                      onClick={cancelStockDialog}
                      disabled={isSaving}
                    >
                      {tCommon("cancel")}
                    </Button>
                    <Button
                      type="button"
                      isPending={isSaving}
                      disabled={!isDirty}
                      onClick={() => form.handleSubmit()}
                    >
                      {tCommon("save")}
                    </Button>
                  </DialogFooter>
                </DialogPopup>
              </Dialog>
            ) : null}
          </form.Form>
        </form.AppForm>

        <ProductImageCropDialog
          open={media.isCropDialogOpen}
          items={media.cropQueueItems}
          selectedIndex={media.selectedCropIndex}
          canGoToPrevious={media.canGoToPreviousCropItem}
          canGoToNext={media.canGoToNextCropItem}
          isUploading={media.isUploadingImages}
          isPreparing={media.isPreparingCrop}
          isFreshSession={media.isFreshCropSession}
          imageEnhance={media.imageEnhance}
          aiSession={media.cropAiSession}
          reviewItems={media.enhanceReviewItems}
          onClose={media.closeCropDialog}
          onSelectIndex={media.setSelectedCropIndex}
          onPrevious={media.goToPreviousCropItem}
          onNext={media.goToNextCropItem}
          onCropChange={media.setCropValue}
          onApplyCrop={media.applyCurrentCropAndProceed}
          onSkipCrop={media.keepCurrentCropOriginalAndProceed}
          onStartAi={media.startAiOnCurrentCropImage}
          onEnhanceAll={media.enhanceAllCropImages}
          onRetryAi={media.retryCropAiSession}
          onResolveReviewItem={media.resolveCropAiReviewItem}
          onReplaceCurrentImage={media.replaceCurrentCropImage}
        />

        <ProductImageEnhanceDialog
          open={media.isEnhanceReviewOpen}
          items={media.enhanceReviewItems}
          onAccept={media.acceptEnhancedImage}
          onReject={media.rejectEnhancedImage}
          onClose={media.closeEnhanceReview}
        />

        <ProductImageEnhancePromoDialog
          open={media.isEnhancePromoOpen}
          onClose={media.closeEnhancePromo}
          reason={media.enhancePromoReason ?? "feature-unavailable"}
          creditsPerImage={media.imageEnhance.credits.enhanceCredits}
        />
      </>
    );
  }

  // Create mode: single page with form sections + sticky summary panel
  return (
    <>
      {pageHeader ? (
        <PageHeader>
          <PageHeaderContent>
            <PageHeaderTitle>{pageHeader.title}</PageHeaderTitle>
            {/* From sm up the products page's size, near the body size it had. */}
            <PageHeaderDescription className="sm:text-body-l">
              {pageHeader.description}
            </PageHeaderDescription>
          </PageHeaderContent>
          {/* Starting from what the product is like: the pricing and the stock set. */}
          <PageHeaderActions>
            <ProductFormTemplatesDialog
              form={form as unknown as ProductFormComponentApi}
              watchedValues={watchedValues}
              disabled={isSaving}
              onOpened={analytics.templatesOpened}
              onApplied={handleTemplateApplied}
            />
          </PageHeaderActions>
        </PageHeader>
      ) : null}
      <form.AppForm>
        <form.Form className="space-y-xxl">
          <div className="flex flex-col gap-xxl lg:flex-row lg:items-start">
            <div className="min-w-0 flex-1">
              <ProductFormCreateCard
                form={form as unknown as ProductFormComponentApi}
                watchedValues={watchedValues}
                currency={currency}
                currencySymbol={currencySymbol}
                isSaving={isSaving}
                storeTaxSettings={storeTaxSettings}
                storeTimezone={storeTimezone}
                availableAccessories={availableAccessories}
                storeDelivery={showsDeliveryMode ? storeDelivery : null}
                showValidationErrors={submissionAttempts > 0}
                showUnitValidationErrors={hasUnitsSubmitError || submissionAttempts > 0}
                canDelete={canDelete}
                duplicateRateTierIndexes={effectiveDuplicateRateTierIndexes}
                onRateTiersEdit={clearDuplicateRateTierErrors}
                sectionsWithErrors={sectionsWithErrors}
                onSectionOpened={analytics.sectionOpened}
                onHelpTopicChange={setHelpTopic}
                showAiContext={showAiContext}
                categories={allCategories}
                onCreateCategory={handleCreateCategory}
                isCreatingCategory={isCreatingCategory}
                onNameInputChange={(event, handleChange) => {
                  form.setFieldMeta("name", (prev) => ({
                    ...prev,
                    errorMap: { ...prev?.errorMap, onSubmit: undefined },
                  }));
                  handleChange(event.target.value);
                }}
                imagesPreviews={imagesPreviews}
                isDragging={media.isDragging}
                isUploadingImages={media.isUploadingImages}
                handleImageUpload={media.handleImageUpload}
                handleDragOver={media.handleDragOver}
                handleDragEnter={media.handleDragEnter}
                handleDragLeave={media.handleDragLeave}
                handleDrop={media.handleDrop}
                removeImage={media.removeImage}
                reorderImages={media.reorderImages}
                recropImage={media.recropImage}
                canRecrop={false}
                imageEnhance={media.imageEnhance}
                imageHistory={imageHistory}
                selectImageVersion={media.selectImageVersion}
                deleteImageVersion={media.deleteImageVersion}
              />
            </div>

            {/* Publication first, then the product as the catalog shows it. On a
                computer the column stays in view with the page's one scroll:
                pinned at the top when it fits, else once its bottom is
                reached. On a phone it closes the form, above the create button. */}
            <aside
              ref={asideRef}
              style={{ top: asideTop }}
              className="w-full shrink-0 space-y-xxl lg:sticky lg:w-80 xl:w-88"
            >
              {publicationCard}
              <ProductFormSummaryPanel
                storeTheme={storeTheme}
                watchedValues={watchedValues}
                imagesPreviews={imagesPreviews}
                selectedCategories={selectedCategories}
                priceLabel={priceLabel}
                currency={currency}
                help={
                  <ProductFormHelpPanel
                    topic={helpTopic}
                    form={form as unknown as ProductFormComponentApi}
                    watchedValues={watchedValues}
                    currency={currency}
                    showAiContext={showAiContext}
                  />
                }
              />
            </aside>
          </div>

          {/* Actions. The bar reaches the frame's edges: it bleeds by the
              dashboard's own gutter (16px), not the stepper's default 32px,
              which overflowed the page sideways. */}
          <StepActions className="-mx-(--dashboard-gutter) sm:-mx-(--dashboard-gutter) sm:px-(--dashboard-gutter) lg:-mx-(--dashboard-gutter) lg:px-(--dashboard-gutter)">
            <div>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() =>
                  leaveGuard.guard(() => {
                    clearProductCopyDraft();
                    router.push("/dashboard/products");
                  })
                }
              >
                {tCommon("cancel")}
              </Button>
              {leaveGuard.dialog}
            </div>

            {/* The main action says what the click does: publish the
                product, or keep it as a draft, as the Publication card says. */}
            <SplitButton
              type="submit"
              size="lg"
              isPending={isSaving}
              // Always clickable, as before: a click with something missing
              // marks the fields, says what is missing in a toast and brings
              // the first one into view (`onSubmitInvalid`).
              menuLabel={t("createAndDuplicate")}
              className="max-sm:h-12 max-sm:corner-l"
              menu={
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem
                    onClick={() => form.handleSubmit({ intent: "save-and-duplicate" })}
                  >
                    <Copy />
                    {t("createAndDuplicate")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              }
            >
              {!isSaving && <Check className="size-4" />}
              {watchedValues.status === "draft" ? t("saveAsDraft") : t("createProduct")}
            </SplitButton>
          </StepActions>
        </form.Form>
      </form.AppForm>

      <ProductImageCropDialog
        open={media.isCropDialogOpen}
        items={media.cropQueueItems}
        selectedIndex={media.selectedCropIndex}
        canGoToPrevious={media.canGoToPreviousCropItem}
        canGoToNext={media.canGoToNextCropItem}
        isUploading={media.isUploadingImages}
        isPreparing={media.isPreparingCrop}
        isFreshSession={media.isFreshCropSession}
        imageEnhance={media.imageEnhance}
        aiSession={media.cropAiSession}
        reviewItems={media.enhanceReviewItems}
        onClose={media.closeCropDialog}
        onSelectIndex={media.setSelectedCropIndex}
        onPrevious={media.goToPreviousCropItem}
        onNext={media.goToNextCropItem}
        onCropChange={media.setCropValue}
        onApplyCrop={media.applyCurrentCropAndProceed}
        onSkipCrop={media.keepCurrentCropOriginalAndProceed}
        onStartAi={media.startAiOnCurrentCropImage}
        onEnhanceAll={media.enhanceAllCropImages}
        onRetryAi={media.retryCropAiSession}
        onResolveReviewItem={media.resolveCropAiReviewItem}
        onReplaceCurrentImage={media.replaceCurrentCropImage}
      />

      <ProductImageEnhanceDialog
        open={media.isEnhanceReviewOpen}
        items={media.enhanceReviewItems}
        onAccept={media.acceptEnhancedImage}
        onReject={media.rejectEnhancedImage}
        onClose={media.closeEnhanceReview}
      />

      <ProductImageEnhancePromoDialog
        open={media.isEnhancePromoOpen}
        onClose={media.closeEnhancePromo}
        reason={media.enhancePromoReason ?? "feature-unavailable"}
        creditsPerImage={media.imageEnhance.credits.enhanceCredits}
      />

      {/* Closed before the router moves on: the form stays behind, kept as it was
          (cacheComponents), and must not show the dialog again on the way back. */}
      <FirstProductDialog
        open={firstProductId !== null}
        onClose={() => {
          setFirstProductId(null);
          router.push("/dashboard/products");
        }}
        onExistingTest={(reservationId) => {
          setFirstProductId(null);
          router.push(`/dashboard/reservations/${reservationId}`);
        }}
      />
    </>
  );
}
