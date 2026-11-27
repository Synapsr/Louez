"use client";

import { Check, Clock } from "lucide-react";

import { cn } from "@louez/utils";

import { ReeentMark } from "@/components/shared/reeent-mark";

/**
 * reeent's logo, on its white plate in the tile's window, lifted by a white edge;
 * a dot says where the store stands: listed (green check) or waiting on
 * Stripe (amber clock).
 */
export const ReeentTileMark = ({ badge }: { badge?: "published" | "waiting" }) => (
  <span className="relative">
    <ReeentMark className="size-10 rounded-[0.7rem] shadow-[0_4px_12px_-4px_oklch(0_0_0/35%)] ring-2 ring-white/75" />
    {badge && (
      <span
        aria-hidden
        className={cn(
          "absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full text-white shadow-sm ring-2 ring-white",
          badge === "waiting" ? "bg-badge-warning-foreground" : "bg-success",
        )}
      >
        {badge === "waiting" ? (
          <Clock className="size-2.5" strokeWidth={2.75} />
        ) : (
          <Check className="size-2.5" strokeWidth={3.25} />
        )}
      </span>
    )}
  </span>
);
