"use client";

import { type ReactNode, useEffect, useState } from "react";

import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import type { DeliveryAvailability } from "@louez/utils";
import type { TaxSettings } from "@louez/types";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@louez/ui";

import type { ProductFormSectionId } from "../hooks/use-product-form-analytics";
import type { AvailableAccessory, ProductFormValues } from "../types";
import { PricingDepositField } from "./pricing-deposit-field";
import { PricingLadder } from "./pricing-ladder";
import { PricingModeControl } from "./pricing-mode-control";
import { PricingSecondaryOptions } from "./pricing-secondary-options";
import { PricingSimulator } from "./pricing-curve";
import { ProductFormCreateStock } from "./product-form-create-stock";
import type { ProductFormHelpTopic } from "./product-form-help-panel";
import { ProductFormPricingKindSwitch } from "./product-form-pricing-kind-switch";
import { ProductFormSectionAccessories } from "./product-form-section-accessories";
import { ProductFormSectionDelivery } from "./product-form-section-delivery";
import { ProductInfoFields, type ProductInfoFieldsProps } from "./product-info-fields";
import { ProductMediaFields, type ProductMediaFieldsProps } from "./product-media-fields";
import { ProductPromotionField } from "./product-promotion-field";
import { usePricingDraft } from "./use-pricing-draft";
import { getPricingKindImpact } from "../utils/util.product-kind-choices";

type ProductFormCreateCardProps = Omit<ProductInfoFieldsProps, "leadName"> &
  Omit<ProductMediaFieldsProps, "showPhotosLabel"> & {
    watchedValues: ProductFormValues;
    currency: string;
    currencySymbol: string;
    isSaving: boolean;
    storeTaxSettings?: TaxSettings;
    storeTimezone?: string;
    availableAccessories: AvailableAccessory[];
    /** The store lets each product set how it is handed over. */
    storeDelivery: DeliveryAvailability | null;
    showValidationErrors: boolean;
    showUnitValidationErrors: boolean;
    /** The member may delete what the units editor deletes (catalogue variants). */
    canDelete: boolean;
    duplicateRateTierIndexes: number[];
    onRateTiersEdit: () => void;
    /** The folded sections holding a field the last submit refused: they open. */
    sectionsWithErrors: ProductFormSectionId[];
    onSectionOpened: (section: ProductFormSectionId) => void;
    /** The part being filled (focus or pointer), for the help column. */
    onHelpTopicChange: (topic: ProductFormHelpTopic) => void;
  };

/** A block of the page, after the first: a line above, its title, then its fields. */
const Block = ({
  id,
  title,
  aside,
  onEnter,
  children,
}: {
  id?: string;
  title?: string;
  aside?: ReactNode;
  /** Focus or pointer inside: the help column speaks to this block. */
  onEnter?: () => void;
  children: ReactNode;
}) => (
  <section
    id={id}
    onFocusCapture={onEnter}
    onPointerEnter={onEnter}
    className="edge-t-s scroll-mt-8 space-y-l pt-xxl"
  >
    {title || aside ? (
      <div className="flex flex-wrap items-center justify-between gap-m">
        {title ? <h2 className="text-body-l font-heavy">{title}</h2> : null}
        {aside}
      </div>
    ) : null}
    {children}
  </section>
);

/**
 * A new product, flat on the page (piste A of the redesign), in the order it
 * is filled: the photos, the name, the categories and the description; the
 * price (by duration unless said otherwise) with the deposit, once there are
 * two rates how a duration between them is billed and the folded price
 * simulator, then the VAT; how many, and how the stock is followed. The words
 * that explained each field live in the help column, for the part being
 * filled (product-form-help-panel.tsx). What fewer products need is folded:
 * the promotion, the accessories, the delivery mode.
 */
