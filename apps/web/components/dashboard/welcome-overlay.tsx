"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { motion, useReducedMotion } from "framer-motion";
import { MousePointerClick } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { Kbd } from "@louez/ui/components/kbd";

import { Ciel } from "@/components/shared/ciel";
import { INK_SKY_VEIL } from "@/components/shared/sky-veil";
import { cn } from "@louez/utils";

const STORAGE_KEY = "louez-show-welcome";

export const WELCOME_OVERLAY_COMPLETED_EVENT = "louez:welcome-overlay-completed";

const EASE = [0.19, 1, 0.22, 1] as const;
/** When each part of the message lands, in seconds. */
const HELLO_AT = 0.5;
const WORDS_AT = 0.65;
const WORD_STAGGER = 0.11;
/**
 * How long the finished message holds before the space opens by itself, in seconds: about
 * ten seconds in all, with the hint that a click (or Enter) opens it sooner.
 */
const HOLD_S = 7;
/** The way out, in seconds: the words lift away, then the sky opens onto the space. */
const EXIT_S = 1.1;
const SKIP_EXIT_S = 0.7;
/** How far the sky grows as it opens, as if the screen moved through it. */
const OPEN_SCALE = 1.15;

/** Asks for the welcome on the next mount: the onboarding's last step, and the dev bench. */
export function requestWelcome() {
  try {
    sessionStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // Storage blocked: the welcome is skipped, the space opens directly.
  }
}

/**
 * Whether the onboarding just ended: the last step sets a sessionStorage flag;
 * `?welcome=1` replays it for direct access. Read, never consumed here: a
 * dashboard mounted and dropped while the route settles would otherwise use it
 * up, and the one that stays would show nothing (`clearWelcome` runs on the
 * way out instead).
 */
export function isWelcomeDue(): boolean {
  try {
    return (
      sessionStorage.getItem(STORAGE_KEY) === "1" ||
      new URLSearchParams(window.location.search).get("welcome") === "1"
    );
  } catch {
    return false;
  }
}

/** The welcome was seen: its request goes, the flag and the `?welcome=1` alike. */
function clearWelcome() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: nothing was stored.
  }
  const url = new URL(window.location.href);
  if (url.searchParams.has("welcome")) {
    url.searchParams.delete("welcome");
    window.history.replaceState(null, "", url.pathname + url.search);
  }
}

const subscribeNever = () => () => {};

/** White words on the sky, a soft shadow under them (the login panel's look). */
const ON_SKY_TEXT = "text-white [text-shadow:0_1px_2px_rgb(16_14_11/0.35)]";

interface WelcomeOverlayProps {
  storeName: string;
  firstName: string;
}

type Phase = "hidden" | "playing" | "exiting" | "complete";

/**
 * The moment that closes the onboarding: the store's name is the subject
 * ("Maison Pointure est en ligne."), the person is greeted above it, and a thin
 * bar shows the space is opening. Words land one by one over the Aube, drifting
 * under a pale veil so every line stays readable on it (measured at its worst
 * pixel); a click, Enter, Space or Escape shortens it, and the foot says so. With
 * reduced motion the message shows still, then fades.
 */
