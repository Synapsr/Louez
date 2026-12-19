"use client";

import { useState } from "react";

import { Tag, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button, Collapsible, CollapsiblePanel, CollapsibleTrigger, Input } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

import { Price } from "@/components/storefront/ui/price";

import type { CheckoutPromo } from "../checkout.types";
import type { PromoValidationError } from "../hooks/use-checkout-promo";

interface CheckoutPromoCodeProps {
  /** A code the customer applied, or the partner's perk, applied for them. */
  promo: CheckoutPromo | null;
  discountAmount: number;
  isValidating: boolean;
  validationError: PromoValidationError | null;
  onValidate: (code: string) => void;
  onRemove: () => void;
  onClearError: () => void;
}

export const CheckoutPromoCode = ({
  promo,
  discountAmount,
  isValidating,
  validationError,
  onValidate,
  onRemove,
  onClearError,
}: CheckoutPromoCodeProps) => {
  const t = useTranslations("storefront.checkout.promoCode");
  const tErrors = useTranslations("errors");
  const [code, setCode] = useState("");

  // Validation keys come from the server as `errors.{errorType}`, so they
  // resolve against the shared `errors` namespace, not this component's.
  const errorMessage = validationError
    ? validationError.key.startsWith("errors.")
      ? tErrors(validationError.key.slice("errors.".length), validationError.params)
      : tErrors("generic")
    : null;

  if (promo) {
    return (
      <div className="flex items-center justify-between gap-l corner-m bg-success/12 px-l py-m text-body-m text-success">
        <div className="flex min-w-0 items-center gap-m">
          <Tag aria-hidden className="size-4 shrink-0" />
          <Badge variant="promo">{promo.source === "code" ? promo.code : t("partnerPerk")}</Badge>
          <Price amount={-discountAmount} size="sm" className="text-success" />
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onRemove}
          aria-label={promo.source === "code" ? t("remove") : t("removePartnerPerk")}
          className="text-success hover:text-success"
        >
          <X />
        </Button>
      </div>
    );
  }

  const submit = () => {
    if (code.trim()) onValidate(code);
  };

  return (
    <Collapsible>
      <CollapsibleTrigger className="flex items-center gap-s text-body-m text-muted-foreground transition-colors duration-200 hover:text-foreground">
        <Tag aria-hidden className="size-4" />
        {t("haveCode")}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="flex flex-col gap-m pt-l">
          <div className="flex gap-m">
            <Input
              placeholder={t("placeholder")}
              value={code}
              autoCapitalize="characters"
              autoCorrect="off"
              aria-label={t("placeholder")}
              onChange={(event) => {
                setCode(event.target.value.toUpperCase());
                if (validationError) onClearError();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  submit();
                }
              }}
              className="flex-1 font-data uppercase"
              disabled={isValidating}
            />
            <Button
              type="button"
              variant="outline"
              onClick={submit}
              isPending={isValidating}
              disabled={!code.trim()}
              className="shrink-0"
            >
              {t("apply")}
            </Button>
          </div>
          {errorMessage && <FieldError className="text-body-s">{errorMessage}</FieldError>}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
};