export function ProductFormCreateCard(props: ProductFormCreateCardProps) {
  const {
    form,
    watchedValues,
    currency,
    currencySymbol,
    isSaving,
    storeTaxSettings,
    storeTimezone,
    availableAccessories,
    storeDelivery,
    showValidationErrors,
    showUnitValidationErrors,
    canDelete,
    duplicateRateTierIndexes,
    onRateTiersEdit,
    sectionsWithErrors,
    onSectionOpened,
    onHelpTopicChange,
  } = props;
  const t = useTranslations("dashboard.products.form");
  const draft = usePricingDraft(form, watchedValues, onRateTiersEdit);
  const pricingKind = watchedValues.pricingKind ?? "duration";
  // On a flat rate, what « À la durée » would change: said in words under the
  // switch, as on the product page (a consumable goes back to a quantity).
  const pricingKindSwitchNote =
    pricingKind === "fixed" &&
    getPricingKindImpact("duration", { stockKind: watchedValues.stockKind, stockKindLocked: false })
      .switchesStockToQuantity
      ? t("pricingKindDurationSwitchesStock")
      : null;
  const [openSections, setOpenSections] = useState<ProductFormSectionId[]>([]);

  // A field the submit refused must be seen: its section opens.
  const errorKey = sectionsWithErrors.join(",");
  useEffect(() => {
    if (!errorKey) return;
    setOpenSections((open) => [
      ...open,
      ...(errorKey.split(",") as ProductFormSectionId[]).filter((id) => !open.includes(id)),
    ]);
  }, [errorKey]);

  const folded = (id: ProductFormSectionId, title: string, content: ReactNode) => {
    const isOpen = openSections.includes(id);
    return (
      <Collapsible
        key={id}
        open={isOpen}
        onOpenChange={(next) => {
          setOpenSections((open) => (next ? [...open, id] : open.filter((key) => key !== id)));
          if (next) onSectionOpened(id);
        }}
        className="bg-muted/60 corner-l"
      >
        <CollapsibleTrigger className="group hover:text-foreground flex w-full items-center justify-between gap-m px-l py-l text-start text-body-m font-medium">
          {title}
          <ChevronRight className="text-muted-foreground size-4 transition-transform group-data-panel-open:rotate-90" />
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <div className="px-l pt-xs pb-xl">{content}</div>
        </CollapsiblePanel>
      </Collapsible>
    );
  };

  return (
    <div className="space-y-xxl">
      {/* The product: its photos, its name (large), its categories, its description. */}
      <section
        id="section-product"
        onFocusCapture={() => onHelpTopicChange("product")}
        onPointerEnter={() => onHelpTopicChange("product")}
        className="scroll-mt-8 space-y-xxl"
      >
        <ProductMediaFields
          form={form}
          imagesPreviews={props.imagesPreviews}
          isDragging={props.isDragging}
          isUploadingImages={props.isUploadingImages}
          handleImageUpload={props.handleImageUpload}
          handleDragOver={props.handleDragOver}
          handleDragEnter={props.handleDragEnter}
          handleDragLeave={props.handleDragLeave}
          handleDrop={props.handleDrop}
          removeImage={props.removeImage}
          reorderImages={props.reorderImages}
          recropImage={props.recropImage}
          canRecrop={props.canRecrop}
          imageEnhance={props.imageEnhance}
          imageHistory={props.imageHistory}
          selectImageVersion={props.selectImageVersion}
          deleteImageVersion={props.deleteImageVersion}
          showPhotosLabel
        />
        <ProductInfoFields
          form={form}
          leadName
          quietHints
          showAiContext={props.showAiContext}
          categories={props.categories}
          onCreateCategory={props.onCreateCategory}
          isCreatingCategory={props.isCreatingCategory}
          onNameInputChange={props.onNameInputChange}
        />
      </section>

      {/* The price: by duration (most products) or a flat rate, one click apart. */}
      <Block
        id="section-pricing"
        title={t("create.priceTitle")}
        onEnter={() => onHelpTopicChange("price")}
        aside={
          <div className="flex w-full flex-col gap-xs sm:w-72">
            <ProductFormPricingKindSwitch
              form={form}
              watchedValues={watchedValues}
              stockKindLocked={false}
              disabled={isSaving}
            />
            {pricingKindSwitchNote ? (
              <p className="text-muted-foreground text-body-s">{pricingKindSwitchNote}</p>
            ) : null}
          </div>
        }
      >
        {/* The price and the money the customer leaves side by side: a flat
            price beside the deposit; the rates full width, the deposit under
            them, half width. What the customer pays is said in the help
            column. */}
        {pricingKind === "fixed" ? (
          <div className="grid items-end gap-xl sm:grid-cols-2">
            <PricingLadder
              draft={draft}
              form={form}
              watchedValues={watchedValues}
              currency={currency}
              currencySymbol={currencySymbol}
              storeTaxSettings={storeTaxSettings}
              disabled={isSaving}
              scope="fixed"
              showValidationErrors={showValidationErrors}
              duplicateRateTierIndexes={duplicateRateTierIndexes}
              layout="ladder"
            />
            <PricingDepositField
              form={form}
              currencySymbol={currencySymbol}
              helper={t("create.depositHint")}
            />
          </div>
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
              scope="base"
              showValidationErrors={showValidationErrors}
              duplicateRateTierIndexes={duplicateRateTierIndexes}
              layout="ladder"
            />

            {/* Once a base rate is set: how a duration between periods is
                billed (whole periods or prorated), the radio after each
                answer's words, and under them the price simulator, folded
                with its thumbnail, opened in place. */}
            {draft.hasBaseRate ? (
              <PricingModeControl
                compact
                draft={draft}
                currency={currency}
                disabled={isSaving}
                trailing={
                  <PricingSimulator
                    draft={draft}
                    currency={currency}
                    disabled={isSaving}
                    className="w-full"
                  />
                }
              />
            ) : null}

            <div className="grid gap-xl sm:grid-cols-2">
              <PricingDepositField
                form={form}
                currencySymbol={currencySymbol}
                helper={t("create.depositHint")}
              />
            </div>
          </>
        )}
        <PricingSecondaryOptions
          form={form}
          watchedValues={watchedValues}
          storeTaxEnabled={Boolean(storeTaxSettings?.enabled)}
          storeTaxRate={storeTaxSettings?.defaultRate}
        />
      </Block>

      {/* How the stock is followed, the ways in view, and how many. */}
      <Block
        id="section-stock"
        title={t("create.copiesTitle")}
        onEnter={() => onHelpTopicChange("stock")}
      >
        <ProductFormCreateStock
          form={form}
          watchedValues={watchedValues}
          currency={currency}
          disabled={isSaving}
          showValidationErrors={showUnitValidationErrors}
          canDelete={canDelete}
        />
      </Block>

      {/* What fewer products need, folded. */}
      <div className="flex flex-col gap-s">
        {folded(
          "promotion",
          t("create.promotionTitle"),
          <form.Field name="promotion">
            {() => (
              <ProductPromotionField
                form={form}
                values={watchedValues}
                timezone={storeTimezone}
                currency={currency}
                disabled={isSaving}
                showValidationErrors={showValidationErrors}
              />
            )}
          </form.Field>,
        )}
        {folded(
          "accessories",
          t("accessories"),
          <ProductFormSectionAccessories
            form={form}
            availableAccessories={availableAccessories}
            currency={currency}
            disabled={isSaving}
            bare
          />,
        )}
        {storeDelivery
          ? folded(
              "delivery",
              t("deliveryMode.title"),
              <ProductFormSectionDelivery
                form={form}
                storeDelivery={storeDelivery}
                disabled={isSaving}
                bare
              />,
            )
          : null}
      </div>
    </div>
  );
}
