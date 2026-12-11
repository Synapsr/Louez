"use client";

import { useState, type FocusEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";
import { TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle, Button, Switch, toastManager } from "@louez/ui";
import { PackageIcon, WarningIcon } from "@louez/ui/icons";
import {
  AI_ADVISOR_DISPLAY_NAME_MAX_LENGTH,
  AI_ADVISOR_STORE_CONTEXT_MAX_LENGTH,
  AI_ADVISOR_WELCOME_MESSAGE_MAX_LENGTH,
  defaultAiAdvisorSettings,
} from "@louez/validations";
import type { AiAdvisorSettings } from "@louez/types";
import { cn } from "@louez/utils";

import { updateAiAdvisorSettings } from "./actions";
import { AdvisorCharCount } from "./advisor-char-count";
import { resolveAdvisorStatus, toAdvisorFormValues } from "./advisor-form-state";
import { AdvisorStatusCard } from "./advisor-status-card";
import { FeatureLockedCard } from "./feature-locked-card";
import { hasChangedValues } from "./voice/util.voice-agent";
import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { AdvisorVisual } from "@/components/dashboard/shared/feature-intro/advisor-visual";
import { FeatureIntro } from "@/components/dashboard/shared/feature-intro/feature-intro";
import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";
import { RootError } from "@/components/form/root-error";
import {
  AdvisorWidgetPreview,
  type AdvisorPreviewFollow,
  type AdvisorPreviewStore,
} from "@/components/storefront/advisor/advisor-widget-preview";
import { useAppForm } from "@/hooks/form/form";
import { useLeaveGuard } from "@/hooks/use-leave-guard";

const createAiAdvisorSettingsSchema = (
  t: (key: string, params?: Record<string, string | number | Date>) => string,
) =>
  z.object({
    enabled: z.boolean(),
    mode: z.enum(["optional", "recommended", "required"]),
    storeContext: z
      .string()
      .max(
        AI_ADVISOR_STORE_CONTEXT_MAX_LENGTH,
        t("maxLength", { max: AI_ADVISOR_STORE_CONTEXT_MAX_LENGTH }),
      ),
    welcomeMessage: z
      .string()
      .max(
        AI_ADVISOR_WELCOME_MESSAGE_MAX_LENGTH,
        t("maxLength", { max: AI_ADVISOR_WELCOME_MESSAGE_MAX_LENGTH }),
      ),
    displayName: z
      .string()
      .max(
        AI_ADVISOR_DISPLAY_NAME_MAX_LENGTH,
        t("maxLength", { max: AI_ADVISOR_DISPLAY_NAME_MAX_LENGTH }),
      ),
    launcherStyle: z.enum(["label", "icon"]),
  });

interface Store {
  id: string;
  aiAdvisorSettings: AiAdvisorSettings | null;
}

interface AiAdvisorFormProps {
  store: Store;
  /** Name, logo and theme of the storefront, for the live widget preview. */
  previewStore: AdvisorPreviewStore;
  storefrontUrl: string;
  hasFeatureAccess: boolean;
  aiConfigured: boolean;
}

export const AiAdvisorForm = ({
  store,
  previewStore,
  storefrontUrl,
  hasFeatureAccess,
  aiConfigured,
}: AiAdvisorFormProps) => {
  const router = useRouter();
  const t = useTranslations("dashboard.settings.aiAdvisor");
  const tValidation = useTranslations("validation");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const tIntro = useTranslations("dashboard.aiAssistant.intro.advisor");
  const tHero = useTranslations("dashboard.aiAssistant.hero");
  const tPages = useTranslations("dashboard.aiAssistant.pages");
  const tNav = useTranslations("dashboard.navigation");
  const tProductForm = useTranslations("dashboard.products.form");

  const aiAdvisorSchema = createAiAdvisorSettingsSchema(tValidation);

  // What the storefront runs. Held here (not read from props) so the form's
  // defaults move with each save: passing the old props back to the form
  // after a save reset it to them (the page fell back to the intro).
  // Moving into the mode or the widget's personalisation turns the preview to match.
  const [previewFollow, setPreviewFollow] = useState<AdvisorPreviewFollow>({ view: "chat", n: 0 });
  const followPreview = (view: AdvisorPreviewFollow["view"]) => (event: FocusEvent<HTMLElement>) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    setPreviewFollow((current) => ({ view, n: current.n + 1 }));
  };
  const [savedValues, setSavedValues] = useState(() =>
    toAdvisorFormValues(store.aiAdvisorSettings ?? defaultAiAdvisorSettings),
  );
  // A store that never saved the advisor gets the intro; one that paused it
  // keeps its settings on screen.
  const [hasSavedOnce, setHasSavedOnce] = useState(store.aiAdvisorSettings !== null);

  const [rootError, setRootError] = useState<string | null>(null);
  const updateSettingsMutation = useMutation({
    mutationFn: updateAiAdvisorSettings,
  });

  const form = useAppForm({
    defaultValues: savedValues,
    validators: { onSubmit: aiAdvisorSchema },
    validationLogic: revalidateLogic({
      mode: "submit",
      modeAfterSubmission: "change",
    }),
    onSubmit: async ({ value }) => {
      setRootError(null);
      let result: Awaited<ReturnType<typeof updateAiAdvisorSettings>>;
      try {
        result = await updateSettingsMutation.mutateAsync(value);
      } catch {
        // A thrown action (network, server crash) is not a returned error:
        // without this the save bar just stops spinning and nothing is said.
        toastManager.add({ title: tErrors("generic"), type: "error" });
        return;
      }
      if (result.error) {
        // The action returns an 'errors.*' key: show it in words (it used to
        // print the raw key), as the voice agent does.
        const short = result.error.replace(/^errors\./, "");
        setRootError(tErrors.has(short) ? tErrors(short) : tErrors("generic"));
        return;
      }
      toastManager.add({ title: t("saved"), type: "success" });
      setSavedValues(value);
      setHasSavedOnce(true);
      form.reset(value);
      router.refresh();
    },
  });

  // Values against the saved ones, not TanStack's sticky `isDirty`: putting
  // every value back must hide the save bar again (same as the voice agent).
  const isDirty = useStore(form.store, (s) => hasChangedValues(s.values, savedValues));
  const values = useStore(form.store, (s) => s.values);
  // Edits not saved yet: the Conversations, Products and AI-credits links
  // and closing the tab ask first.
  const leaveGuard = useLeaveGuard(isDirty);

  // Locked state for plans without AI advisor access
  if (!hasFeatureAccess) {
    return <FeatureLockedCard variant="advisor" />;
  }

  const status = resolveAdvisorStatus({
    enabled: values.enabled,
    savedEnabled: savedValues.enabled,
  });
  const showIntro = !hasSavedOnce && !values.enabled;

  return (
    <form.AppForm>
      <form.Form className="space-y-xxl">
        <RootError error={rootError} />

        {!aiConfigured && (
          <Alert variant="warning">
            <TriangleAlert />
            <AlertTitle>{t("notConfigured.title")}</AlertTitle>
            <AlertDescription>{t("notConfigured.description")}</AlertDescription>
          </Alert>
        )}

        {/* Never saved: what the advisor does, and the one action that turns
            it on (in the form, saved with the save bar as before). */}
        {showIntro && (
          <FeatureIntro
            tags={[{ label: tHero("eyebrow") }, { label: tIntro("tagWhere"), tone: "neutral" }]}
            title={tIntro("title")}
            description={tIntro("description")}
            benefits={[tIntro("b1"), tIntro("b2"), tHero("advisor.b3")]}
            cta={
              <Button type="button" onClick={() => form.setFieldValue("enabled", true)}>
                {tIntro("cta")}
              </Button>
            }
            ctaHint={tIntro("ctaHint")}
            visual={<AdvisorVisual />}
            steps={(["brief", "install", "follow"] as const).map((key) => ({
              title: tIntro(`steps.${key}.title`),
              description: tIntro(`steps.${key}.description`, {
                page: tPages("conversations.title"),
              }),
            }))}
            trust={[
              { text: tIntro("trust.nothingVisible") },
              { text: tIntro("trust.role") },
              {
                kind: "cost",
                // One grid cell: the sentence and its link.
                text: (
                  <span>
                    {tIntro.rich("trust.cost", {
                      link: (chunks) => (
                        <Link
                          href="/dashboard/ai-credits"
                          className="text-primary-ink font-heavy underline-offset-2 hover:underline"
                        >
                          {chunks}
                        </Link>
                      ),
                    })}
                  </span>
                ),
              },
            ]}
          />
        )}

        {/* On the left the state of the advisor, then its settings; the right
            column is the widget as customers see it, sticky under the header
            and scrolling on its own when taller than the screen. When the
            page is narrower than 48rem the preview follows the settings: the
            page's width, not the screen's, as the sidebar and the assistant
            panel take their share (beside them, the 24rem preview left the
            settings a 112px column). */}
        {!showIntro && (
          <div className="@container/advisor">
            <div className="flex flex-col gap-xxl @3xl/advisor:grid @3xl/advisor:grid-cols-[minmax(0,1fr)_24rem] @3xl/advisor:items-start">
              <div className="min-w-0 space-y-xxl">
                <AdvisorStatusCard
                  status={status}
                  storefrontUrl={storefrontUrl}
                  toggle={
                    <form.Field name="enabled">
                      {(field) => (
                        <Switch
                          className="shrink-0"
                          aria-label={t("enabled")}
                          checked={field.state.value}
                          onCheckedChange={(checked) => field.handleChange(checked)}
                        />
                      )}
                    </form.Field>
                  }
                />

                {/* Paused: still editable, toned down until a field is being edited. */}
                <div
                  className={cn(
                    "space-y-xxl transition-opacity",
                    status === "paused" &&
                      "opacity-40 focus-within:opacity-100",
                  )}
                >
                  <SettingsSection>
                    <SettingsRow label={t("mode")} description={t("modeDescription")} layout="stack" labelId="advisor-mode-label">
                      <div onFocus={followPreview("checkout")}>
                        <form.Field name="mode">
                          {(field) => (
                            <FormRadioCardGroup
                              value={field.state.value}
                              onChange={(nextValue) => field.handleChange(nextValue)}
                              labelledBy="advisor-mode-label"
                              columns={1}
                              options={[
                                {
                                  value: "optional",
                                  label: t("modeOptional"),
                                  description: t("modeOptionalDescription"),
                                },
                                {
                                  value: "recommended",
                                  label: t("modeRecommended"),
                                  description: t("modeRecommendedDescription"),
                                },
                                {
                                  value: "required",
                                  label: t("modeRequired"),
                                  description: t("modeRequiredDescription"),
                                },
                              ]}
                              errors={field.state.meta.errors}
                              className="gap-m @2xl/section:grid-cols-3"
                            />
                          )}
                        </form.Field>
                      </div>
                      {values.mode === "required" && (
                        <Alert variant="warning">
                          <WarningIcon aria-hidden />
                          <AlertDescription>
                            <p>
                              {t("requiredNoCredits")}{" "}
                              <Link
                                href="/dashboard/ai-credits"
                                className="text-primary-ink font-medium underline-offset-2 hover:underline"
                              >
                                {tNav("aiCredits")}
                              </Link>
                            </p>
                          </AlertDescription>
                        </Alert>
                      )}
                    </SettingsRow>

                    <SettingsRow
                      label={t("storeContext")}
                      description={t("storeContextDescription")}
                      htmlFor="storeContext"
                      layout="stack"
                    >
                      <div className="space-y-s">
                        <form.AppField name="storeContext">
                          {(field) => (
                            <field.Textarea
                              placeholder={t("storeContextPlaceholder")}
                              rows={8}
                              className="[&_textarea]:min-h-40"
                              maxLength={AI_ADVISOR_STORE_CONTEXT_MAX_LENGTH}
                            />
                          )}
                        </form.AppField>
                        <AdvisorCharCount
                          count={values.storeContext.length}
                          max={AI_ADVISOR_STORE_CONTEXT_MAX_LENGTH}
                        />
                      </div>
                      <p className={cn(
                        "flex items-start gap-m",
                        "corner-l px-xl py-l",
                        "text-body-m",
                        "bg-muted text-muted-foreground",
                      )}>
                        <PackageIcon aria-hidden className="mt-xxs size-4 shrink-0" />
                        <span>
                          {t.rich("productContextHint", {
                            field: tProductForm("aiContext"),
                            link: (chunks) => (
                              <Link
                                href="/dashboard/products"
                                className="text-primary-ink font-medium underline-offset-2 hover:underline"
                              >
                                {chunks}
                              </Link>
                            ),
                            b: (chunks) => (
                              <span className="text-foreground font-medium">{chunks}</span>
                            ),
                          })}
                        </span>
                      </p>
                    </SettingsRow>
                  </SettingsSection>

                  <div onFocus={followPreview("chat")}>
                    <SettingsSection title={t("personalizationSection")}>
                      <SettingsRow
                        label={`${t("displayName")} (${tCommon("optional")})`}
                        description={t("displayNameDescription")}
                        htmlFor="displayName"
                        layout="stack"
                        control={
                          <form.AppField name="displayName">
                            {(field) => (
                              <field.Input
                                placeholder={t("displayNamePlaceholder")}
                                maxLength={AI_ADVISOR_DISPLAY_NAME_MAX_LENGTH}
                              />
                            )}
                          </form.AppField>
                        }
                      />

                      <SettingsRow
                        label={`${t("welcomeMessage")} (${tCommon("optional")})`}
                        description={t("welcomeMessageDescription")}
                        htmlFor="welcomeMessage"
                        layout="stack"
                        control={
                          <div className="space-y-s">
                            <form.AppField name="welcomeMessage">
                              {(field) => (
                                <field.Textarea
                                  placeholder={t("welcomeMessagePlaceholder")}
                                  rows={2}
                                  maxLength={AI_ADVISOR_WELCOME_MESSAGE_MAX_LENGTH}
                                />
                              )}
                            </form.AppField>
                            <AdvisorCharCount
                              count={values.welcomeMessage.length}
                              max={AI_ADVISOR_WELCOME_MESSAGE_MAX_LENGTH}
                            />
                          </div>
                        }
                      />

                      <SettingsRow label={t("launcherStyle")} layout="stack" labelId="advisor-launcher-label">
                        <form.Field name="launcherStyle">
                          {(field) => (
                            <FormRadioCardGroup
                              value={field.state.value}
                              onChange={(nextValue) => field.handleChange(nextValue)}
                              labelledBy="advisor-launcher-label"
                              columns={2}
                              options={[
                                { value: "label", label: t("launcherStyleLabel") },
                                { value: "icon", label: t("launcherStyleIcon") },
                              ]}
                              errors={field.state.meta.errors}
                              className="grid-cols-2 gap-m"
                            />
                          )}
                        </form.Field>
                      </SettingsRow>
                    </SettingsSection>
                  </div>
                </div>
              </div>

              <aside
                className={cn(
                  "min-w-0 transition-opacity @3xl/advisor:sticky @3xl/advisor:top-4 @3xl/advisor:max-h-[calc(100svh-9rem)] @3xl/advisor:overflow-y-auto @3xl/advisor:overscroll-contain",
                  status === "paused" && "opacity-40",
                )}
              >
                <AdvisorWidgetPreview
                  store={previewStore}
                  follow={previewFollow}
                  values={{
                    enabled: values.enabled,
                    mode: values.mode,
                    displayName: values.displayName,
                    welcomeMessage: values.welcomeMessage,
                    launcherStyle: values.launcherStyle,
                  }}
                />
              </aside>
            </div>
          </div>
        )}

        <FloatingSaveBar
          isDirty={isDirty}
          isLoading={updateSettingsMutation.isPending}
          onReset={() => form.reset()}
        />
        {leaveGuard.dialog}
      </form.Form>
    </form.AppForm>
  );
};
