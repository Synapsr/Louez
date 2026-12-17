"use client";

import { useTranslations } from "next-intl";

import {
  Card,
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
    /**
     * The section is the product page's Produit tab: the tab says what it
     * holds, so the subtitle (« Nom, photos et description… ») is left out.
     */
    hideDescription?: boolean;
  };

export function ProductFormSectionProduct(props: ProductFormSectionProductProps) {
  const t = useTranslations("dashboard.products.form");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-m">
          <ProductFormCardNumber value={1} />
          {t("productSection")}
        </CardTitle>
        {props.hideDescription ? null : (
          <CardDescription>{t("productSectionDescription")}</CardDescription>
        )}
      </CardHeader>
      <CardContent className="space-y-xxl">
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
