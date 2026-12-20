"use client";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { Input } from "@louez/ui";
import { Label } from "@louez/ui";
import { Radio, RadioGroup } from "@louez/ui";

import { ACQUISITION_CHANNELS, type AcquisitionChannel } from "@louez/validations";

import { OnboardingStepHeader } from "../_components/step-header";
import { useSourceStep } from "./use-source-step";

const CHANNEL_LABEL_KEY: Record<AcquisitionChannel, string> = {
  word_of_mouth: "wordOfMouth",
  search_engine: "searchEngine",
  instagram_tiktok: "instagramTiktok",
  facebook: "facebook",
  youtube: "youtube",
  ai_assistant: "aiAssistant",
  ads: "ads",
  other: "other",
};

export function SourceClientPage() {
  const t = useTranslations("onboarding.source");
  const { form, channel, handleSkip, isSkipping, isPending } = useSourceStep();

  return (
    <>
      <OnboardingStepHeader title={t("title")} description={t("description")} />
      <form.AppForm>
        <form.Form className="space-y-xxl">
          <div className="space-y-xs">
            <form.Field name="channel">
              {(field) => (
                <RadioGroup
                  value={field.state.value}
                  onValueChange={(value) => {
                    if (value !== null) {
                      field.handleChange(value as AcquisitionChannel);
                    }
                  }}
                  className="gap-xs"
                >
                  {ACQUISITION_CHANNELS.map((option) => (
                    <Label
                      key={option}
                      className="hover:bg-accent/30 has-data-checked:bg-accent/50 flex cursor-pointer items-center gap-l corner-m px-l py-l text-body-m font-regular transition-colors"
                    >
                      <Radio value={option} />
                      {t(CHANNEL_LABEL_KEY[option])}
                    </Label>
                  ))}
                </RadioGroup>
              )}
            </form.Field>

            {channel === "other" && (
              <form.Field name="other">
                {(field) => (
                  <Input
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    placeholder={t("otherPlaceholder")}
                    autoFocus
                  />
                )}
              </form.Field>
            )}
          </div>

          <div className="flex items-center gap-l pt-m">
            <Button
              type="button"
              variant="ghost"
              className="text-muted-foreground"
              onClick={handleSkip}
              disabled={isPending}
              isPending={isSkipping}
            >
              {t("skip")}
            </Button>
            <form.SubscribeButton
              className="flex-1"
              disabled={!channel || isPending}
              isPending={isPending && !isSkipping}
            >
              {t("finish")}
            </form.SubscribeButton>
          </div>
        </form.Form>
      </form.AppForm>
    </>
  );
}
