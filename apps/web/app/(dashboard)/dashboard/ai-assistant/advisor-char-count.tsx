"use client";

import { useFormatter } from "next-intl";

import { cn } from "@louez/utils";

interface AdvisorCharCountProps {
  count: number;
  max: number;
  className?: string;
}

/** "3 400 / 4 000" under a long field, once the limit comes near. */
export const AdvisorCharCount = ({ count, max, className }: AdvisorCharCountProps) => {
  const format = useFormatter();

  // Out of the way until the limit comes near.
  if (count < max * 0.8) return null;

  return (
    <p
      className={cn(
        "text-muted-foreground text-end text-body-s tabular-nums",
        count >= max && "text-warning",
        className,
      )}
    >
      {format.number(count)} / {format.number(max)}
    </p>
  );
};
