"use client";

import { useState } from "react";
import { isLiveVoice } from "@louez/voice/catalog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";
import {
  ClockIcon,
  CreditCardIcon,
  PhoneCallIcon,
  TriangleAlertIcon,
  VoicemailIcon,
  WalletIcon,
} from "@louez/ui/icons";

import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPanel,
  AlertDialogTitle,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardPanel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  toastManager,
} from "@louez/ui";
import {
  AI_PHONE_GREETING_MAX_LENGTH,
  AI_PHONE_LANGUAGES,
  defaultAiPhoneSettings,
} from "@louez/validations";
import type { AiPhoneSettings } from "@louez/types";

import { updateAiPhoneSettings } from "./phone-actions";
import { FeatureLockedCard } from "./feature-locked-card";
import { VoiceNumberProvisioning } from "./voice-number-provisioning";
import { VoicePicker } from "./voice-picker";
import { compactPhoneNumber, hasChangedValues } from "./voice/util.voice-agent";
import { VoiceNumberSection } from "./voice/voice-number-section";
import { VoiceOpeningHoursReminder } from "./voice/voice-opening-hours-reminder";
import { VoiceStatusCard } from "./voice/voice-status-card";
import { VoiceStopDialogNotes } from "./voice/voice-stop-dialog-notes";
import { VoiceStoreKnowledge } from "./voice/voice-store-knowledge";
import { openAiCreditsTopup } from "@/components/dashboard/ai-credits-topup-host";
import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { FeatureIntro } from "@/components/dashboard/shared/feature-intro/feature-intro";
import { VoiceVisual } from "@/components/dashboard/shared/feature-intro/voice-visual";
import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";
import { RootError } from "@/components/form/root-error";
import { useAppForm } from "@/hooks/form/form";
import { localeFlags, localeNames } from "@/i18n/config";
import { phoneStrings } from "@/lib/ai/phone/messages";

// Light client-side format check; the server does the authoritative E.164
// validation (libphonenumber) so we don't ship that metadata to the browser.
const E164_RE = /^\+[1-9]\d{6,15}$/;

const createAiPhoneSettingsSchema = (
  t: (key: string, params?: Record<string, string | number | Date>) => string,
  tValidation: (key: string, params?: Record<string, string | number | Date>) => string,
) =>
  z.object({
    enabled: z.boolean(),
    language: z.enum(AI_PHONE_LANGUAGES),
    voice: z.string().refine((value) => value === "" || isLiveVoice(value)),
    canTakeReservations: z.boolean(),
    recordCalls: z.boolean(),
    answerMode: z.enum(["always", "after_hours"]),
    greeting: z
      .string()
      .max(
        AI_PHONE_GREETING_MAX_LENGTH,
        tValidation("maxLength", { max: AI_PHONE_GREETING_MAX_LENGTH }),
      ),
    transferNumber: z
      .string()
      .refine(
        (value) => value === "" || E164_RE.test(compactPhoneNumber(value)),
        t("phoneFormat"),
      ),
  });

interface VoiceAgentFormProps {
  store: { id: string; aiPhoneSettings: AiPhoneSettings | null };
  hasFeatureAccess: boolean;
  phoneConfigured: boolean;
  voicePreviewConfigured: boolean;
  boundNumber: string | null;
  /** The bound number formatted for reading (+33 2 19 12 15 71). */
  boundNumberDisplay: string | null;
  /** The store's opening hours, for the answering-service reminder. */
  openingHours: { enabled: boolean; lines: string[] };
  isProvisioned: boolean;
  webhookUrl: string;
  defaultCountry: string;
  /** Monthly number rental in credits (null = free / not configured). */
  numberRentalCredits: number | null;
  /** Flat voice tariff in credits per minute (null = not configured). */
  voiceCreditsPerMinute: number | null;
  /** Whether the balance covers one rental cycle (drives the recharge nudge). */
  hasRentalFunds: boolean;
  defaultVoice?: string;
}

