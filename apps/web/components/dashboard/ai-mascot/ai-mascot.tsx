"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

import { MessagesSquare, PhoneCall } from "lucide-react";

import { cn } from "@louez/utils";

import styles from "./ai-mascot.module.css";
import { shownState } from "./util.mascot-motion";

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

/** Who speaks: the dashboard assistant (the orb), the web advisor or the voice agent (their tiles). */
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

/** What hovering means for an orb: the button or link it sits in, or itself. */
const hoverTargetOf = (host: HTMLElement) =>
  host.closest<HTMLElement>("button, a, [role='button']") ?? host;

/** Whether the orb's button or link is hovered or focused from the keyboard. */
const useHovered = (hostRef: RefObject<HTMLElement | null>) => {
  const [hovered, setHovered] = useState(false);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const target = hoverTargetOf(host);
    const enter = () => setHovered(true);
    const leave = () => setHovered(false);
    const focusIn = () => {
      if (target.matches(":focus-visible") || target.querySelector(":focus-visible")) setHovered(true);
    };
    target.addEventListener("pointerenter", enter);
    target.addEventListener("pointerleave", leave);
    target.addEventListener("focusin", focusIn);
    target.addEventListener("focusout", leave);
    return () => {
      target.removeEventListener("pointerenter", enter);
      target.removeEventListener("pointerleave", leave);
      target.removeEventListener("focusin", focusIn);
      target.removeEventListener("focusout", leave);
    };
  }, [hostRef]);
  return hovered;
};

/**
 * The AI's orb, « Minuit »: an ink disc — the ink of the back office's
 * actions — with a light of the brand glowing inside (the night horizon:
 * indigo, violet, rose, apricot), under the Lumières' grain. No gloss, no
 * 3D: it reads as one of the brand's lights held in a drop of ink. Its life
 * is the light's: it orbits while the assistant thinks, swells while it
 * speaks, dims when it tires or sleeps. Pure CSS (transform and opacity),
 * rendered on the server, no WebGL.
 */
const AiOrb = ({ state = "idle", size = 32, className, label }: AiMascotProps) => {
  const hostRef = useRef<HTMLSpanElement>(null);
  const hovered = useHovered(hostRef);
  const shown = shownState(state, hovered);

  return (
    <span
      ref={hostRef}
      className={cn(styles.root, className)}
      style={{ width: size, height: size }}
      data-state={shown}
      data-small={size < 28 ? "" : undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <span className={styles.glow} />
      <span className={styles.flash} />
    </span>
  );
};

/**
 * The still mark an earlier answer keeps once the orb has moved on: a small
 * drop of the same ink and light in the orb's 28 px slot. No motion.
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
 * The assistant's entry in the nav: the orb at icon size (20 px), at rest
 * (no grain below 28 px, where it would only muddy the light).
 */
export const AiAssistantNavIcon = ({ className }: { className?: string }) => (
  <AiOrb state="idle" role="assistant" size={20} className={cn("shrink-0", className)} />
);
