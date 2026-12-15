"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";
import { TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle, Button, Switch, toastManager } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";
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
import { AdvisorModePicker } from "./advisor-mode-picker";
import { AdvisorStatusCard } from "./advisor-status-card";
import { AdvisorTestSheet } from "./advisor-test-sheet";
import { FeatureLockedCard } from "./feature-locked-card";
import { hasChangedValues } from "./voice/util.voice-agent";
import { ReadingSection } from "../reservations/[id]/reservation-reading-sections";
import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { AdvisorVisual } from "@/components/dashboard/shared/feature-intro/advisor-visual";
import { FeatureIntro } from "@/components/dashboard/shared/feature-intro/feature-intro";
import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";
import { RootError } from "@/components/form/root-error";
import type { StoreThemeInput } from "@/lib/theme/util.store-theme";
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
  /** The storefront's colours, for the advisor tried in the side panel. */
  storeTheme: StoreThemeInput;
  storefrontUrl: string;
  hasFeatureAccess: boolean;
  aiConfigured: boolean;
}

export const AiAdvisorForm = ({
  store,
  storeTheme,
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
  // The real advisor, tried in a side panel with the settings on screen.
  const [testOpen, setTestOpen] = useState(false);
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

        {/* One column: the state and the way to try it, then how it works
            at checkout, what it should know, and how customers meet it. The
            real advisor answers in a side panel, with the settings on screen. */}
        {!showIntro && (
          <div className="flex flex-col gap-xxl">
            <ReadingSection>
              <AdvisorStatusCard
                status={status}
                storefrontUrl={storefrontUrl}
                onTest={() => setTestOpen(true)}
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
            </ReadingSection>

            {/* Paused: still editable, toned down until a field is being edited. */}
            <div
              className={cn(
                "flex flex-col gap-xxl edge-t-s border-border pt-xxl transition-opacity",
                status === "paused" && "opacity-40 focus-within:opacity-100",
              )}
            >
              {/* The booking mode, shown as the customer meets it. */}
              <ReadingSection>
                <h2 id="advisor-mode-label" className="mb-xs text-body-l font-medium">
                  {t("mode")}
                </h2>
                <p className="text-muted-foreground mb-l text-body-m">{t("modeDescription")}</p>
                <form.Field name="mode">
                  {(field) => (
                    <AdvisorModePicker
                      value={field.state.value}
                      onChange={(nextValue) => field.handleChange(nextValue)}
                      labelledBy="advisor-mode-label"
                    />
                  )}
                </form.Field>
                {values.mode === "required" && (
                  <Alert variant="warning" className="mt-l">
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
              </ReadingSection>

              {/* What the advisor should know: one field, one line under it. */}
              <ReadingSection>
                <h2 className="mb-xs text-body-l font-medium">
                  <label htmlFor="storeContext">{t("storeContext")}</label>
                </h2>
                <p className="text-muted-foreground mb-l text-body-m">
                  {t("storeContextDescription")}
                </p>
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
                <div className="mt-s flex items-start justify-between gap-l">
                  <p className="text-muted-foreground text-body-s">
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
                      b: (chunks) => <span className="text-foreground">{chunks}</span>,
                    })}
                  </p>
                  <AdvisorCharCount
                    count={values.storeContext.length}
                    max={AI_ADVISOR_STORE_CONTEXT_MAX_LENGTH}
                    className="shrink-0"
                  />
                </div>
              </ReadingSection>

              {/* How customers meet it: its name, its first message, its button. */}
              <ReadingSection title={t("personalizationSection")}>
                <div className="space-y-xl">
                  <form.AppField name="displayName">
                    {(field) => (
                      <field.Input
                        label={`${t("displayName")} (${tCommon("optional")})`}
                        placeholder={t("displayNamePlaceholder")}
                        maxLength={AI_ADVISOR_DISPLAY_NAME_MAX_LENGTH}
                      />
                    )}
                  </form.AppField>
                  <form.AppField name="welcomeMessage">
                    {(field) => (
                      <field.Textarea
                        label={`${t("welcomeMessage")} (${tCommon("optional")})`}
                        placeholder={t("welcomeMessagePlaceholder")}
                        rows={2}
                        maxLength={AI_ADVISOR_WELCOME_MESSAGE_MAX_LENGTH}
                      />
                    )}
                  </form.AppField>
                  <form.Field name="launcherStyle">
                    {(field) => (
                      <FormRadioCardGroup
                        label={t("launcherStyle")}
                        value={field.state.value}
                        onChange={(nextValue) => field.handleChange(nextValue)}
                        columns={2}
                        options={[
                          { value: "label", label: t("launcherStyleLabel") },
                          { value: "icon", label: t("launcherStyleIcon") },
                        ]}
                        errors={field.state.meta.errors}
                        className="gap-m"
                      />
                    )}
                  </form.Field>
                </div>
              </ReadingSection>
            </div>

            <AdvisorTestSheet
              open={testOpen}
              onOpenChange={setTestOpen}
              theme={storeTheme}
              settings={values}
            />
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
