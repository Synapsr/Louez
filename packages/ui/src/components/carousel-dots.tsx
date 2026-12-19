"use client";

import { cva } from "class-variance-authority";

import { cn } from "@louez/utils";

type CarouselDotsTone = "default" | "inverse";

const carouselDotVariants = cva("h-1.5 shrink-0 corner-full transition-all duration-200", {
  defaultVariants: { active: false, tone: "default" },
  variants: {
    active: {
      true: "w-4",
      false: "w-1.5",
    },
    tone: {
      default: "",
      inverse: "",
    },
  },
  compoundVariants: [
    { tone: "default", active: false, className: "bg-foreground/25" },
    { tone: "default", active: true, className: "bg-foreground" },
    { tone: "inverse", active: false, className: "bg-inverse-foreground/50" },
    { tone: "inverse", active: true, className: "bg-inverse-foreground" },
  ],
});

/**
 * Clickable dots: each one needs its own name (« Image 2 sur 5 »), and a
 * coarse pointer gets a 44px target around the 6px dot.
 */
const CAROUSEL_DOT_BUTTON = [
  "relative cursor-pointer outline-none",
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  "pointer-coarse:after:absolute pointer-coarse:after:top-1/2 pointer-coarse:after:left-1/2 pointer-coarse:after:size-11 pointer-coarse:after:-translate-1/2",
];

interface CarouselDotsBaseProps {
  count: number;
  /** The active dot, from 0. */
  index: number;
  tone?: CarouselDotsTone;
  className?: string;
}

type CarouselDotsProps = CarouselDotsBaseProps &
  (
    | {
        /** Makes the dots buttons that jump to their slide. */
        onSelect: (index: number) => void;
        /** The accessible name of each dot button. */
        getLabel: (index: number) => string;
      }
    | { onSelect?: undefined; getLabel?: (index: number) => string }
  );

/**
 * Where a carousel stands: one dot per slide, the active one stretched.
 * Without `onSelect` the dots are decoration (the carousel says where it is
 * by other means) and stay hidden from screen readers.
 */
function CarouselDots({
  count,
  index,
  onSelect,
  getLabel,
  tone = "default",
  className,
}: CarouselDotsProps) {
  const interactive = onSelect !== undefined;

  return (
    <div
      aria-hidden={interactive ? undefined : true}
      className={cn("flex items-center justify-center gap-s", className)}
      data-slot="carousel-dots"
      data-tone={tone}
    >
      {Array.from({ length: Math.max(0, count) }, (_, i) => {
        const active = i === index;
        const dotClassName = carouselDotVariants({ active, tone });

        return interactive ? (
          <button
            key={i}
            type="button"
            aria-current={active ? "true" : undefined}
            aria-label={getLabel?.(i)}
            className={cn(dotClassName, CAROUSEL_DOT_BUTTON)}
            data-slot="carousel-dot"
            data-active={active ? "" : undefined}
            onClick={() => onSelect(i)}
          />
        ) : (
          <span
            key={i}
            aria-hidden
            className={dotClassName}
            data-slot="carousel-dot"
            data-active={active ? "" : undefined}
          />
        );
      })}
    </div>
  );
}

export { CarouselDots, carouselDotVariants, type CarouselDotsProps };
