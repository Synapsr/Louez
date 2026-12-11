"use client";

/**
 * The pricing section of the product form: base rates, one season's rates, or a
 * flat fee. Composition mirrors the rest of the step — pricing sits beside the
 * stock card, with accessories underneath when the create flow asks for them.
 */

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { format } from "date-fns";
import { CalendarRange, Home, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
  toastManager,
} from "@louez/ui";

import type { TaxSettings } from "@louez/types";
import { cn } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { orpc } from "@/lib/orpc/react";

import { useChoiceStep } from "../hooks/use-choice-step";
import { useProductKindLabels } from "../hooks/use-product-kind-labels";
import { getPricingKindImpact } from "../utils/util.product-kind-choices";
import type {
  AvailableAccessory,
  ProductFormComponentApi,
  ProductFormValues,
  SeasonalPricingData,
} from "../types";
import { PricingDepositField } from "./pricing-deposit-field";
import { PricingLadder } from "./pricing-ladder";
import { PricingModeControl } from "./pricing-mode-control";
import { PricingSecondaryOptions } from "./pricing-secondary-options";
import {
  SeasonalPeriodActionsButton,
  SeasonalSaveIndicator,
  useSeasonalPeriodActions,
} from "./pricing-season-actions";
import { ProductFormCardNumber } from "./product-form-card-number";
import { ProductFormChoiceHeaderAction } from "./product-form-choice-header-action";
import { ProductFormKindExamplesDialog } from "./product-form-kind-examples-dialog";
import { ProductFormPricingKindChoice } from "./product-form-pricing-kind-choice";
import { ProductFormPricingKindSwitch } from "./product-form-pricing-kind-switch";
import { ProductPromotionField } from "./product-promotion-field";
import { ProductFormSectionAccessories } from "./product-form-section-accessories";
import { ProductFormSectionStock } from "./product-form-section-stock";
import { SeasonalPeriodFormDialog } from "./seasonal-period-form-dialog";
import { usePricingDraft } from "./use-pricing-draft";
import { toStoredTiers, useSeasonalPricingDraft } from "./use-seasonal-pricing-draft";
import { seasonalPricingErrorMessage } from "./util.seasonal-pricing-error";

interface PricingStepProps {
  form: ProductFormComponentApi;
  watchedValues: ProductFormValues;
  currency: string;
  currencySymbol: string;
  isSaving: boolean;
  storeTaxSettings?: TaxSettings;
  storeTimezone?: string;
  availableAccessories: AvailableAccessory[];
  showAccessories: boolean;
  showStock?: boolean;
  showValidationErrors?: boolean;
  showUnitValidationErrors?: boolean;
  /** Rows the server rejected as duplicate durations, flagged on submit. */
  duplicateRateTierIndexes?: number[];
  /** Lets the form clear those server-side errors as soon as rates are edited. */
  onRateTiersEdit?: () => void;
  /** Confirmed or ongoing reservations forbid changing the stock kind, so a
   *  consumable cannot leave the flat rate. */
  stockKindLocked?: boolean;
  /** Seasonal props — only passed in edit mode, where a product id exists. */
  productId?: string;
  seasonalPricings?: SeasonalPricingData[];
  selectedSeasonalPeriodId?: string | null;
  onSelectSeasonalPeriod?: (id: string | null) => void;
  onSeasonalPricingsChange?: (pricings: SeasonalPricingData[]) => void;
  isLoadingSeasonalPricings?: boolean;
  /** The member may delete seasons. */
  canDeleteSeasons?: boolean;
  /** Preview rates locally, without seasonal mutations or metadata dialogs. */
  readOnly?: boolean;
  autoFocus?: boolean;
  /**
   * `columns` (the product page): the rates of the period shown on the left,
   * what holds for every period — the pricing kind, how a duration between
   * two rates is billed, the deposit, the VAT, `asideExtra` — on the right.
   * `stack` (creation, demo): one column.
   */
  layout?: "stack" | "columns";
  /** Closes the shared column (the insurance, on the product page). */
  asideExtra?: ReactNode;
}

/** The create stepper shows pricing beside stock (and accessories below); the
 *  edit page renders those as separate sections and asks for pricing alone. */
