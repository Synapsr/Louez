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
  DialogIcon,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Label,
  Radio,
  RadioGroup,
} from "@louez/ui";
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
    <div className="space-y-2">
      <RadioGroup
        aria-labelledby={labelledBy}
        value={effectiveId}
        onValueChange={(next) => {
          preview.stop();
          onChange(String(next));
        }}
        className="grid gap-2"
      >
        {inlineVoices.map((voice) => {
          const playing = preview.playingId === voice.id;
          return (
            <div
              key={voice.id}
              className="hover:bg-accent/50 has-data-checked:border-primary/48 has-data-checked:bg-accent/50 flex min-w-0 items-center gap-2 rounded-lg border py-1.5 ps-3 pe-1.5"
            >
              <Label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 sm:min-h-9">
                <Radio value={voice.id} />
                <span className="min-w-0">
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="truncate text-sm font-semibold">{voice.label}</span>
                    {voice.recommended && (
                      <Badge variant="info" className="shrink-0">
                        {t("voiceRecommended")}
                      </Badge>
                    )}
                  </span>
                  {voice.gender && (
                    <span className="text-muted-foreground block text-xs font-normal">
                      {t(`voiceGender.${voice.gender}`)}
                    </span>
                  )}
                </span>
              </Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 max-sm:h-11"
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
            </div>
          );
        })}
      </RadioGroup>

      {/* The link says "every voice": the dialog opens on the whole catalogue. */}
      <Button
        type="button"
        variant="link"
        size="sm"
        className="px-0 max-sm:h-11 in-[.theme-lagon]:px-0"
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
        <p className="text-muted-foreground text-sm">{t("voicePreviewUnavailable")}</p>
      )}
      {preview.failed && (
        <p role="alert" className="text-destructive text-sm">
          {t("voicePreviewError")}
        </p>
      )}

      {/* Full picker in a dedicated dialog */}
      <Dialog open={modalOpen} onOpenChange={closeModal}>
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader sky="pink">
            <DialogIcon tone="ai">
              <AudioLinesIcon />
            </DialogIcon>
            <DialogTitle>{t("voiceModal.title")}</DialogTitle>
            <DialogDescription>{t("voiceModal.description")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            {preview.failed && (
              <p role="alert" className="text-destructive text-sm">
                {t("voicePreviewError")}
              </p>
            )}
            {!previewEnabled && (
              <p className="text-muted-foreground text-sm">{t("voicePreviewUnavailable")}</p>
            )}
            <div className="space-y-3 pt-1">
              <p className="text-muted-foreground text-sm">
                {showAllVoices ? t("voiceModal.allVoices") : languageScope}
              </p>

              {/* Choosing between a handful of voices is listening, not
                  filtering: the gender filter only helps on a long list. */}
              {voices.length > GENDER_FILTER_MIN_VOICES && (
                <div className="flex flex-wrap gap-1">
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
                            "text-primary-ink bg-outremer-50 shadow-[0_0_0_1px_var(--primary)] hover:shadow-[0_0_0_1px_var(--primary)] dark:bg-primary/15",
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

              <div className="bg-well max-h-80 divide-y overflow-y-auto rounded-xl">
                {filtered.map((voice) => {
                  const isSelected = effectiveId === voice.id;
                  return (
                    <div
                      key={voice.id}
                      className={cn(
                        "flex min-h-12 items-center justify-between gap-2 px-3 py-1",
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
                        className="h-auto min-h-10 min-w-0 flex-1 justify-start gap-2 px-0 py-1 text-left hover:bg-transparent [&>span]:min-w-0"
                      >
                        {isSelected ? (
                          <CheckCircleIcon className="text-primary h-4 w-4 shrink-0" />
                        ) : (
                          <CircleIcon className="text-muted-foreground h-4 w-4 shrink-0" />
                        )}
                        <span className="truncate text-sm font-medium">{voice.label}</span>
                        {voice.gender && (
                          <span className="text-muted-foreground shrink-0 text-xs">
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
                        className="size-10 rounded-full"
                      />
                    </div>
                  );
                })}
              </div>

              <Button
                type="button"
                variant="link"
                size="sm"
                className="px-0 in-[.theme-lagon]:px-0"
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
                className="gap-1.5"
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
