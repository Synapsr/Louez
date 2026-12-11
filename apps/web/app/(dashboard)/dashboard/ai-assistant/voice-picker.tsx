"use client";

import { useState } from "react";
import { LIVE_VOICES, liveVoicesForLanguage, resolveLiveVoice } from "@louez/voice/catalog";
import { useVoicePreview } from "@/hooks/use-voice-preview";
import { VoicePreviewButton } from "@/components/dashboard/voice/voice-preview-button";
import { useTranslations } from "next-intl";
import {
  AudioLinesIcon,
  CheckCircleIcon,
  CircleIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
} from "@louez/ui/icons";

import {
  Badge,
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import {
  RadioCard,
  RadioCardAside,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";
import { cn } from "@louez/utils";

import { isLocale, localeNames } from "@/i18n/config";

/** Above this many voices, a gender filter helps; below, the list reads at a glance. */
const GENDER_FILTER_MIN_VOICES = 4;

/** Voices listed in the page itself; the dialog holds the rest. */
const INLINE_VOICES = 4;

interface VoicePickerProps {
  value: string;
  onChange: (voiceId: string) => void;
  /** App locale — drives the preview language AND the recommended default. */
  language: string;
  defaultVoice?: string;
  previewEnabled: boolean;
  /** The id of the setting's label, naming the list of voices. */
  labelledBy?: string;
}

/**
 * The voices of the selected language, listed in the settings row: each one
 * selectable, with "Écouter" beside it and the recommended one marked, so
 * choosing a voice is listening, not opening a dialog. The full catalogue
 * (every voice, a gender filter on long lists) stays in a dedicated dialog.
 */
export const VoicePicker = ({
  value,
  onChange,
  language,
  defaultVoice,
  previewEnabled,
  labelledBy,
}: VoicePickerProps) => {
  const t = useTranslations("dashboard.settings.aiVoiceAgent");

  const [modalOpen, setModalOpen] = useState(false);
  const [showAllVoices, setShowAllVoices] = useState(false);
  const [gender, setGender] = useState<"female" | "male" | null>(null);
  const preview = useVoicePreview(language);
  const effectiveId = resolveLiveVoice(language, value, defaultVoice);
  const recommendedId = resolveLiveVoice(language, "", defaultVoice);
  const availableVoices = showAllVoices ? LIVE_VOICES : liveVoicesForLanguage(language);
  const voices = availableVoices
    .map((voice) => ({
      ...voice,
      recommended: voice.id === recommendedId,
    }))
    .sort((a, b) => Number(b.recommended) - Number(a.recommended));
  const isUsingDefault = !value;
  const activeGender = voices.some((voice) => voice.gender === gender) ? gender : null;
  const filtered = activeGender ? voices.filter((voice) => voice.gender === activeGender) : voices;

  // In the page: the language's first voices, recommended first, plus the
  // voice in use when it was picked further down (or in another language) in
  // the dialog — the selection is always visible.
  const languageVoices = liveVoicesForLanguage(language)
    .map((voice) => ({ ...voice, recommended: voice.id === recommendedId }))
    .sort((a, b) => Number(b.recommended) - Number(a.recommended));
  const inlineVoices = languageVoices.slice(0, INLINE_VOICES);
  const selectedVoice = LIVE_VOICES.find((voice) => voice.id === effectiveId);
  if (selectedVoice && !inlineVoices.some((voice) => voice.id === effectiveId)) {
    inlineVoices.push({ ...selectedVoice, recommended: selectedVoice.id === recommendedId });
  }

  const closeModal = (open: boolean) => {
    if (!open) preview.stop();
    setModalOpen(open);
  };

  const languageName = isLocale(language) ? localeNames[language] : language;
  const languageScope = `${t("voiceModal.languageVoices")} · ${languageName}`;

  return (
    <div className="space-y-m">
      <RadioCardGroup
        aria-labelledby={labelledBy}
        value={effectiveId}
        onValueChange={(next) => {
          preview.stop();
          onChange(String(next));
        }}
        density="row"
      >
        {inlineVoices.map((voice) => {
          const playing = preview.playingId === voice.id;
          return (
            <RadioCard
              key={voice.id}
              value={voice.id}
              className="min-w-0 gap-l py-s pe-s"
            >
              {/* The old label's height (44px on a phone, 36px above), inside
                  the card's padding as before. */}
              <RadioCardContent className="min-h-11 justify-center gap-zero sm:min-h-9">
                <RadioCardTitle className="flex min-w-0 flex-wrap items-center gap-x-m gap-y-xxs">
                  <span className="truncate">{voice.label}</span>
                  {voice.recommended && (
                    <Badge variant="info" className="shrink-0">
                      {t("voiceRecommended")}
                    </Badge>
                  )}
                </RadioCardTitle>
                {voice.gender && (
                  <RadioCardDescription className="text-body-s">
                    {t(`voiceGender.${voice.gender}`)}
                  </RadioCardDescription>
                )}
              </RadioCardContent>
              {/* A button inside the card's label: clicking it plays the voice
                  without choosing it (a label ignores clicks on its buttons). */}
              <RadioCardAside>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  touch
                  aria-label={`${t("voicePreview")} ${voice.label}`}
                  aria-pressed={playing}
                  disabled={!previewEnabled}
                  title={!previewEnabled ? t("voicePreviewUnavailable") : undefined}
                  isPending={preview.loadingId === voice.id}
                  onClick={() => preview.toggle(voice.id)}
                >
                  {playing ? <PauseIcon data-slot="icon" /> : <PlayIcon data-slot="icon" />}
                  {t("voicePreview")}
                </Button>
              </RadioCardAside>
            </RadioCard>
          );
        })}
      </RadioCardGroup>

      {/* The link says "every voice": the dialog opens on the whole catalogue. */}
      <Button
        type="button"
        variant="link"
        size="sm"
        touch
        className="px-zero in-[.theme-lagon]:px-zero"
        onClick={() => {
          preview.stop();
          setShowAllVoices(true);
          setGender(null);
          setModalOpen(true);
        }}
      >
        {t("voiceModal.allVoices")}
      </Button>

      {!previewEnabled && (
        <p className="text-muted-foreground text-body-m">{t("voicePreviewUnavailable")}</p>
      )}
      {preview.failed && <FieldError role="alert">{t("voicePreviewError")}</FieldError>}

      {/* Full picker in a dedicated dialog */}
      <Dialog open={modalOpen} onOpenChange={closeModal}>
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader sky="prune" layout="hero" heroKey={<AudioLinesIcon />}>
            <DialogTitle>{t("voiceModal.title")}</DialogTitle>
            <DialogDescription>{t("voiceModal.description")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            {preview.failed && <FieldError role="alert">{t("voicePreviewError")}</FieldError>}
            {!previewEnabled && (
              <p className="text-muted-foreground text-body-m">{t("voicePreviewUnavailable")}</p>
            )}
            <div className="space-y-l pt-xs">
              <p className="text-muted-foreground text-body-m">
                {showAllVoices ? t("voiceModal.allVoices") : languageScope}
              </p>

              {/* Choosing between a handful of voices is listening, not
                  filtering: the gender filter only helps on a long list. */}
              {voices.length > GENDER_FILTER_MIN_VOICES && (
                <div className="flex flex-wrap gap-xs">
                  {([null, "female", "male"] as const).map((option) => {
                    if (option !== null && !voices.some((voice) => voice.gender === option))
                      return null;
                    return (
                      <Button
                        key={option ?? "all"}
                        type="button"
                        size="sm"
                        variant="outline"
                        // Chosen is Outremer, ink being kept for actions.
                        className={cn(
                          activeGender === option &&
                            "text-primary-ink bg-muted inset-ring-2 inset-ring-primary dark:bg-primary/15",
                        )}
                        aria-pressed={activeGender === option}
                        onClick={() => {
                          preview.stop();
                          setGender(option);
                        }}
                      >
                        {option === null ? t("voiceGender.all") : t(`voiceGender.${option}`)}
                      </Button>
                    );
                  })}
                </div>
              )}

              <div className="bg-muted max-h-80 divide-y overflow-y-auto corner-l">
                {filtered.map((voice) => {
                  const isSelected = effectiveId === voice.id;
                  return (
                    <div
                      key={voice.id}
                      className={cn(
                        "flex min-h-12 items-center justify-between gap-m px-l py-xs",
                        isSelected && "bg-primary/5",
                      )}
                    >
                      <Button
                        variant="ghost"
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          preview.stop();
                          onChange(voice.id);
                        }}
                        className={cn(
                          "h-auto min-h-10 min-w-0 flex-1 justify-start gap-m",
                          "px-zero py-xs",
                          "text-left",
                          "hover:bg-transparent [&>span]:min-w-0",
                        )}
                      >
                        {isSelected ? (
                          <CheckCircleIcon className="text-primary h-4 w-4 shrink-0" />
                        ) : (
                          <CircleIcon className="text-muted-foreground h-4 w-4 shrink-0" />
                        )}
                        <span className="truncate text-body-m font-medium">{voice.label}</span>
                        {voice.gender && (
                          <span className="text-muted-foreground shrink-0 text-body-s">
                            {t(`voiceGender.${voice.gender}`)}
                          </span>
                        )}
                        {voice.recommended && (
                          <Badge variant="info" className="shrink-0">
                            {t("voiceRecommended")}
                          </Badge>
                        )}
                      </Button>
                      <VoicePreviewButton
                        voiceId={voice.id}
                        label={voice.label}
                        disabled={!previewEnabled}
                        playing={preview.playingId === voice.id}
                        loading={preview.loadingId === voice.id}
                        onToggle={preview.toggle}
                        className="size-10 corner-full"
                      />
                    </div>
                  );
                })}
              </div>

              <Button
                type="button"
                variant="link"
                size="sm"
                className="px-zero in-[.theme-lagon]:px-zero"
                onClick={() => {
                  preview.stop();
                  setShowAllVoices((value) => !value);
                  setGender(null);
                }}
              >
                {showAllVoices ? languageScope : t("voiceModal.allVoices")}
              </Button>
            </div>
          </DialogPanel>

          <DialogFooter variant="stacked">
            {!isUsingDefault && (
              <Button
                type="button"
                variant="ghost"
                size="lg"
                className="gap-s"
                onClick={() => {
                  preview.stop();
                  onChange("");
                }}
              >
                <RotateCcwIcon className="h-3.5 w-3.5" />
                {t("voiceModal.resetToRecommended")}
              </Button>
            )}
            <Button type="button" size="xl" onClick={() => closeModal(false)}>
              {t("voiceModal.done")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
};
