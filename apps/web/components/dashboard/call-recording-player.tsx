"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Pause, Play, TriangleAlert } from "lucide-react";

import { Spinner } from "@louez/ui";
import { cn } from "@louez/utils";

/** mm:ss for a (possibly fractional) number of seconds. */
function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

type CallRecordingPlayerProps = {
  /** Conversation whose recording is streamed from the authed proxy route. */
  conversationId: string;
  /** Known recording length (seconds), used before audio metadata loads. */
  durationSeconds: number | null;
};

/**
 * Minimal, self-contained audio player for a call recording. The audio is
 * streamed on demand from /api/voice/recording/[conversationId] (session-authed,
 * store-scoped) — nothing is fetched until the merchant presses play.
 */
export const CallRecordingPlayer = ({
  conversationId,
  durationSeconds,
}: CallRecordingPlayerProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.conversations.recording");
  const tCommon = useTranslations("common");
  const audioRef = useRef<HTMLAudioElement>(null);

  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [metaDuration, setMetaDuration] = useState(0);

  // The provider-reported recording length is authoritative. A streamed / Range
  // mp3 often reports a wrong (under-estimated) duration from its metadata, so
  // only fall back to it when the server value is missing.
  const total = durationSeconds && durationSeconds > 0 ? durationSeconds : metaDuration;

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (error) {
      setError(false);
      audio.load();
    }
    if (audio.paused) {
      // Nothing is buffered before the first press (preload="none"): say so
      // until the audio actually starts.
      if (audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) setLoading(true);
      void audio.play().catch(() => {
        setError(true);
        setLoading(false);
      });
    } else {
      audio.pause();
    }
  };

  const seek = (value: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(value)) return;
    audio.currentTime = value;
    setCurrentTime(value);
  };

  const max = total;

  const label = error ? t("error") : loading ? tCommon("loading") : t("play");

  return (
    <div className="bg-muted flex items-center gap-l corner-l px-l py-l">
      <button
        type="button"
        onClick={toggle}
        aria-label={error ? t("retry") : playing ? t("pause") : t("play")}
        className={cn(
          "flex size-11 shrink-0 items-center justify-center corner-full",
          "bg-primary text-primary-foreground hover:bg-primary-hover transition-colors",
          "focus-visible:ring-ring focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none",
        )}
      >
        {error ? (
          <TriangleAlert className="h-4 w-4" />
        ) : loading ? (
          <Spinner aria-hidden className="h-4 w-4" />
        ) : playing ? (
          <Pause className="h-4 w-4" />
        ) : (
          <Play className="h-4 w-4 translate-x-[1px]" />
        )}
      </button>

      <div className="min-w-0 flex-1 space-y-xs">
        <p
          aria-live="polite"
          className={cn("text-body-m font-medium", error && "text-destructive")}
        >
          {label}
        </p>
        <div className="flex items-center gap-m">
          <input
            type="range"
            min={0}
            max={max || 1}
            step={0.1}
            value={Math.min(currentTime, max || 1)}
            onChange={(event) => seek(Number(event.target.value))}
            aria-label={t("seek")}
            disabled={error || max === 0}
            className={cn(
              "block h-1.5 min-w-0 flex-1",
              "corner-full",
              "accent-primary bg-foreground/10 cursor-pointer appearance-none",
              "disabled:cursor-not-allowed disabled:opacity-50",
            )}
          />
          {!error && (
            <span className="text-muted-foreground shrink-0 text-body-s tabular-nums">
              {formatTime(currentTime)} / {formatTime(max)}
            </span>
          )}
        </div>
      </div>

      <audio
        ref={audioRef}
        src={`/api/voice/recording/${conversationId}`}
        preload="none"
        onLoadedMetadata={(event) => {
          const value = event.currentTarget.duration;
          if (Number.isFinite(value) && value > 0) setMetaDuration(value);
        }}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => {
          setPlaying(false);
          setLoading(false);
        }}
        onWaiting={() => setLoading(true)}
        onPlaying={() => setLoading(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onError={() => {
          setError(true);
          setPlaying(false);
          setLoading(false);
        }}
      />
    </div>
  );
};
