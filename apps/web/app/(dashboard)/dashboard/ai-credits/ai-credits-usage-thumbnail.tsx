"use client";

import { useState } from "react";

import { ImagePlus } from "lucide-react";

import { cn } from "@louez/utils";

import { AI_FOCUS } from "@/components/dashboard/ai-credits/ai-tone";

interface AiCreditsUsageThumbnailProps {
  src: string;
  /** Names the link: the picture itself is decorative. */
  label: string;
}

/**
 * The enhanced picture a debit paid for, opening full size. A picture that no
 * longer loads falls back to the icon, never to its alternative text, even
 * when it failed before the page became interactive (the error event is then
 * long gone, so the loaded state is checked on mount as well).
 */
export const AiCreditsUsageThumbnail = ({ src, label }: AiCreditsUsageThumbnailProps) => {
  const [broken, setBroken] = useState(false);

  return (
    <a
      href={src}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
      className={cn(
        "relative flex size-10 shrink-0 items-center justify-center overflow-hidden",
        "corner-m",
        "bg-muted",
        "focus-visible:ring-2 focus-visible:outline-none",
        AI_FOCUS,
      )}
    >
      <ImagePlus className="text-muted-foreground size-4" aria-hidden />
      {!broken && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={(image) => {
            if (image?.complete && image.naturalWidth === 0) setBroken(true);
          }}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full object-contain"
          onError={() => setBroken(true)}
        />
      )}
    </a>
  );
};
