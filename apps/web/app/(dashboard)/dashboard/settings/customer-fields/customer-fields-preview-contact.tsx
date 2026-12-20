"use client";

import { useTranslations } from "next-intl";

import { Checkbox, Input, Label } from "@louez/ui";

/**
 * The contact questions every checkout asks, as the storefront draws them:
 * there for context (Louez always asks them).
 */
export const CustomerFieldsPreviewContact = () => {
  const t = useTranslations("storefront.checkout");

  return (
    <div className="flex flex-col gap-xl">
      <h2 className="text-body-xl font-heavy">{t("steps.contact")}</h2>
      <div className="flex flex-col gap-xl">
        <div className="flex flex-col gap-m">
          <Label>{t("email")}</Label>
          <Input placeholder={t("emailPlaceholder")} />
        </div>
        <div className="grid gap-l @sm/frame:grid-cols-2">
          <div className="flex flex-col gap-m">
            <Label>{t("firstName")}</Label>
            <Input placeholder={t("firstNamePlaceholder")} />
          </div>
          <div className="flex flex-col gap-m">
            <Label>{t("lastName")}</Label>
            <Input placeholder={t("lastNamePlaceholder")} />
          </div>
        </div>
        <div className="flex flex-col gap-m">
          <Label>{t("phone")}</Label>
          <Input placeholder={t("phonePlaceholder")} />
        </div>
        <div className="flex min-h-11 items-center gap-m">
          <Checkbox />
          <span className="text-body-m">{t("isBusinessCustomer")}</span>
        </div>
      </div>
    </div>
  );
};
