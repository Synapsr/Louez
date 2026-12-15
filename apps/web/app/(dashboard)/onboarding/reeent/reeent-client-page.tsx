"use client";

import { Building2, User } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button, Card, Label, Progress, Radio, RadioGroup } from "@louez/ui";
import { ArrowLeftIcon, CheckIcon } from "@louez/ui/icons";

import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { reeentRichTags } from "@/components/shared/reeent-rich-tags";

import { OnboardingStepHeader } from "../_components/step-header";
import { useReeentIntro } from "../_lib/reeent-intro-context";
import { useReeentIntroSlides } from "../_lib/use-reeent-intro-slides";
import { useReeentIntroStep } from "./use-reeent-intro-step";

const STATUS_LABEL_ID = "reeent-intro-status-label";

const STATUS_OPTIONS = [
  { value: "professional", icon: Building2 },
  { value: "individual", icon: User },
] as const;

/**
 * The step people reeent sends over land on. The explanations come first, one
 * screen at a time — ADR 010 asks for them to be displayed, not merely
 * available — then the single pro/particulier question.
 */
export function ReeentClientPage() {
  const t = useTranslations("onboarding.reeent");
  const tCommon = useTranslations("common");
  const slides = useReeentIntroSlides();
  const { status, selectStatus, phase, goToPhase } = useReeentIntro();
  const { submit, isPending } = useReeentIntroStep();

  const slide = slides[phase];

  if (slide) {
    return (
      <>
        <OnboardingStepHeader
          title={t.rich("title", reeentRichTags)}
          description={t("introDescription")}
        />

        {/* An explanation, not an alert: the inset card, the page's ground. */}
        <Card variant="inset" className="min-h-40 gap-l corner-l p-xxl">
          <DashboardIconTile icon={slide.icon} accent={slide.accent} />
          <div className="space-y-s">
            <p className="text-body-m font-medium">{slide.title}</p>

            {slide.amount && (
              <div>
                <p>
                  <span className="text-body-xxl font-heavy">
                    {slide.amount.value}
                  </span>
                  {slide.amount.unit && (
                    <>
                      {" "}
                      <span className="text-muted-foreground text-body-m">{slide.amount.unit}</span>
                    </>
                  )}
                </p>
                {slide.amount.detail && (
                  <p className="text-muted-foreground text-body-m">{slide.amount.detail}</p>
                )}
              </div>
            )}

            {slide.body && (
              <p className="text-muted-foreground text-body-m">{slide.body}</p>
            )}

            {slide.bullets && (
              <ul className="space-y-m pt-xs">
                {slide.bullets.map((bullet) => (
                  <li key={bullet} className="flex items-start gap-m">
                    <CheckIcon className="text-reservation-confirmed mt-xxs size-4 shrink-0" />
                    <span className="text-muted-foreground text-body-m">{bullet}</span>
                  </li>
                ))}
              </ul>
            )}

            {slide.badge && <Badge variant="success">{slide.badge}</Badge>}

            {slide.note && (
              <p className="text-muted-foreground pt-xs text-body-s">{slide.note}</p>
            )}
          </div>
        </Card>

        <div className="mt-xxl flex items-center gap-l">
          {phase > 0 && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={tCommon("previous")}
              onClick={() => goToPhase(phase - 1)}
            >
              <ArrowLeftIcon className="size-4" />
            </Button>
          )}
          <Button className="flex-1" onClick={() => goToPhase(phase + 1)}>
            {tCommon("next")}
          </Button>
        </div>

        <Progress
          aria-label={t("introDescription")}
          segments={slides.length}
          value={phase + 1}
          className="mt-xl"
        />
      </>
    );
  }

  return (
    <>
      <OnboardingStepHeader
        title={t.rich("title", reeentRichTags)}
        description={t("description")}
      />

      <section className="space-y-m">
        <p id={STATUS_LABEL_ID} className="text-body-m font-medium">
          {t("status.label")}
        </p>
        <RadioGroup
          aria-labelledby={STATUS_LABEL_ID}
          className="space-y-m"
          value={status}
          onValueChange={selectStatus}
        >
          {STATUS_OPTIONS.map(({ value, icon }) => (
            <Label
              key={value}
              className="hover:bg-accent/30 has-data-checked:border-foreground/30 has-data-checked:bg-accent/50 has-focus-visible:ring-2 has-focus-visible:ring-ring flex cursor-pointer items-start gap-l corner-l edge-s p-xl transition-colors"
            >
              <Radio value={value} className="absolute size-px opacity-0 sm:size-px" aria-label={t(`status.${value}`)} />
              <DashboardIconTile icon={icon} />
              <div className="space-y-xs">
                <p className="text-body-m font-medium">{t(`status.${value}`)}</p>
                <p className="text-muted-foreground text-body-m">{t(`status.${value}Hint`)}</p>
              </div>
            </Label>
          ))}
        </RadioGroup>
        <p className="text-muted-foreground text-body-m">{t("status.hint")}</p>
      </section>

      <div className="mt-xxl flex items-center gap-l">
        <Button variant="ghost" disabled={isPending} onClick={() => goToPhase(slides.length - 1)}>
          <ArrowLeftIcon className="size-4" />
          {tCommon("back")}
        </Button>
        <Button className="flex-1" disabled={isPending || !status} onClick={submit}>
          {tCommon("next")}
        </Button>
      </div>
    </>
  );
}