export function ProductFormStepPricing(props: PricingStepProps) {
  const { showStock = true, showAccessories } = props;
  const card = <PricingCard {...props} />;

  if (!showStock && !showAccessories) return card;

  const stock = (
    <ProductFormSectionStock
      form={props.form}
      watchedValues={props.watchedValues}
      currency={props.currency}
      disabled={props.isSaving}
      showValidationErrors={props.showUnitValidationErrors}
    />
  );

  if (!showAccessories) {
    return (
      <div className="grid gap-xxl">
        {card}
        {stock}
      </div>
    );
  }

  return (
    <>
      <div className="grid gap-xxl">
        {card}
        {stock}
      </div>
      <ProductFormSectionAccessories
        form={props.form}
        availableAccessories={props.availableAccessories}
        currency={props.currency}
        disabled={props.isSaving}
      />
    </>
  );
}

function PricingCard(props: PricingStepProps) {
  const {
    form,
    watchedValues,
    currency,
    currencySymbol,
    isSaving,
    storeTaxSettings,
    storeTimezone,
    productId,
    seasonalPricings = [],
    selectedSeasonalPeriodId = null,
    onSelectSeasonalPeriod,
    onSeasonalPricingsChange,
    isLoadingSeasonalPricings = false,
    canDeleteSeasons = true,
    showValidationErrors = false,
    duplicateRateTierIndexes,
    onRateTiersEdit,
    stockKindLocked = false,
    readOnly = false,
    autoFocus,
    layout = "stack",
    asideExtra,
  } = props;

  const t = useTranslations("dashboard.products.form");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const { mutateAsync: updateSeasonalPricing } = useMutation(
    orpc.dashboard.products.updateSeasonalPricing.mutationOptions(),
  );
  const { dateFns: dateLocale } = useFormatLocale();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<SeasonalPricingData | null>(null);
  // A new product opens on the pricing choice; an existing one on its prices.
  const step = useChoiceStep(Boolean(productId));
  const labels = useProductKindLabels();

  // Picking "Consommable" moves pricing to the flat rate, as its card says: the
  // pricing question is then answered, and its header can still reopen it.
  const [previousStockKind, setPreviousStockKind] = useState(watchedValues.stockKind);
  if (watchedValues.stockKind !== previousStockKind) {
    setPreviousStockKind(watchedValues.stockKind);
    if (
      watchedValues.stockKind === "consumable" &&
      watchedValues.pricingKind === "fixed" &&
      step.isChoosing
    ) {
      step.answer();
    }
  }

  const pricingKind = watchedValues.pricingKind ?? "duration";
  // On a flat rate, what « À la durée » would do: locked, or moving the stock.
  const durationImpact = getPricingKindImpact("duration", {
    stockKind: watchedValues.stockKind,
    stockKindLocked,
  });
  const pricingKindSwitchNote =
    pricingKind !== "fixed"
      ? null
      : durationImpact.blockedByReservations
        ? t("pricingKindDurationBlocked")
        : durationImpact.switchesStockToQuantity
          ? t("pricingKindDurationSwitchesStock")
          : null;

  const baseDraft = usePricingDraft(form, watchedValues, onRateTiersEdit);
  const selectedPeriod =
    seasonalPricings.find((period) => period.id === selectedSeasonalPeriodId) ?? null;

  const handlePriceSaved = useCallback(
    (periodId: string, price: string) => {
      onSeasonalPricingsChange?.(
        seasonalPricings.map((period) => (period.id === periodId ? { ...period, price } : period)),
      );
    },
    [onSeasonalPricingsChange, seasonalPricings],
  );

  const seasonal = useSeasonalPricingDraft({
    period: selectedPeriod,
    fallbackUnit: baseDraft.baseRate.unit,
    fallbackDuration: baseDraft.baseRate.duration,
    isProrated: baseDraft.isProrated,
    onPriceSaved: handlePriceSaved,
    readOnly,
  });

  const isSeason = Boolean(selectedPeriod);
  const draft = isSeason ? seasonal.draft : baseDraft;

  const openNewPeriod = useCallback(() => {
    setEditingPeriod(null);
    setDialogOpen(true);
  }, []);

  const seasonActions = useSeasonalPeriodActions({
    onBeforeDuplicate: seasonal.flush,
    onDeleted: (period) => {
      onSeasonalPricingsChange?.(seasonalPricings.filter((candidate) => candidate.id !== period.id));
      if (period.id === selectedSeasonalPeriodId) onSelectSeasonalPeriod?.(null);
    },
    onDuplicated: (newId) => {
      // The parent refetches on an empty list; then select the copy.
      onSeasonalPricingsChange?.([]);
      onSelectSeasonalPeriod?.(newId);
    },
  });

  /** Leaving a season must not drop what the debounce has not written yet. */
  const selectPeriod = useCallback(
    async (id: string | null) => {
      await seasonal.flush();
      onSelectSeasonalPeriod?.(id);
    },
    [onSelectSeasonalPeriod, seasonal],
  );

  // Today, in the store's calendar: a season whose last day has passed is over.
  const today = format(new Date(), "yyyy-MM-dd");
  // In order of dates, the seasons still to come or under way first; those
  // over at the end, quieter (often kept to be duplicated a year later).
  const orderedSeasons = [
    ...seasonalPricings.filter((period) => period.endDate >= today),
    ...seasonalPricings.filter((period) => period.endDate < today),
  ];

  /**
   * Which rates the grid shows. With no season yet, « Tarifs de base » and the
   * way to add one; with seasons, one tab per set of rates — the base, then
   * each season with its dates — scrolling sideways when they overflow, the
   * active season's menu inside its tab, « Ajouter » pinned at the end.
   * Seasons exist only for prices by duration.
   */
  const ratesTabs =
    productId && pricingKind === "duration" ? (
      seasonalPricings.length === 0 ? (
        <div className="mb-l flex flex-wrap items-center justify-between gap-x-xl gap-y-xs">
          <h3 className="flex items-center gap-s text-body-l font-heavy">
            <Home className="text-muted-foreground size-4" />
            {t("basePricing")}
          </h3>
          {readOnly ? null : (
            // A blue link, as the form's other additions.
            <Button
              type="button"
              variant="ghost"
              touch
              className="text-primary-ink hover:text-primary-ink -me-l h-8 text-body-m"
              disabled={isSaving || isLoadingSeasonalPricings}
              onClick={openNewPeriod}
            >
              <Plus data-slot="icon" className="size-4" />
              {t("addSeasonalPeriod")}
            </Button>
          )}
        </div>
      ) : (
        <div className="mb-xl flex flex-col gap-m">
          <div className="flex items-center gap-m">
          <SeasonTabsBar label={t("seasonalPricing")} activeKey={selectedSeasonalPeriodId ?? "base"}>
            {[null, ...orderedSeasons].map((period) => {
              const isActive = (period?.id ?? null) === selectedSeasonalPeriodId;
              const isOver = Boolean(period && period.endDate < today);
              return (
                // The active season carries its own menu, inside its tab.
                <div
                  key={period?.id ?? "base"}
                  data-tab-key={period?.id ?? "base"}
                  className={cn(
                    "flex shrink-0 items-center corner-full transition-colors",
                    isActive
                      ? "bg-card text-foreground shadow-hairline"
                      : "text-muted-foreground hover:text-foreground",
                    isOver && !isActive && "opacity-60",
                  )}
                >
                  <button
                    data-pricing-period={period?.id}
                    type="button"
                    aria-pressed={isActive}
                    disabled={isLoadingSeasonalPricings}
                    onClick={() => void selectPeriod(period?.id ?? null)}
                    className="focus-visible:ring-ring/50 flex min-w-0 items-center gap-m corner-full px-l py-s text-left outline-none focus-visible:ring-2"
                  >
                    {period ? (
                      <CalendarRange aria-hidden className="size-4 shrink-0" />
                    ) : (
                      <Home aria-hidden className="size-4 shrink-0" />
                    )}
                    <span className="max-w-44 truncate text-body-m font-medium">
                      {period ? period.name : t("basePricing")}
                    </span>
                  </button>
                  {period && isActive && !readOnly ? (
                    <span className="pe-xs">
                      <SeasonalPeriodActionsButton
                        disabled={isSaving || seasonActions.isPending}
                        canDelete={canDeleteSeasons}
                        onEdit={() => {
                          setEditingPeriod(period);
                          setDialogOpen(true);
                        }}
                        onDuplicate={() => void seasonActions.duplicate(period)}
                        onDelete={() => seasonActions.requestDelete(period)}
                      />
                    </span>
                  ) : null}
                </div>
              );
            })}
          </SeasonTabsBar>
          {readOnly ? null : (
            // Short, so the seasons keep the room: the full name for screen readers.
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t("addSeasonalPeriod")}
              touch
              className="text-primary-ink hover:text-primary-ink shrink-0"
              disabled={isSaving || isLoadingSeasonalPricings}
              onClick={openNewPeriod}
            >
              <Plus data-slot="icon" className="size-4" />
              {tCommon("add")}
            </Button>
          )}
          </div>
          {/* The selected season's dates under the tabs, and the way to change
              them (name and dates, in the season's dialog); its rates save
              themselves, said at the end of the line. */}
          {selectedPeriod ? (
            <div className="flex min-h-8 flex-wrap items-center gap-x-m gap-y-xs px-xs">
              <span className="text-muted-foreground text-body-m tabular-nums">
                {format(new Date(`${selectedPeriod.startDate}T00:00:00`), "d MMM yyyy", {
                  locale: dateLocale,
                })}
                {" → "}
                {format(new Date(`${selectedPeriod.endDate}T00:00:00`), "d MMM yyyy", {
                  locale: dateLocale,
                })}
              </span>
              {readOnly ? null : (
                <Button
                  type="button"
                  variant="link"
                  touch
                  className="h-auto p-zero text-body-m"
                  disabled={isSaving}
                  onClick={() => {
                    setEditingPeriod(selectedPeriod);
                    setDialogOpen(true);
                  }}
                >
                  {tCommon("edit")}
                </Button>
              )}
              <span className="ms-auto">
                <SeasonalSaveIndicator status={seasonal.status} />
              </span>
            </div>
          ) : null}
        </div>
      )
    ) : null;

  const promotionField = (
    <form.Field name="promotion">
      {() => (
        <ProductPromotionField
          form={form}
          values={watchedValues}
          timezone={storeTimezone}
          currency={currency}
          disabled={isSaving || readOnly}
          showValidationErrors={showValidationErrors}
        />
      )}
    </form.Field>
  );


  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-m">
          <ProductFormCardNumber value={2} />
          {t("pricing")}
        </CardTitle>
        {/* Choosing: the question, and the way back to the answer if there is
            one. Answered, the mode switch opens the card's content, on the
            left where the eye starts. */}
        {step.isChoosing ? (
          <>
            <CardDescription className="max-sm:col-span-2">{t("pricingKindQuestion")}</CardDescription>
            <CardAction className="max-sm:col-start-2 max-sm:row-start-1">
              <ProductFormChoiceHeaderAction
                step={step}
                choice={labels.pricing[pricingKind]}
                disabled={isSaving || isSeason || readOnly}
              />
            </CardAction>
          </>
        ) : null}
      </CardHeader>

      <CardPanel>
        {step.isChoosing ? (
          <ProductFormPricingKindChoice
            form={form}
            watchedValues={watchedValues}
            showCurrent={step.isAnswered}
            stockKindLocked={stockKindLocked}
            disabled={isSaving}
            invalid={showValidationErrors}
            onChosen={step.answer}
          />
        ) : (
          <>
            {layout === "columns" ? (
              <div className="flex flex-col gap-xxl">
                {/* The kind first, full width: everything under it depends on
                    it. The two answers side by side, as when the product was
                    created, the one in force marked — not a small switch. */}
                <div className="flex flex-col gap-m">
                  <h3 className="text-body-m font-heavy">{t("pricingKindQuestion")}</h3>
                  <ProductFormPricingKindChoice
                    form={form}
                    watchedValues={watchedValues}
                    showCurrent
                    stockKindLocked={stockKindLocked}
                    disabled={isSaving || isSeason || readOnly}
                    onChosen={() => undefined}
                  />
                </div>

                {pricingKind === "duration" ? (
                  // By duration: the rates of the period shown on the left, what
                  // holds for every period on the right; stacked on a phone.
                  <div className="grid items-start gap-xxl lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-[calc(var(--space-xxl)*4/3)]">
                    <div className="min-w-0">
                      {ratesTabs}

                      <PricingLadder
                        draft={draft}
                        form={form}
                        watchedValues={watchedValues}
                        currency={currency}
                        currencySymbol={currencySymbol}
                        storeTaxSettings={storeTaxSettings}
                        disabled={isSaving}
                        autoFocus={autoFocus}
                        scope={isSeason ? "season" : "base"}
                        showValidationErrors={showValidationErrors}
                        duplicateRateTierIndexes={duplicateRateTierIndexes}
                        layout="rates"
                        onSwitchToBase={() => {
                          void selectPeriod(null);
                        }}
                      />
                      {/* Under the rates and their simulation: it applies to them all. */}
                      <div className="mt-xxl">{promotionField}</div>
                    </div>

                    <aside className="flex flex-col gap-xxl corner-l lg:bg-muted lg:p-xl">
                      <h3 className="text-body-m font-heavy">{t("pricingCommonTitle")}</h3>
                      <PricingModeControl
                        draft={baseDraft}
                        currency={currency}
                        disabled={isSaving || readOnly}
                        stacked
                      />
                      <PricingDepositField form={form} currencySymbol={currencySymbol} />
                      <PricingSecondaryOptions
                        form={form}
                        watchedValues={watchedValues}
                        storeTaxEnabled={Boolean(storeTaxSettings?.enabled)}
                        storeTaxRate={storeTaxSettings?.defaultRate}
                      />
                      {asideExtra}
                    </aside>
                  </div>
                ) : (
                  // Flat rate: no period, no rates to tell apart — one column, the
                  // price and the deposit side by side, then what goes with them.
                  <div className="flex flex-col gap-xxl">
                    <PricingLadder
                      draft={draft}
                      form={form}
                      watchedValues={watchedValues}
                      currency={currency}
                      currencySymbol={currencySymbol}
                      storeTaxSettings={storeTaxSettings}
                      disabled={isSaving}
                      autoFocus={autoFocus}
                      scope="fixed"
                      showValidationErrors={showValidationErrors}
                      duplicateRateTierIndexes={duplicateRateTierIndexes}
                    />
                    {promotionField}
                    {asideExtra}
                  </div>
                )}
              </div>
            ) : (
              <>
            {/* The mode first, on the left: what it does beside it, and what
                switching would change under it. */}
            <div className="mb-xxl flex flex-col gap-s">
              <div className="flex flex-col items-start gap-m">
                <ProductFormPricingKindSwitch
                  form={form}
                  watchedValues={watchedValues}
                  stockKindLocked={stockKindLocked}
                  disabled={isSaving || isSeason || readOnly}
                />
                <p className="text-muted-foreground inline-flex min-w-0 items-center gap-xs text-body-m">
                  {t(
                    pricingKind === "fixed"
                      ? "pricingKindFixedDescription"
                      : "pricingKindDurationDescription",
                  )}
                  <ProductFormKindExamplesDialog axis="pricing" value={pricingKind} />
                </p>
              </div>
              {pricingKindSwitchNote && (
                <p className="text-muted-foreground text-body-s">{pricingKindSwitchNote}</p>
              )}
            </div>

            {ratesTabs}

            <PricingLadder
              draft={draft}
              form={form}
              watchedValues={watchedValues}
              currency={currency}
              currencySymbol={currencySymbol}
              storeTaxSettings={storeTaxSettings}
              disabled={isSaving}
              autoFocus={autoFocus}
              scope={isSeason ? "season" : watchedValues.pricingKind === "fixed" ? "fixed" : "base"}
              showValidationErrors={showValidationErrors}
              duplicateRateTierIndexes={duplicateRateTierIndexes}
              onSwitchToBase={() => {
                void selectPeriod(null);
              }}
            />
            {/* Flush under the folded VAT row, so both read as one list; with no
                VAT to fold, it keeps the rates' spacing. */}
            <div
              className={isSeason ? "mt-l" : storeTaxSettings?.enabled ? undefined : "mt-xxl"}
            >
              {promotionField}
            </div>
              </>
            )}
          </>
        )}
      </CardPanel>

      {productId && !readOnly ? seasonActions.dialog : null}

      {productId && !readOnly && (
        <SeasonalPeriodFormDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          productId={productId}
          editingData={
            editingPeriod
              ? {
                  id: editingPeriod.id,
                  name: editingPeriod.name,
                  startDate: editingPeriod.startDate,
                  endDate: editingPeriod.endDate,
                }
              : null
          }
          basePriceDuration={watchedValues.basePriceDuration}
          baseRateTiers={watchedValues.rateTiers || []}
          onCreated={(created: SeasonalPricingData) => {
            onSeasonalPricingsChange?.(
              [...seasonalPricings, created].sort((a, b) => a.startDate.localeCompare(b.startDate)),
            );
            onSelectSeasonalPeriod?.(created.id);
          }}
          /* The dialog deliberately does not persist an edit — it hands the new
             metadata back and expects the caller to write it, price and rates
             included, or the whole period would be saved without them. */
          onUpdated={async (id: string, name: string, startDate: string, endDate: string) => {
            const period = seasonalPricings.find((candidate) => candidate.id === id);
            if (!period) return;

            const isCurrent = id === selectedSeasonalPeriodId;
            const price = (isCurrent ? seasonal.draft.baseRate.price : period.price).replace(
              ",",
              ".",
            );
            const rateTiers = (isCurrent ? seasonal.draft.tiers : toStoredTiers(period, baseDraft.baseRate.unit)).map(
              (tier) => ({
                price: tier.price.replace(",", "."),
                duration: tier.duration,
                unit: tier.unit,
              }),
            );

            try {
              await updateSeasonalPricing({ id, name, startDate, endDate, price, rateTiers });
            } catch (error) {
              toastManager.add({
                title: seasonalPricingErrorMessage(error, t, tErrors),
                type: "error",
              });
              return;
            }

            onSeasonalPricingsChange?.(
              seasonalPricings
                .map((candidate) =>
                  candidate.id === id
                    ? { ...candidate, name, startDate, endDate, price }
                    : candidate,
                )
                .sort((a, b) => a.startDate.localeCompare(b.startDate)),
            );
          }}
        />
      )}
    </Card>
  );
}

