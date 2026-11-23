"use client";

import { useState } from "react";
import { isLiveVoice } from "@louez/voice/catalog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";
import { PhoneCallIcon, TriangleAlertIcon, VoicemailIcon } from "@louez/ui/icons";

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
import { compactPhoneNumber, hasChangedValues, voicePageView } from "./voice/util.voice-agent";
import { VoiceNumberDetails, VoiceNumberSection } from "./voice/voice-number-section";
import { VoiceNumberRelease } from "./voice/voice-number-release";
import { VoiceOpeningHoursReminder } from "./voice/voice-opening-hours-reminder";
import { VoiceSetupStep } from "./voice/voice-setup-step";
import { VoiceStatusCard } from "./voice/voice-status-card";
import { VoiceStopDialogNotes } from "./voice/voice-stop-dialog-notes";
import { VoiceStoreKnowledge } from "./voice/voice-store-knowledge";
import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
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
  // A number provisioned or linked on this visit keeps the setup on screen
  // (its last steps: customise, switch on, save) until the form is saved.
  const [justBound, setJustBound] = useState(false);
  // The setup's folded step 1, reopened to release or unlink the number.
  const [editingNumber, setEditingNumber] = useState(false);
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
    onSubmit: ({ value }) => submit(value),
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
    setJustBound(false);
    router.refresh();
  };

  // Saving with the agent off detaches a bound number (updateAiPhoneSettings).
  // The page only ever does that through the disable dialog, which says so:
  // the save bar leads there too rather than releasing the number silently.
  const submit = async (value: VoiceAgentValues) => {
    if (boundNumber && !value.enabled) {
      setConfirmDisableOpen(true);
      return;
    }
    await save(value);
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
  // The voice preview is generated in the currently selected language.
  const selectedLanguage = useStore(form.store, (s) => s.values.language);
  const recordCalls = useStore(form.store, (s) => s.values.recordCalls);
  const answerMode = useStore(form.store, (s) => s.values.answerMode);
  const transferNumber = useStore(form.store, (s) => s.values.transferNumber);
  const view = voicePageView({
    hasNumber: Boolean(boundNumber),
    savedEnabled: Boolean(store.aiPhoneSettings?.enabled),
    justBound,
  });
  const displayNumber = boundNumber ? (boundNumberDisplay ?? boundNumber) : null;
  // The rental only applies to a number provisioned for the agent.
  const rentalTariff =
    isProvisioned && numberRentalCredits !== null
      ? t("setup.boundRental", { credits: numberRentalCredits })
      : null;
  const perMinuteTariff =
    voiceCreditsPerMinute !== null
      ? t("setup.perMinuteChip", { credits: voiceCreditsPerMinute })
      : null;

  // A number just bound: the agent is switched on in the form (saved with the
  // save bar, as before), and the setup moves on to its step 2.
  const handleBound = () => {
    setJustBound(true);
    setEditingNumber(false);
    form.setFieldValue("enabled", true);
  };

  // The number is gone: back to step 1, without edits made for it (its
  // settings are no longer on screen, the save bar would show nothing).
  const handleReleased = () => {
    setJustBound(false);
    setEditingNumber(false);
    form.reset();
  };

  // The presentation's action leads to the step to do, below it: nothing is
  // switched on or saved from there.
  const goToSetup = () => {
    const step = document.getElementById(boundNumber ? "voice-setup-step-2" : "voice-setup-step-1");
    if (!step) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    step.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    document.getElementById(`${step.id}-title`)?.focus({ preventScroll: true });
  };

  // The agent's on/off switch. Turning off an agent that is answering
  // detaches its number: confirmed, then saved at once. Otherwise (never
  // saved on) the switch is an ordinary field of the form.
  const statusCard = (number: string, emphasis: boolean) => (
    <VoiceStatusCard
      online={current.enabled}
      displayNumber={number}
      emphasis={emphasis}
      control={
        <form.Field name="enabled">
          {(field) => (
            <Switch
              aria-label={t("enabled")}
              checked={field.state.value}
              onCheckedChange={(next) =>
                !next && form.options.defaultValues?.enabled
                  ? setConfirmDisableOpen(true)
                  : field.handleChange(next)
              }
            />
          )}
        </form.Field>
      }
    />
  );

  // The settings, in the order a merchant asks about them — how the agent
  // sounds, what it says, what it may do, and who takes over. Step 2 of the
  // setup and the body of the management page.
  const settingsSections = (
    <>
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
              labelId="voice-agent-voice-label"
              description={t("voiceDescription")}
              control={
                <VoicePicker
                  labelledBy="voice-agent-voice-label"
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
  );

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

        {view === "setup" ? (
          <>
            {/* The presentation stays on top while the agent is set up; its
                action leads to the step to do. */}
            <FeatureIntro
              tags={[{ label: tHero("eyebrow") }, { label: tIntro("tagWhere"), tone: "neutral" }]}
              title={tIntro("title")}
              description={tIntro("description")}
              benefits={[tHero("voice.b1"), tHero("voice.b2"), tIntro("b3")]}
              cta={
                <Button type="button" onClick={goToSetup}>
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

            <VoiceSetupStep
              id="voice-setup-step-1"
              index={1}
              title={t("setup.step1")}
              state={boundNumber ? "done" : "current"}
              action={
                boundNumber && (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="px-0 max-sm:h-11 in-[.theme-lagon]:px-0"
                    aria-expanded={editingNumber}
                    aria-controls="voice-setup-step-1-number"
                    onClick={() => setEditingNumber((open) => !open)}
                  >
                    {editingNumber ? tCommon("cancel") : tCommon("edit")}
                  </Button>
                )
              }
            >
              {boundNumber && displayNumber ? (
                <div id="voice-setup-step-1-number">
                  {editingNumber ? (
                    <div className="flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-base font-bold tracking-tight tabular-nums">
                          {displayNumber}
                        </p>
                        <p className="text-muted-foreground text-sm">
                          {isProvisioned
                            ? [t("number.provisioned"), rentalTariff].filter(Boolean).join(" · ")
                            : t("number.linked")}
                        </p>
                      </div>
                      <VoiceNumberRelease
                        displayNumber={displayNumber}
                        isProvisioned={isProvisioned}
                        disabled={!phoneConfigured}
                        onReleased={handleReleased}
                        className="items-start sm:items-end"
                      />
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      <span className="text-foreground font-semibold tabular-nums">
                        {displayNumber}
                      </span>
                      {" · "}
                      {isProvisioned ? t("number.provisioned") : t("number.linked")}
                    </p>
                  )}
                </div>
              ) : (
                <VoiceNumberProvisioning
                  webhookUrl={webhookUrl}
                  defaultCountry={defaultCountry}
                  disabled={!phoneConfigured}
                  numberRentalCredits={numberRentalCredits}
                  voiceCreditsPerMinute={voiceCreditsPerMinute}
                  hasRentalFunds={hasRentalFunds}
                  onBound={handleBound}
                />
              )}
            </VoiceSetupStep>

            <VoiceSetupStep
              id="voice-setup-step-2"
              index={2}
              title={t("setup.step2")}
              state={boundNumber ? "current" : "upcoming"}
            >
              {boundNumber && displayNumber ? (
                <div className="space-y-4">
                  <VoiceNumberDetails
                    number={boundNumber}
                    displayNumber={displayNumber}
                    rentalTariff={rentalTariff}
                    perMinuteTariff={perMinuteTariff}
                  />
                  {settingsSections}
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">{t("setup.step2Hint")}</p>
              )}
            </VoiceSetupStep>

            {/* Last: switching the agent on, then saving with the save bar. */}
            {boundNumber && displayNumber && statusCard(displayNumber, true)}
          </>
        ) : (
          boundNumber &&
          displayNumber && (
            <>
              {/* Managing a saved agent: "is it answering?" first, then its
                  line, its settings, and the release at the very end. */}
              {statusCard(displayNumber, false)}

              <VoiceNumberSection
                number={boundNumber}
                displayNumber={displayNumber}
                rentalTariff={rentalTariff}
                perMinuteTariff={perMinuteTariff}
              />

              {settingsSections}

              <div className="flex justify-end">
                <VoiceNumberRelease
                  displayNumber={displayNumber}
                  isProvisioned={isProvisioned}
                  disabled={!phoneConfigured}
                  onReleased={handleReleased}
                />
              </div>
            </>
          )
        )}

        {boundNumber && (
          <AlertDialog open={confirmDisableOpen} onOpenChange={setConfirmDisableOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("disableConfirm.title")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {t("disableConfirm.description", { number: displayNumber ?? boundNumber })}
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
