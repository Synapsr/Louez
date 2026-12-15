"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { CalendarDays } from "lucide-react";
import { useTranslations } from "next-intl";

import { VoiceFillIcon } from "@louez/ui/icons/fill";
import { cn } from "@louez/utils";

import { FeatureVisual, featureVisualClasses as v } from "./feature-visual";
import styles from "./voice-visual.module.css";

const STEPS = [300, 1300, 2600, 3900] as const;
/** The step the call is picked up at; the timer runs from there until the last one. */
const ON_LINE_STEP = 2;
/** Seconds the call lasts: the timer stops on its own even if the loop is paused off screen. */
const CALL_SECONDS = Math.ceil((STEPS[3] - STEPS[1]) / 1000);

const formatDuration = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * Voice agent: the line rings, the agent picks up (a live call timer), then
 * hangs up with a new booking to confirm and a recap SMS sent to the caller.
 * Universal: no shop, product or customer name.
 */
export const VoiceVisual = ({ className }: { className?: string }) => {
  const t = useTranslations("dashboard.featureIntro.visuals.voice");
  const [seconds, setSeconds] = useState(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTick = useCallback(() => {
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
  }, []);

  const onStep = useCallback(
    (step: number) => {
      if (step === ON_LINE_STEP) {
        stopTick();
        setSeconds(0);
        let elapsed = 0;
        tickRef.current = setInterval(() => {
          elapsed += 1;
          setSeconds(elapsed);
          if (elapsed >= CALL_SECONDS) stopTick();
        }, 1000);
        return;
      }
      if (step === 0) setSeconds(0);
      if (step === 0 || step === STEPS.length) stopTick();
    },
    [stopTick],
  );

  useEffect(() => stopTick, [stopTick]);

  return (
    <FeatureVisual
      steps={STEPS}
      artClassName={styles.art}
      onStep={onStep}
      // The phone channel's sky, as on the conversations' tiles.
      className={cn("sky sky-ciel-prune", className)}
    >
      <div className={styles.core}>
        <span className={styles.ring} />
        <span className={styles.ring} />
        <span className={styles.ring} />
        <div className={styles.tile}>
          <VoiceFillIcon className="size-7" />
        </div>
      </div>

      <div className={styles.meta}>
        <b>{t("name")}</b>
        <span className={styles.status}>
          <span className={styles.labels}>
            <span>{t("incoming")}</span>
            <span>{t("onLine", { duration: formatDuration(seconds) })}</span>
            <span>{t("ended")}</span>
          </span>
          <span className={styles.wave}>
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
        </span>
      </div>

      <div className={cn(v.paper, styles.toast)}>
        <span className={styles.toastIcon}>
          <CalendarDays size={16} strokeWidth={2.2} />
        </span>
        <div>
          <b>{t("booking")}</b>
          <span className={v.muted}>{t("sms")}</span>
        </div>
        <span className={styles.chip}>{t("toConfirm")}</span>
      </div>
    </FeatureVisual>
  );
};
