"use client";

import { useState } from "react";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { DesignSystemGroup } from "./design-system-group";
import { MOTION_LANES } from "./design-system.constants";
import { LiveValue } from "./live-value";

/** One bar per curve, all started together, with the duration and curve read under each. */
export const MotionLanes = () => {
  const [isAtEnd, setIsAtEnd] = useState(false);

  return (
    <DesignSystemGroup
      title="Courbes"
      note="Quatre courbes sur une même course. ease-lagon et ease-lagon-glide sont écrites dans globals.css : l'éditeur ne les change pas, à comparer aux deux courbes de Graphical."
    >
      <div className="bg-card shadow-card space-y-xl corner-l p-xl">
        <Button variant="outline" onClick={() => setIsAtEnd((current) => !current)}>
          {isAtEnd ? "Revenir" : "Lancer"}
        </Button>
        <div className="grid gap-xl md:grid-cols-2">
          {MOTION_LANES.map((lane) => (
            // The track carries the lane's classes too, so it is the one measured.
            <LiveValue
              key={lane.label}
              measure="transition"
              className={cn("bg-muted h-3 corner-full", lane.className)}
              label={lane.label}
              note={lane.note}
            >
              <div
                className={cn(
                  "bg-foreground h-full corner-full transition-[width]",
                  lane.className,
                  isAtEnd ? "w-full" : "w-3",
                )}
              />
            </LiveValue>
          ))}
        </div>
      </div>
    </DesignSystemGroup>
  );
};