/**
 * The bar of rate tabs: it scrolls sideways when the seasons overflow, a fade
 * on the edge saying there is more, and brings the active tab into view.
 */
function SeasonTabsBar({
  label,
  activeKey,
  children,
}: {
  label: string;
  activeKey: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    setFade({
      start: element.scrollLeft > 1,
      end: element.scrollLeft + element.clientWidth < element.scrollWidth - 1,
    });
  }, []);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure]);

  useEffect(() => {
    const element = ref.current;
    const tab = element?.querySelector<HTMLElement>(`[data-tab-key="${activeKey}"]`);
    if (!element || !tab) return;
    const left = tab.offsetLeft - element.offsetLeft;
    if (left < element.scrollLeft || left + tab.offsetWidth > element.scrollLeft + element.clientWidth) {
      element.scrollTo({ left: Math.max(0, left - 8), behavior: "smooth" });
    }
  }, [activeKey]);

  const mask =
    fade.start && fade.end
      ? "[mask-image:linear-gradient(to_right,transparent,black_2rem,black_calc(100%-2rem),transparent)]"
      : fade.end
        ? "[mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)]"
        : fade.start
          ? "[mask-image:linear-gradient(to_right,transparent,black_2rem)]"
          : undefined;

  return (
    <div
      ref={ref}
      role="group"
      // The landing demo points at the rates, then clicks a season.
      data-demo-target="pricing-period-selector"
      aria-label={label}
      onScroll={measure}
      className={cn(
        "flex min-w-0 flex-1 items-stretch gap-xs overflow-x-auto [scrollbar-width:none]",
        "corner-full p-xs",
        "bg-muted",
        "[&::-webkit-scrollbar]:hidden",
        mask,
      )}
    >
      {children}
    </div>
  );
}