export const VoiceAgentForm = ({
  store,
  hasFeatureAccess,
  phoneConfigured,
  voicePreviewConfigured,
  boundNumber,
  boundNumberDisplay,
  openingHours,
  isProvisioned,
  webhookUrl,
  defaultCountry,
  numberRentalCredits,
  voiceCreditsPerMinute,
  hasRentalFunds,
  defaultVoice,
}: VoiceAgentFormProps) => {
  const router = useRouter();
  const t = useTranslations("dashboard.settings.aiVoiceAgent");
  const tValidation = useTranslations("validation");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const tIntro = useTranslations("dashboard.aiAssistant.intro.voice");
  const tHero = useTranslations("dashboard.aiAssistant.hero");
  const tNavigation = useTranslations("dashboard.navigation");

  const schema = createAiPhoneSettingsSchema(t, tValidation);
  const current = store.aiPhoneSettings || defaultAiPhoneSettings;

  const [rootError, setRootError] = useState<string | null>(null);
  // Turning the agent off detaches the bound number — confirmed via a dialog.
  const [confirmDisableOpen, setConfirmDisableOpen] = useState(false);
  const updateMutation = useMutation({ mutationFn: updateAiPhoneSettings });

  const form = useAppForm({
    defaultValues: {
      enabled: current.enabled,
      // Persisted locale string coerced to the known set; the Zod schema below
      // and the server action re-validate it, so an unknown value can't slip in.
      language: current.language as (typeof AI_PHONE_LANGUAGES)[number],
      voice: isLiveVoice(current.voice) ? current.voice : "",
      canTakeReservations: current.canTakeReservations,
      recordCalls: current.recordCalls ?? false,
      answerMode: current.answerMode,
      greeting: current.greeting || "",
      transferNumber: current.transferNumber || "",
    },
    validators: { onSubmit: schema },
    validationLogic: revalidateLogic({
      mode: "submit",
      modeAfterSubmission: "change",
    }),
    onSubmit: ({ value }) => save(value),
  });

  type VoiceAgentValues = typeof form.state.values;

  /** The one save path: the save bar, and the disable dialog's confirm. */
  const save = async (value: VoiceAgentValues) => {
    setRootError(null);
    const result = await updateMutation.mutateAsync({
      ...value,
      transferNumber: compactPhoneNumber(value.transferNumber),
    });
    if (result.error) {
      setRootError(result.error);
      return;
    }
    if (result.warning === "numberReleaseFailed") {
      // Saved, but the number could not be handed back: tell the owner it is
      // still attached (the daily job retries the cleanup).
      toastManager.add({ title: t("numberReleaseFailed"), type: "warning" });
    }
    toastManager.add({ title: t("saved"), type: "success" });
    form.options.defaultValues = value;
    form.reset();
    router.refresh();
  };

  // Disabling takes effect at once: the saved settings with the agent off (the
  // number is detached server-side). Edits still pending are left out — the
  // dialog promises the agent stops, not that everything else is saved.
  const disableNow = async () => {
    const saved = form.options.defaultValues;
    if (!saved) return;
    try {
      await save({ ...saved, enabled: false });
    } catch {
      toastManager.add({ title: tErrors("generic"), type: "error" });
      return;
    }
    setConfirmDisableOpen(false);
  };

  // Values against the saved ones, not TanStack's sticky `isDirty`: putting a
  // switch back must hide the save bar again.
  const isDirty = useStore(form.store, (s) =>
    hasChangedValues(s.values, form.options.defaultValues),
  );
  const isEnabled = useStore(form.store, (s) => s.values.enabled);
  // The voice preview is generated in the currently selected language.
  const selectedLanguage = useStore(form.store, (s) => s.values.language);
  const recordCalls = useStore(form.store, (s) => s.values.recordCalls);
  const answerMode = useStore(form.store, (s) => s.values.answerMode);
  const transferNumber = useStore(form.store, (s) => s.values.transferNumber);
  const tariffs =
    [
      numberRentalCredits !== null ? t("setup.boundRental", { credits: numberRentalCredits }) : null,
      voiceCreditsPerMinute !== null
        ? t("setup.perMinuteChip", { credits: voiceCreditsPerMinute })
        : null,
    ]
      .filter(Boolean)
      .join(" · ") || null;

  // Locked state for plans without access — reuses the advisor upgrade copy.
  if (!hasFeatureAccess) {
    return <FeatureLockedCard variant="voice" />;
  }

  return (
    <form.AppForm>
      <form.Form className="space-y-6">
        <RootError error={rootError} />

        {!phoneConfigured && (
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertTitle>{t("notConfigured.title")}</AlertTitle>
            <AlertDescription>{t("notConfigured.description")}</AlertDescription>
          </Alert>
        )}

        {/* Disabled: what the agent does, its tariffs beside the one action that
            turns it on (in the form, saved with the save bar as before). */}
        {!isEnabled && (
          <FeatureIntro
            tags={[{ label: tHero("eyebrow") }, { label: tIntro("tagWhere"), tone: "neutral" }]}
            title={tIntro("title")}
            description={tIntro("description")}
            benefits={[tHero("voice.b1"), tHero("voice.b2"), tIntro("b3")]}
            cta={
              <Button type="button" onClick={() => form.setFieldValue("enabled", true)}>
                {tIntro("cta")}
              </Button>
            }
            ctaHint={
              (numberRentalCredits !== null || voiceCreditsPerMinute !== null) && (
                <span className="flex flex-wrap gap-1.5">
                  {numberRentalCredits !== null && (
                    <span className="bg-well text-foreground rounded-lg px-2.5 py-1 font-bold tabular-nums">
                      {t("setup.rentalChip", { credits: numberRentalCredits })}
                    </span>
                  )}
                  {voiceCreditsPerMinute !== null && (
                    <span className="bg-well text-foreground rounded-lg px-2.5 py-1 font-bold tabular-nums">
                      {t("setup.perMinuteChip", { credits: voiceCreditsPerMinute })}
                    </span>
                  )}
                </span>
              )
            }
            visual={<VoiceVisual />}
            steps={(["line", "voice", "forward"] as const).map((key) => ({
              title: tIntro(`steps.${key}.title`),
              description: tIntro(`steps.${key}.description`),
            }))}
            trust={[
              { text: tIntro("trust.validation") },
              { text: tIntro("trust.sms") },
              // Per started minute only in the flat tariff: without it, no claim.
              ...(voiceCreditsPerMinute !== null
                ? [
                    {
                      kind: "cost" as const,
                      // One grid cell: the sentence and its link.
                      text: (
                        <span>
                          {tIntro.rich("trust.cost", {
                            page: tNavigation("aiCredits"),
                            link: (chunks) => (
                              <Link
                                href="/dashboard/ai-credits"
                                className="text-primary-ink font-semibold underline-offset-2 hover:underline"
                              >
                                {chunks}
                              </Link>
                            ),
                          })}
                        </span>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        )}

        {/* Step 1 (no number yet): the card is the surface the form sits on,
            its switch puts the page back on the intro. */}
        {isEnabled && !boundNumber && (
          <Card className="flex min-w-0 flex-col">
            <CardPanel className="flex-1 space-y-6 p-4 sm:p-5">
              <form.Field name="enabled">
                {(field) => (
                  <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium">{t("enabled")}</p>
                      <p className="text-muted-foreground text-sm">{t("enabledDescription")}</p>
                    </div>
                    <Switch
                      aria-label={t("enabled")}
                      checked={field.state.value}
                      onCheckedChange={(next) => field.handleChange(next)}
                    />
                  </div>
                )}
              </form.Field>

              {/* Step 1 of 2 — the agent needs a line before anything else: pick
                (or link) the number, with the rental terms stated upfront. */}
              {isEnabled && !boundNumber && (
                <div className="space-y-4 border-t pt-6">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="bg-primary text-primary-foreground flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold">
                      1
                    </span>
                    <span className="font-medium">{t("setup.step1")}</span>
                    <span className="text-muted-foreground/60 mx-1">—</span>
                    <span className="bg-muted text-muted-foreground flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold">
                      2
                    </span>
                    <span className="text-muted-foreground">{t("setup.step2")}</span>
                  </div>

                  <div className="bg-muted/40 space-y-3 rounded-lg border p-4">
                    <div className="flex items-start gap-3">
                      <DashboardIconTile icon={PhoneCallIcon} accent="success" />
                      <div className="space-y-1">
                        <p className="text-sm font-medium">{t("setup.title")}</p>
                        <p className="text-muted-foreground text-sm">{t("setup.why")}</p>
                      </div>
                    </div>

                    {(numberRentalCredits !== null || voiceCreditsPerMinute !== null) && (
                      <div className="flex flex-wrap gap-2">
                        {numberRentalCredits !== null && (
                          <Badge variant="secondary" className="gap-1.5 tabular-nums">
                            <WalletIcon className="h-3 w-3" />
                            {t("setup.rentalChip", {
                              credits: numberRentalCredits,
                            })}
                          </Badge>
                        )}
                        {voiceCreditsPerMinute !== null && (
                          <Badge variant="secondary" className="gap-1.5 tabular-nums">
                            <ClockIcon className="h-3 w-3" />
                            {t("setup.perMinuteChip", {
                              credits: voiceCreditsPerMinute,
                            })}
                          </Badge>
                        )}
                      </div>
                    )}

                    {numberRentalCredits !== null && !hasRentalFunds && (
                      <Alert variant="warning">
                        <TriangleAlertIcon />
                        <AlertTitle>{t("setup.insufficientTitle")}</AlertTitle>
                        <AlertDescription className="space-y-2">
                          <p>
                            {t("setup.insufficientBody", {
                              credits: numberRentalCredits,
                            })}
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            className="gap-1.5 transition-transform duration-150 ease-out active:scale-[0.96]"
                            onClick={openAiCreditsTopup}
                          >
                            <CreditCardIcon className="h-3.5 w-3.5" />
                            {t("setup.insufficientCta")}
                          </Button>
                        </AlertDescription>
                      </Alert>
                    )}
                  </div>

                  <VoiceNumberProvisioning
                    webhookUrl={webhookUrl}
                    defaultCountry={defaultCountry}
                    disabled={!phoneConfigured}
                  />

                  <p className="text-muted-foreground text-sm">{t("setup.step2Hint")}</p>
                </div>
              )}
            </CardPanel>
          </Card>
        )}

        {/* In service: a status card ("is it answering?"), then the settings
            in the order a merchant asks about them — the line, how the agent
            sounds, what it says, what it may do, and who takes over. One
            column of settings sections, as in the Settings pages. */}
        {isEnabled && boundNumber && (
          <>
            <VoiceStatusCard
              online={current.enabled}
              displayNumber={boundNumberDisplay ?? boundNumber}
              control={
                // Turning the agent off detaches the number: confirmed, then
                // saved at once.
                <form.Field name="enabled">
                  {(field) => (
                    <Switch
                      aria-label={t("enabled")}
                      checked={field.state.value}
                      onCheckedChange={(next) =>
                        next ? field.handleChange(true) : setConfirmDisableOpen(true)
                      }
                    />
                  )}
                </form.Field>
              }
            />

            <AlertDialog open={confirmDisableOpen} onOpenChange={setConfirmDisableOpen}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("disableConfirm.title")}</AlertDialogTitle>
                  <AlertDialogDescription>
                    {t("disableConfirm.description", {
                      number: boundNumberDisplay ?? boundNumber,
                    })}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogPanel>
                  <VoiceStopDialogNotes isProvisioned={isProvisioned} />
                </AlertDialogPanel>
                <AlertDialogFooter>
                  <AlertDialogClose render={<Button variant="outline" />}>
                    {tCommon("cancel")}
                  </AlertDialogClose>
                  <Button
                    variant="destructive"
                    isPending={updateMutation.isPending}
                    onClick={disableNow}
                  >
                    {t("disableConfirm.confirm")}
                  </Button>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            <VoiceNumberSection
              number={boundNumber}
              displayNumber={boundNumberDisplay ?? boundNumber}
              isProvisioned={isProvisioned}
              tariffs={tariffs}
              disabled={!phoneConfigured}
            />

            <SettingsSection title={t("sections.voiceLanguage")}>
              <form.Field name="language">
                {(field) => (
                  <SettingsRow
                    label={t("language")}
                    description={t("languageDescription")}
                    htmlFor={field.name}
                    control={
                      <Select
                        items={AI_PHONE_LANGUAGES.map((code) => ({
                          value: code,
                          label: `${localeFlags[code]} ${localeNames[code]}`,
                        }))}
                        value={field.state.value}
                        onValueChange={(value) => value && field.handleChange(value)}
                      >
                        <SelectTrigger id={field.name}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {AI_PHONE_LANGUAGES.map((code) => (
                            <SelectItem key={code} value={code}>
                              {localeFlags[code]} {localeNames[code]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    }
                  />
                )}
              </form.Field>

              <form.Field name="voice">
                {(field) => (
                  <SettingsRow
                    layout="stack"
                    label={t("voice")}
                    description={t("voiceDescription")}
                    control={
                      <VoicePicker
                        defaultVoice={defaultVoice}
                        previewEnabled={voicePreviewConfigured}
                        value={field.state.value}
                        onChange={(id) => field.handleChange(id)}
                        language={selectedLanguage}
                      />
                    }
                  >
                    {current.voice && !isLiveVoice(current.voice) && (
                      <p role="status" className="text-muted-foreground text-sm">
                        {t("voiceMigrated")}
                      </p>
                    )}
                  </SettingsRow>
                )}
              </form.Field>
            </SettingsSection>

            {/* What a caller hears, in order: the recording notice (only when
                calls are recorded, in the agent's language — the exact line of
                api/voice/incoming), then the greeting. */}
            <SettingsSection title={t("sections.pickup")}>
              {recordCalls && (
                <SettingsRow
                  layout="stack"
                  label={t("pickup.notice", { setting: t("recordCalls") })}
                  control={
                    <p className="bg-well w-fit rounded-xl px-3 py-2 text-sm">
                      {phoneStrings(selectedLanguage).recordingNotice}
                    </p>
                  }
                />
              )}

              <form.AppField name="greeting">
                {(field) => (
                  <SettingsRow
                    layout="stack"
                    label={`${t("greeting")} (${tCommon("optional")})`}
                    description={t("greetingDescription")}
                    htmlFor={field.name}
                    control={
                      <field.Input
                        placeholder={t("greetingPlaceholder")}
                        maxLength={AI_PHONE_GREETING_MAX_LENGTH}
                      />
                    }
                  />
                )}
              </form.AppField>

              <div>
                <VoiceStoreKnowledge />
              </div>
            </SettingsSection>

            <SettingsSection title={t("sections.permissions")}>
              <form.AppField name="canTakeReservations">
                {(field) => (
                  <field.Switch
                    variant="row"
                    label={t("canTakeReservations")}
                    description={t("canTakeReservationsDescription")}
                  />
                )}
              </form.AppField>

              {/* Call recording (opt-in; caller is told at pickup) */}
              <form.AppField name="recordCalls">
                {(field) => (
                  <field.Switch
                    variant="row"
                    label={t("recordCalls")}
                    description={t("recordCallsDescription")}
                  />
                )}
              </form.AppField>
            </SettingsSection>

            <SettingsSection title={t("sections.role")}>
              <form.Field name="answerMode">
                {(field) => (
                  <SettingsRow
                    layout="stack"
                    label={t("answerMode")}
                    labelId="voice-answer-mode-label"
                    description={t("answerModeDescription")}
                    control={
                      <FormRadioCardGroup
                        value={field.state.value}
                        onChange={(next) => field.handleChange(next)}
                        labelledBy="voice-answer-mode-label"
                        options={[
                          {
                            value: "always",
                            label: t("answerModeAlways"),
                            description: t("answerModeAlwaysDescription"),
                            icon: <PhoneCallIcon className="h-4 w-4" />,
                          },
                          {
                            value: "after_hours",
                            label: t("answerModeAfterHours"),
                            description: t("answerModeAfterHoursDescription"),
                            icon: <VoicemailIcon className="h-4 w-4" />,
                          },
                        ]}
                        errors={field.state.meta.errors}
                      />
                    }
                  />
                )}
              </form.Field>

              <form.AppField name="transferNumber">
                {(field) => (
                  <SettingsRow
                    layout="stack"
                    label={
                      answerMode === "after_hours" ? (
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {t("transferNumber")}
                          <Badge variant={transferNumber.trim() ? "secondary" : "warning"}>
                            {t("transferRequired")}
                          </Badge>
                        </span>
                      ) : (
                        `${t("transferNumber")} (${tCommon("optional")})`
                      )
                    }
                    description={t("transferNumberDescription")}
                    htmlFor={field.name}
                    control={
                      <field.Input
                        type="tel"
                        inputMode="tel"
                        autoComplete="off"
                        placeholder="+33 1 23 45 67 89"
                      />
                    }
                  >
                    {answerMode === "after_hours" && (
                      <VoiceOpeningHoursReminder
                        hoursEnabled={openingHours.enabled}
                        lines={openingHours.lines}
                        hasTransferNumber={Boolean(transferNumber.trim())}
                      />
                    )}
                  </SettingsRow>
                )}
              </form.AppField>
            </SettingsSection>
          </>
        )}

        <FloatingSaveBar
          isDirty={isDirty}
          isLoading={updateMutation.isPending}
          onReset={() => form.reset()}
        />
      </form.Form>
    </form.AppForm>
  );
};
