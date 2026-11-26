"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@louez/ui";

import { ProductFormCardNumber } from "./product-form-card-number";
import { ProductInfoFields, type ProductInfoFieldsProps } from "./product-info-fields";
import { ProductMediaFields, type ProductMediaFieldsProps } from "./product-media-fields";

type ProductFormSectionProductProps = ProductInfoFieldsProps &
  Omit<ProductMediaFieldsProps, "showPhotosLabel"> & {
    /** The saved product's storefront page, when it is live there. */
    storefrontUrl?: string;
    /**
     * The section is the product page's Produit tab: the tab says what it
     * holds, so the subtitle (« Nom, photos et description… ») is left out.
     */
    hideDescription?: boolean;
  };

export function ProductFormSectionProduct(props: ProductFormSectionProductProps) {
  const t = useTranslations("dashboard.products.form");
  const tDetail = useTranslations("dashboard.products.detail");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ProductFormCardNumber value={1} />
          {t("productSection")}
        </CardTitle>
        {props.hideDescription ? null : (
          <CardDescription className={props.storefrontUrl ? "max-sm:col-span-2" : undefined}>
            {t("productSectionDescription")}
          </CardDescription>
        )}
        {props.storefrontUrl ? (
          // On a phone the link takes its own line, so the subtitle keeps the width.
          <CardAction className="max-sm:contents">
            <Button
              variant="outline"
              size="sm"
              className="max-sm:col-span-2 max-sm:mt-1.5 max-sm:justify-self-end"
              render={
                <a href={props.storefrontUrl} target="_blank" rel="noopener noreferrer" />
              }
            >
              <ExternalLink data-slot="icon" />
              {tDetail("viewOnStorefront")}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-6">
        <ProductMediaFields
          form={props.form}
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
          form={props.form}
          showAiContext={props.showAiContext}
          categories={props.categories}
          onCreateCategory={props.onCreateCategory}
          isCreatingCategory={props.isCreatingCategory}
          onNameInputChange={props.onNameInputChange}
        />
      </CardContent>
    </Card>
  );
}
