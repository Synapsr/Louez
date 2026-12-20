"use client";

import { useState } from "react";

import { Button } from "@louez/ui";

import { DesignSystemGroup } from "./design-system-group";
import { LiveValue } from "./live-value";

/** The app's two keyframes, replayed on demand. */
export const MotionEntrances = () => {
  const [replays, setReplays] = useState(0);

  return (
    <DesignSystemGroup
      title="Arrivées"
      note="animate-enter (montée et fondu ; le fondu seul si le système réduit les animations) et animate-draw (un trait qui se dessine, sur 24 unités de tracé)."
    >
      <div className="bg-card shadow-card space-y-xl corner-l p-xl">
        <Button variant="outline" onClick={() => setReplays((current) => current + 1)}>
          Rejouer
        </Button>
        <div className="grid gap-xl sm:grid-cols-2">
          <LiveValue
            key={`enter-${replays}`}
            measure="animation"
            className="animate-enter bg-muted corner-l p-l"
            label="animate-enter"
          >
            <p className="text-body-m font-medium">Réservation confirmée</p>
            <p className="text-muted-foreground text-body-s">R-2412 · 12 → 14 déc.</p>
          </LiveValue>
          {/* stroke-dashoffset is inherited: the path draws as its wrapper animates. */}
          <LiveValue
            key={`draw-${replays}`}
            measure="animation"
            className="animate-draw text-foreground"
            label="animate-draw"
          >
            <svg viewBox="0 0 24 24" aria-hidden className="size-12">
              <path
                d="M5 12.5l4.5 4.5L19 7.5"
                pathLength={24}
                strokeDasharray={24}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </LiveValue>
        </div>
      </div>
    </DesignSystemGroup>
  );
};