export const WelcomeOverlay = ({ storeName, firstName }: WelcomeOverlayProps) => {
  const t = useTranslations("welcome");
  const reducedMotion = useReducedMotion() ?? false;
  const [phase, setPhase] = useState<Phase>("hidden");
  // Read on the very first render: the onboarding hands over to the dashboard
  // in the browser, so the sky covers it from its first frame instead of
  // letting it show until the effect below runs. (The server never knows.)
  const due = useSyncExternalStore(subscribeNever, isWelcomeDue, () => false);
  const [exitDuration, setExitDuration] = useState(EXIT_S);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hasCheckedTriggerRef = useRef(false);

  const storeWords = storeName.trim().split(/\s+/).filter(Boolean);
  const onlineWords = t("isOnline").split(" ");
  const wordCount = storeWords.length + onlineWords.length;
  const subAt = WORDS_AT + wordCount * WORD_STAGGER + 0.35;
  const footAt = subAt + 0.7;

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);

  const exit = useCallback(
    (duration: number) => {
      clearTimers();
      clearWelcome();
      setExitDuration(duration);
      setPhase((current) => (current === "playing" ? "exiting" : current));
      timersRef.current.push(setTimeout(() => setPhase("complete"), duration * 1000 + 150));
    },
    [clearTimers],
  );

  useEffect(() => {
    const audio = new Audio("/sounds/welcome.mp3");
    audio.volume = 0.5;
    audio.preload = "auto";
    audioRef.current = audio;
    return () => {
      audio.pause();
      audio.src = "";
    };
  }, []);

  useEffect(() => {
    if (hasCheckedTriggerRef.current) return;
    hasCheckedTriggerRef.current = true;
    if (!isWelcomeDue()) return;

    setPhase("playing");
    audioRef.current?.play().catch(() => {
      // Autoplay may be blocked by the browser.
    });
  }, []);

  // Scheduled from the phase, not from the trigger: the trigger runs once, and a
  // development remount (Strict Mode) clears the timers it would have set, which
  // left the overlay up for good.
  useEffect(() => {
    if (phase !== "playing") return;
    const holdUntil = reducedMotion ? 3 : footAt + HOLD_S;
    const timer = setTimeout(() => exit(reducedMotion ? 0.3 : EXIT_S), holdUntil * 1000);
    return () => clearTimeout(timer);
  }, [exit, footAt, phase, reducedMotion]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    if (phase === "complete") window.dispatchEvent(new Event(WELCOME_OVERLAY_COMPLETED_EVENT));
  }, [phase]);

  useEffect(() => {
    if (phase !== "playing") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        exit(SKIP_EXIT_S);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [exit, phase]);

  if (phase === "complete" || (phase === "hidden" && !due)) return null;

  const isExiting = phase === "exiting";
  const enter = (delay: number, y = 10) =>
    reducedMotion
      ? { initial: false as const }
      : {
          initial: { opacity: 0, y, filter: "blur(10px)" },
          animate: { opacity: 1, y: 0, filter: "blur(0px)" },
          transition: { duration: 0.8, delay, ease: EASE },
        };

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={firstName ? t("hello", { name: firstName }) : t("helloAnonymous")}
      onClick={() => exit(SKIP_EXIT_S)}
      // Opaque from its first frame: fading in would let the dashboard show through.
      initial={false}
      // The sky opens: it grows and fades at once, the space appearing through it.
      // The words leave first (below), so the scale reads as a way through, not a zoom.
      animate={
        isExiting ? { opacity: 0, scale: reducedMotion ? 1 : OPEN_SCALE } : { opacity: 1, scale: 1 }
      }
      transition={{
        // Eased in: the sky holds while it grows, then gives way at the end.
        opacity: { duration: exitDuration * 0.75, delay: exitDuration * 0.25, ease: "easeIn" },
        // Steady to the end, so the sky keeps opening while it fades.
        scale: { duration: exitDuration, ease: [0.4, 0, 0.2, 1] },
      }}
      className="theme-lagon bg-background fixed inset-0 z-100 flex cursor-pointer items-center justify-center overflow-hidden"
    >
      {/* The screen's one sky, the Lagon Ciel, live and full bleed, breathing
          slowly (a long loop), under the login panel's ink veil: deepest under
          the white words, gone by the edges, so the sky keeps its colour. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <Ciel animated loop={60} className="absolute inset-0" name="lagon" />
        <div className={INK_SKY_VEIL} />
      </div>

      <motion.div
        animate={
          isExiting
            ? { opacity: 0, scale: 0.97, y: -10, filter: "blur(8px)" }
            : { opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }
        }
        // The words go in the first half of the way out, before the sky opens.
        transition={{ duration: isExiting ? exitDuration * 0.5 : 0, ease: EASE }}
        className="relative flex w-full max-w-2xl flex-col items-center gap-xxl px-xxl text-center"
      >
        <motion.p {...enter(HELLO_AT, 8)} className={cn(ON_SKY_TEXT, "text-body-l font-heavy")}>
          {firstName ? t("hello", { name: firstName }) : t("helloAnonymous")}
        </motion.p>

        <h1
          className={cn(
            ON_SKY_TEXT,
            "text-display-s font-heavy tracking-[-0.04em] text-balance sm:text-display-xl",
          )}
        >
          <span className="block">
            {storeWords.map((word, index) => (
              <motion.span
                key={`store-${index}-${word}`}
                {...enter(WORDS_AT + index * WORD_STAGGER, 18)}
                className="inline-block pb-[0.08em]"
              >
                {word}&nbsp;
              </motion.span>
            ))}
          </span>
          <span className="block">
            {onlineWords.map((word, index) => (
              <motion.span
                key={`online-${index}-${word}`}
                {...enter(WORDS_AT + (storeWords.length + index) * WORD_STAGGER, 18)}
                className="inline-block"
              >
                {word}&nbsp;
              </motion.span>
            ))}
          </span>
        </h1>

        <motion.p
          {...enter(subAt)}
          className={cn(
            ON_SKY_TEXT,
            "flex flex-wrap items-center justify-center gap-l text-body-l",
          )}
        >
          <Badge variant="success">{t("online")}</Badge>
          {t("nextStep")}
        </motion.p>
      </motion.div>

      <motion.div
        {...(reducedMotion
          ? { initial: false as const }
          : {
              initial: { opacity: 0 },
              animate: { opacity: isExiting ? 0 : 1 },
              transition: { duration: 0.5, delay: isExiting ? 0 : footAt },
            })}
        className="text-foreground absolute inset-x-0 bottom-8 flex flex-col items-center gap-l text-body-m"
      >
        {/* The way out, said: a click anywhere, or Enter, opens the space sooner. */}
        <span className="bg-card/80 shadow-hairline flex items-center gap-m corner-full py-s ps-l pe-s backdrop-blur-sm">
          <MousePointerClick className="size-4 shrink-0 motion-safe:animate-[welcome-press_1.6s_ease-in-out_infinite]" />
          {t("clickToOpen")}
          <Kbd>↵</Kbd>
        </span>
        <span className="h-[3px] w-36 overflow-hidden corner-full bg-white/30">
          <motion.span
            initial={reducedMotion ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: HOLD_S, delay: footAt, ease: "linear" }}
            className="block h-full origin-left bg-white"
          />
        </span>
      </motion.div>
    </motion.div>
  );
};
