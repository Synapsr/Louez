"use client";

import type { ReactNode } from "react";

import { LayoutGroup, motion, useReducedMotion } from "framer-motion";

import { cn } from "@louez/utils";

/** The Lagon ease, the one every arrival in the back-office uses. */
const EASE_LAGON = [0.2, 0.8, 0.2, 1] as const;

/**
 * The chat's single orb, wherever the AI is working: centred on the empty
 * chat, then before "Réponse en cours…", then beside the answer being
 * written. Every place renders it through this wrapper with the same
 * `layoutId`, so framer-motion carries it from one to the next (and back to
 * the centre on a new conversation) instead of making it disappear. Under
 * reduced motion it does not travel: a short fade where it lands.
 */
export const ChatOrb = ({ children, className }: { children: ReactNode; className?: string }) => {
  const reduced = useReducedMotion();
  return (
    <motion.div
      layoutId="ai-orb"
      className={cn("shrink-0", className)}
      initial={reduced ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={
        reduced
          ? { duration: 0.16, layout: { duration: 0 } }
          : { layout: { duration: 0.54, ease: EASE_LAGON } }
      }
    >
      {children}
    </motion.div>
  );
};

/** One group per surface (side panel, full page), so the orb never jumps between them. */
export const ChatOrbGroup = ({ id, children }: { id: string; children: ReactNode }) => (
  <LayoutGroup id={id}>{children}</LayoutGroup>
);
