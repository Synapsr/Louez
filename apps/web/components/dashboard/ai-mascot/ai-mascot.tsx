"use client";

import { useId, useRef } from "react";

import { MessagesSquare, PhoneCall } from "lucide-react";

import { cn } from "@louez/utils";

import styles from "./ai-mascot.module.css";
import { useLiveOrb } from "./use-live-orb";
import { paletteOf, toSvgIdPrefix } from "./util.mascot-motion";

export type AiMascotState =
  | "idle"
  | "listen"
  | "think"
  | "speak"
  | "happy"
  | "tired"
  | "oops"
  | "sleep"
  | "empty";

/** The costume, now a sky: pink (dashboard assistant), blue (web advisor), green (voice agent). */
export type AiMascotRole = "assistant" | "advisor" | "voice" | "none";

export interface AiMascotProps {
  state?: AiMascotState;
  role?: AiMascotRole;
  /** Rendered width in px (the orb is round). */
  size?: number;
  className?: string;
  /** Accessible name. Without it the orb is decorative (aria-hidden). */
  label?: string;
}

/**
 * The AI's orb: the louez.io sky held in frosted glass. It renders as a
 * light inline SVG (on the server too) whose few moves are CSS. Above icon
 * size, while it works or is hovered, a WebGL shader loaded on demand takes
 * over for the living version, one orb at a time in the whole app, and it
 * freezes back to the SVG after a few seconds of rest.
 */
const AiOrb = ({
  state = "idle",
  role = "assistant",
  size = 32,
  className,
  label,
}: AiMascotProps) => {
  const hostRef = useRef<HTMLSpanElement>(null);
  const stageRef = useRef<HTMLSpanElement>(null);
  const id = toSvgIdPrefix(useId());
  const { shown, live } = useLiveOrb({ hostRef, stageRef, state, role, size });
  const pal = paletteOf(role);

  return (
    <span
      ref={hostRef}
      className={cn(styles.root, className)}
      style={{ width: size, height: size }}
      data-state={shown}
      data-live={live ? "" : undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg className={styles.svg} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={`${id}-b`} cx="40%" cy="36%" r="70%">
            <stop offset="0" stopColor={pal.light} />
            <stop offset=".5" stopColor={pal.sky} />
            <stop offset="1" stopColor={pal.deep} />
          </radialGradient>
          <radialGradient id={`${id}-s`}>
            <stop offset="0" stopColor="#fff" stopOpacity=".9" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <clipPath id={`${id}-c`}>
            <circle cx="24" cy="24" r="17.3" />
          </clipPath>
        </defs>
        <circle className={styles.halo} cx="24" cy="24" r="22" fill={pal.sky} />
        <g className={styles.sphere}>
          <circle cx="24" cy="24" r="17.3" fill={`url(#${id}-b)`} />
          <g clipPath={`url(#${id}-c)`}>
            <g className={styles.streaks}>
              <ellipse cx="18" cy="18.5" rx="15" ry="1.9" fill={`url(#${id}-s)`} />
              <ellipse cx="30" cy="26" rx="16" ry="1.5" fill={`url(#${id}-s)`} />
              <ellipse cx="14" cy="32" rx="11" ry="1.4" fill={`url(#${id}-s)`} />
            </g>
            <circle className={styles.flash} cx="24" cy="24" r="17.3" />
          </g>
          <circle cx="24" cy="24" r="17" fill="none" stroke={pal.rim} strokeOpacity=".55" strokeWidth=".9" />
          <ellipse cx="18" cy="16.5" rx="4.2" ry="2.6" fill="#fff" opacity=".55" />
        </g>
      </svg>
      <span ref={stageRef} className={styles.stage} />
    </span>
  );
};

/**
 * The still mark an earlier answer keeps once the orb has moved on: a small
 * dot of the same sky in the orb's 28 px slot. Pure CSS, no SVG, no motion.
 */
export const AiOrbMark = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn(styles.markSlot, className)}>
    <span className={styles.mark} />
  </span>
);

/** The tile's tint per state, from the dashboard's accent palette. */
const AGENT_TILE_TONE: Record<AiMascotState, string> = {
  idle: "bg-primary/10 text-primary-ink",
  listen: "bg-primary/10 text-primary-ink",
  think: "bg-primary/10 text-primary-ink",
  speak: "bg-primary/10 text-primary-ink",
  happy: "bg-badge-success-background text-badge-success-foreground",
  tired: "bg-badge-pending-background text-badge-pending-foreground",
  oops: "bg-badge-pending-background text-badge-pending-foreground",
  sleep: "bg-badge-expired-background text-badge-expired-foreground",
  empty: "bg-badge-expired-background text-badge-expired-foreground",
};

/**
 * The customer-facing agents (web advisor, voice agent) are products, not
 * the assistant: they keep the icon their pages already use (chat bubbles,
 * phone call) in the dashboard's icon tile, at the size asked. The orb is the
 * dashboard assistant's alone.
 */
const AgentTile = ({ state = "idle", role, size = 32, className, label }: AiMascotProps) => {
  const Icon = role === "voice" ? PhoneCall : MessagesSquare;
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        "relative isolate inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[28%]",
        AGENT_TILE_TONE[state],
        className,
      )}
      style={{ width: size, height: size }}
    >
      <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_50%,var(--card)_105%)]" />
      <Icon className="relative z-10" style={{ width: size * 0.46, height: size * 0.46 }} />
    </span>
  );
};

/**
 * The AI's face in the dashboard: the orb for the assistant (and for what
 * all agents share, like the credits), the agent's own tile for the web
 * advisor and the voice agent.
 */
export const AiMascot = (props: AiMascotProps) =>
  props.role === "advisor" || props.role === "voice" ? (
    <AgentTile {...props} />
  ) : (
    <AiOrb {...props} />
  );

/**
 * The assistant's entry in the nav: the orb at icon size (20 px), always
 * the light SVG (no WebGL below 24 px), sized by the menu's own svg rule.
 */
export const AiAssistantNavIcon = ({ className }: { className?: string }) => (
  <AiOrb state="idle" role="assistant" size={20} className={cn("shrink-0", className)} />
);
