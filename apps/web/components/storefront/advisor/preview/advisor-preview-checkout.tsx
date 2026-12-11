"use client";

import { useTranslations } from "next-intl";

import type { AiAdvisorMode } from "@louez/types";
import { Card, CardContent, Separator } from "@louez/ui";
import { cn } from "@louez/utils";

import { AdvisorAssistantAvatar } from "../advisor-assistant-avatar";
import { AdvisorInput } from "../advisor-input";
import { AdvisorRecommendedCard } from "../advisor-recommended-card";
import { AdvisorVerificationHeader } from "../advisor-verification-header";

interface AdvisorPreviewCheckoutProps {
  mode: AiAdvisorMode;
}

const noop = () => {};

/**
 * The confirm step in outline, with what the mode adds to it: nothing,
 * the recommended card, or the required verification.
 */
export const AdvisorPreviewCheckout = ({ mode }: AdvisorPreviewCheckoutProps) => {
  const t = useTranslations("storefront");
  const isRequired = mode === "required";

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col gap-xl p-xl">
        <p className="text-body-xl font-heavy">{t("checkout.steps.confirm")}</p>
        <div className="flex flex-col gap-m corner-l bg-muted p-l">
          <span className="h-2.5 w-1/3 corner-full bg-foreground/15" />
          <span className="h-2.5 w-1/2 corner-full bg-muted-foreground/20" />
          <span className="h-2.5 w-2/5 corner-full bg-muted-foreground/20" />
        </div>
        {mode === "recommended" ? <AdvisorRecommendedCard /> : null}
        {isRequired ? (
          <Card className="border-primary/30">
            <CardContent className="space-y-xl pt-xxl">
              <AdvisorVerificationHeader />
              <Separator />
              {/* The advisor speaks first: it opens the check with its own
                  question, drawn from the store's instructions. */}
              <div className="flex">
                <AdvisorAssistantAvatar />
                <div className="flex flex-1 flex-col gap-s pt-s" aria-hidden>
                  <span className="h-2.5 w-4/5 corner-full bg-foreground/15" />
                  <span className="h-2.5 w-3/5 corner-full bg-foreground/15" />
                </div>
              </div>
              <AdvisorInput
                onSend={noop}
                isLoading={false}
                className="mx-zero"
                placeholder={t("checkout.advisor.placeholder")}
              />
              <p className="text-center text-body-s text-muted-foreground">
                {t("advisor.disclaimer")}
              </p>
            </CardContent>
          </Card>
        ) : null}
        <div className="flex justify-between gap-xl">
          <span className="h-2.5 w-1/3 corner-full bg-muted-foreground/20" />
          <span className="h-2.5 w-1/5 corner-full bg-foreground/15" />
        </div>
      </div>
      <div className="flex shrink-0 flex-col gap-s edge-t-s p-l">
        <span className={cn("h-11 corner-m bg-primary", isRequired && "opacity-50")} />
        {isRequired ? (
          <p className="text-center text-body-s text-muted-foreground">
            {t("checkout.advisor.completeVerificationHint")}
          </p>
        ) : null}
      </div>
    </div>
  );
};
