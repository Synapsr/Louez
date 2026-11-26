"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

import type { AiMascotRole, AiMascotState } from "./ai-mascot";
import type { LiveOrb } from "./orb-renderer";
import { FREEZE_AFTER_MS, isEngaged, isLiveSize, shownState } from "./util.mascot-motion";
import { claimOrb, releaseOrb } from "./util.orb-registry";

/** What hovering means for an orb: the button or link it sits in, or itself. */
const hoverTargetOf = (host: HTMLElement) =>
  host.closest<HTMLElement>("button, a, [role='button']") ?? host;

/**
 * Hover and the live shader of one orb. The SVG renders first (and on the
 * server). Above icon size and without reduced motion, the shader module is
 * imported the first time this orb has to move; it takes the single live
 * slot from whichever orb had it, and lets go FREEZE_AFTER_MS after the last
 * event. The pointer is only followed while this orb is live.
 */
export const useLiveOrb = ({
  hostRef,
  stageRef,
  state,
  role,
  size,
}: {
  hostRef: RefObject<HTMLElement | null>;
  stageRef: RefObject<HTMLElement | null>;
  state: AiMascotState;
  role: AiMascotRole;
  size: number;
}) => {
  const [hovered, setHovered] = useState(false);
  const [wanted, setWanted] = useState(false);
  const [live, setLive] = useState(false);
  // Assume reduced motion until the browser says otherwise: no shader on the server.
  const [reduced, setReduced] = useState(true);
  const orbRef = useRef<LiveOrb | null>(null);
  const idRef = useRef<symbol>(Symbol("orb"));

  const shown = shownState(state, hovered);
  const engaged = isEngaged(state, hovered);
  const eligible = isLiveSize(size) && !reduced;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  // Hover and keyboard focus of the orb's button (or of the orb).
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

  // Wake on what engages it; freeze back FREEZE_AFTER_MS after the last event (one timer, then none).
  useEffect(() => {
    if (!eligible) {
      setWanted(false);
      return;
    }
    if (engaged) {
      setWanted(true);
      return;
    }
    // A still orb keeps no timer: only a live one counts down to its freeze.
    if (!wanted) return;
    const timer = window.setTimeout(() => setWanted(false), FREEZE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [eligible, engaged, shown, wanted]);

  // Claim the single live slot, load the shader, attach; let go when not wanted.
  useEffect(() => {
    const stage = stageRef.current;
    if (!wanted || !stage) return;
    const id = idRef.current;
    let cancelled = false;
    claimOrb(id, () => {
      cancelled = true;
      setWanted(false);
    });
    void import("./orb-renderer").then(({ attachOrb }) => {
      if (cancelled) return;
      const orb = attachOrb(stage, { state: shown, role, engaged, cssSize: size });
      if (!orb) return;
      orbRef.current = orb;
      setLive(true);
    });
    return () => {
      cancelled = true;
      orbRef.current?.destroy();
      orbRef.current = null;
      releaseOrb(id);
      setLive(false);
    };
    // One attach per wake; state changes go through `update` below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, size]);

  useEffect(() => {
    orbRef.current?.update({ state: shown, role, engaged });
  }, [shown, role, engaged, live]);

  // The light follows the pointer, only while live and hovered.
  useEffect(() => {
    const host = hostRef.current;
    if (!live || !hovered || !host) return;
    const target = hoverTargetOf(host);
    const move = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      const x = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      const y = -(event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      const damp = 1 / Math.max(1, Math.hypot(x, y) / 1.6);
      orbRef.current?.setLight(
        Math.max(-0.7, Math.min(0.7, x * 0.55 * damp)),
        Math.max(-0.7, Math.min(0.7, y * 0.55 * damp)),
      );
    };
    target.addEventListener("pointermove", move);
    return () => {
      target.removeEventListener("pointermove", move);
      orbRef.current?.setLight(-0.38, 0.42);
    };
  }, [live, hovered, hostRef]);

  return { hovered, shown, live };
};
