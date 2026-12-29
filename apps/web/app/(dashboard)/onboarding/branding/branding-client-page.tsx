"use client";

import { useRouter } from "next/navigation";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Label, Radio, RadioGroup } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { cn } from "@louez/utils";

import { getFieldError } from "@/hooks/form/form-context";

import { OnboardingStepHeader } from "../_components/step-header";
import { BrandColorField } from "./brand-color-field";
import { ThemeStorefrontPreview } from "./theme-storefront-preview";
import { useBrandingStep } from "./use-branding-step";

const THEME_OPTIONS = [
  { value: "light", label: "themeLight" },
  { value: "dark", label: "themeDark" },
] as const;

interface BrandingClientPageProps {
  storeId: string;
  storeSlug: string;
  /** Where this user's unsaved choices for the store wait out a reload of the tab. */
  draftKey: string;
}

export function BrandingClientPage({ storeId, storeSlug, draftKey }: BrandingClientPageProps) {
  const router = useRouter();
  const t = useTranslations("onboarding.branding");
  const tCommon = useTranslations("common");
  const {
    form,
    logoPreviewUrl,
    handleLogoSelected,
    handleLogoRemove,
    canAddLogoLater,
    addLogoLater,
    isUploading,
    isBusy,
    isNavigating,
  } = useBrandingStep({ storeId, storeSlug, draftKey });

  return (
    <>
      {/* The sentence that used to describe the step is its clearest title. */}
      <OnboardingStepHeader title={t("description")} />
      <form.AppForm>
        <form.Form className="space-y-xxl">
          <form.AppField name="logoUrl">
            {(field) => (
              <field.ImageUpload
                variant="dropzone"
                label={t("logo")}
                labelAction={
                  canAddLogoLater && (
                    <Button
                      type="button"
                      variant="link-muted"
                      size="inline"
                      onClick={addLogoLater}
                      disabled={isBusy}
                    >
                      {t("logoLater")}
                    </Button>
                  )
                }
                // Dragging a file only makes sense with a mouse: a finger is told to choose.
                dropzoneTitle={
                  <>
                    <span className="pointer-coarse:hidden">
                      {t.rich("logoDropTitle", {
                        browse: (chunks) => (
                          <span className="text-primary-ink underline underline-offset-3">
                            {chunks}
                          </span>
                        ),
                      })}
                    </span>
                    <span className="hidden text-primary-ink underline underline-offset-3 pointer-coarse:inline">
                      {t("logoPickTitle")}
                    </span>
                  </>
                }
                description={t("logoHelp")}
                uploadLabel={tCommon("upload")}
                removeLabel={tCommon("remove")}
                kind="logo"
                shape="square"
                previewUrl={logoPreviewUrl}
                isUploading={isUploading}
                messages={{
                  invalidType: t("logoError"),
                  tooLarge: t("logoSizeError"),
                }}
                onFileSelected={handleLogoSelected}
                onRemove={handleLogoRemove}
              />
            )}
          </form.AppField>

          <form.Field name="primaryColor">
            {(field) => (
              <div className="space-y-m">
                <Label>{t("primaryColor")}</Label>
                <BrandColorField
                  value={field.state.value}
                  onChange={field.handleChange}
                  onBlur={field.handleBlur}
                />
                {field.state.meta.errors.length > 0 && (
                  <FieldError className="font-medium">
                    {getFieldError(field.state.meta.errors[0])}
                  </FieldError>
                )}
              </div>
            )}
          </form.Field>

          <form.Subscribe selector={(state) => state.values.primaryColor}>
            {(primaryColor) => (
              <form.Field name="theme">
                {(field) => (
                  <div className="space-y-m">
                    <Label id="onboarding-theme-label">{t("theme")}</Label>
                    <RadioGroup
                      aria-labelledby="onboarding-theme-label"
                      value={field.state.value}
                      onValueChange={(value) => field.handleChange(value as "light" | "dark")}
                      className="grid grid-cols-2 gap-l"
                    >
                      {THEME_OPTIONS.map((option) => (
                        <Label
                          key={option.value}
                          className={cn(
                            "flex flex-col gap-m",
                            "corner-xl p-s",
                            "bg-card cursor-pointer shadow-card transition-[background-color,box-shadow] duration-200",
                            "hover:bg-muted/60",
                            "group/theme has-data-checked:inset-ring-2 has-data-checked:inset-ring-primary has-data-checked:shadow-raised has-focus-visible:ring-2 has-focus-visible:ring-ring",
                          )}
                        >
                          <Radio
                            value={option.value}
                            className="absolute size-px opacity-0 sm:size-px"
                            aria-label={t(option.label)}
                          />
                          <ThemeStorefrontPreview
                            theme={option.value}
                            primaryColor={primaryColor}
                          />
                          <span
                            className={cn(
                              "flex items-center justify-between self-stretch",
                              "px-xs pb-xxs",
                              "text-body-m font-medium",
                            )}
                          >
                            {t(option.label)}
                            <span
                              className={cn(
                                "flex size-4.5 items-center justify-center",
                                "corner-full",
                                "bg-primary text-primary-foreground ease-lagon scale-0 transition-transform duration-200",
                                "group-has-data-checked/theme:scale-100",
                              )}
                            >
                              <Check className="size-3" strokeWidth={3} />
                            </span>
                          </span>
                        </Label>
                      ))}
                    </RadioGroup>
                    {field.state.meta.errors.length > 0 && (
                      <FieldError className="font-medium">
                        {getFieldError(field.state.meta.errors[0])}
                      </FieldError>
                    )}
                  </div>
                )}
              </form.Field>
            )}
          </form.Subscribe>

          <div className="flex items-center gap-l pt-m">
            <Button
              type="button"
              touch
              variant="ghost"
              onClick={() => router.push("/onboarding")}
              disabled={isBusy}
            >
              {tCommon("back")}
            </Button>
            <form.SubscribeButton
              touch
              className="flex-1"
              disabled={isBusy}
              isPending={isNavigating}
            >
              {tCommon("next")}
            </form.SubscribeButton>
          </div>
        </form.Form>
      </form.AppForm>
    </>
  );
}
