"use client";

/**
 * The pricing section of the product form: base rates, one season's rates, or a
 * flat fee. Composition mirrors the rest of the step — pricing sits beside the
 * stock card, with accessories underneath when the create flow asks for them.
 */

import { useCallback, useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { format } from "date-fns";
import { useTranslations } from "next-intl";

import {
  Badge,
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
import { PricingLadder } from "./pricing-ladder";
import { PricingPeriodSelector } from "./pricing-period-selector";
import { SeasonalActionsMenu, SeasonalSaveIndicator } from "./pricing-season-actions";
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
      <div className="grid gap-6">
        {card}
        {stock}
      </div>
    );
  }

  return (
    <>
      <div className="grid gap-6">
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
  } = props;

  const t = useTranslations("dashboard.products.form");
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

  /** Leaving a season must not drop what the debounce has not written yet. */
  const selectPeriod = useCallback(
    async (id: string | null) => {
      await seasonal.flush();
      onSelectSeasonalPeriod?.(id);
    },
    [onSelectSeasonalPeriod, seasonal],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ProductFormCardNumber value={2} />
          {t("pricing")}
        </CardTitle>
        {/* The banner used to repeat the season name shown in the selector and
            spend a whole strip on three rare actions. The dates it alone carried
            are now the card's subtitle; the actions live in the header menu. */}
        {selectedPeriod ? (
          <CardDescription className="tabular-nums max-sm:col-span-2">
            {format(new Date(`${selectedPeriod.startDate}T00:00:00`), "d MMM yyyy", {
              locale: dateLocale,
            })}
            {" → "}
            {format(new Date(`${selectedPeriod.endDate}T00:00:00`), "d MMM yyyy", {
              locale: dateLocale,
            })}
          </CardDescription>
        ) : step.isChoosing ? (
          <CardDescription className="max-sm:col-span-2">{t("pricingKindQuestion")}</CardDescription>
        ) : (
          // Answered: the subtitle says what the mode in force does, and what
          // switching to the other one would change.
          <CardDescription className="max-sm:col-span-2 max-sm:row-start-3">
            <span className="inline-flex items-center gap-1">
              {t(pricingKind === "fixed" ? "pricingKindFixedDescription" : "pricingKindDurationDescription")}
              <ProductFormKindExamplesDialog axis="pricing" value={pricingKind} />
            </span>
            {pricingKindSwitchNote && (
              <span className="mt-1 block text-xs">{pricingKindSwitchNote}</span>
            )}
          </CardDescription>
        )}
        {/* On a phone the action box dissolves into the header grid: the answer
            stays beside the title and the period selector takes its own line
            under the subtitle, right-aligned, instead of wrapping under it. */}
        <CardAction className="flex min-w-0 flex-wrap items-center gap-2 max-sm:contents">
          {/* The answered switch is too wide to sit beside the title on a
              phone: it takes the line under it, full width. */}
          <div
            className={cn(
              "flex items-center gap-2",
              step.isChoosing
                ? "max-sm:col-start-2 max-sm:row-start-1"
                : "max-sm:col-span-2 max-sm:row-start-2 max-sm:mt-2 max-sm:*:last:flex-1",
            )}
          >
            <SeasonalSaveIndicator status={seasonal.status} />
            {step.isChoosing ? (
              <ProductFormChoiceHeaderAction
                step={step}
                choice={labels.pricing[pricingKind]}
                disabled={isSaving || isSeason || readOnly}
              />
            ) : (
              <ProductFormPricingKindSwitch
                form={form}
                watchedValues={watchedValues}
                stockKindLocked={stockKindLocked}
                disabled={isSaving || isSeason || readOnly}
              />
            )}
          </div>

          {productId && !step.isChoosing && (
            <div className="flex items-center gap-1.5 max-sm:col-span-2 max-sm:mt-1.5 max-sm:justify-self-end">
              {/* `[&_button]:h-9` lifts the selector's size="sm" trigger onto the
                  Select's min-h-9, without editing the shipped component. */}
              <div className="[&_button]:h-9">
                <PricingPeriodSelector
                  selectedPeriodId={selectedSeasonalPeriodId}
                  seasonalPricings={seasonalPricings}
                  basePriceValue={watchedValues.basePriceDuration?.price}
                  onSelectPeriod={selectPeriod}
                  onAddPeriod={() => {
                    setEditingPeriod(null);
                    setDialogOpen(true);
                  }}
                  isLoading={isLoadingSeasonalPricings}
                  readOnly={readOnly}
                  autoFocus={autoFocus}
                  trailing={
                    seasonalPricings.length > 0 ? (
                      <Badge variant="secondary" size="sm" className="tabular-nums">
                        {seasonalPricings.length}
                      </Badge>
                    ) : null
                  }
                />
              </div>
              {selectedPeriod && !readOnly && (
                <SeasonalActionsMenu
                  period={selectedPeriod}
                  disabled={isSaving}
                  canDelete={canDeleteSeasons}
                  onBeforeDuplicate={seasonal.flush}
                  onEditMetadata={() => {
                    setEditingPeriod(selectedPeriod);
                    setDialogOpen(true);
                  }}
                  onDeleted={() => {
                    onSeasonalPricingsChange?.(
                      seasonalPricings.filter((period) => period.id !== selectedPeriod.id),
                    );
                    onSelectSeasonalPeriod?.(null);
                  }}
                  onDuplicated={(newId) => {
                    // The parent refetches on an empty list; then select the copy.
                    onSeasonalPricingsChange?.([]);
                    onSelectSeasonalPeriod?.(newId);
                  }}
                />
              )}
            </div>
          )}
        </CardAction>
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
              className={isSeason ? "mt-3" : storeTaxSettings?.enabled ? undefined : "mt-5"}
            >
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
            </div>
          </>
        )}
      </CardPanel>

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
