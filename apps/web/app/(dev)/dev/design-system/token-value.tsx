"use client";

import { useCallback } from "react";

import { useComputedStyle } from "./use-computed-style";

interface TokenValueProps {
  /** A CSS custom property, `--motion-duration`. */
  token: string;
  note?: string;
}

/** A token that is not a color (a duration, a curve, a family): its name and live declaration. */
export const TokenValue = ({ token, note }: TokenValueProps) => {
  const read = useCallback(
    (style: CSSStyleDeclaration) => style.getPropertyValue(token).trim(),
    [token],
  );
  const [ref, value] = useComputedStyle<HTMLDivElement>(read);

  return (
    <div ref={ref} className="min-w-0">
      <p className="truncate font-data text-body-s">{token}</p>
      <p className="text-muted-foreground font-data text-body-xs break-words">
        {value === null ? "…" : value || "non défini"}
        {note && ` · ${note}`}
      </p>
    </div>
  );
};
