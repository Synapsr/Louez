"use client";

import { useFormatter } from "next-intl";

import { cn } from "@louez/utils";

interface AdvisorCharCountProps {
  count: number;
  max: number;
  className?: string;
}

/** "233 / 4 000" under a long field: the limit is visible before it is hit. */
export const AdvisorCharCount = ({ count, max, className }: AdvisorCharCountProps) => {
  const format = useFormatter();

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
