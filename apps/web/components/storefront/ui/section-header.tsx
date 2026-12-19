import type { ReactNode } from "react";

import { cn } from "@louez/utils";

type SectionHeadingLevel = "h1" | "h2" | "h3";

interface SectionHeaderProps {
  title: ReactNode;
  /** One line at most; explanations belong in a tooltip, not here. */
  description?: ReactNode;
  /** Right-aligned slot: a "Voir tout" link, a count, a sort control. */
  action?: ReactNode;
  /** Heading element and its step on the type scale; `h2` for a page section. */
  level?: SectionHeadingLevel;
  /**
   * `subtitle` sets the heading at `text-body-l` whatever its level: a
   * sub-section inside a page or a card keeps its outline level without the
   * page title's size.
   */
  size?: "default" | "subtitle";
  align?: "start" | "center";
  id?: string;
  className?: string;
}

const HEADING_CLASS_NAMES: Record<SectionHeadingLevel, string> = {
  h1: "text-body-xxl font-heavy sm:text-display-xs",
  h2: "text-body-xl font-heavy sm:text-body-xxl",
  h3: "text-body-l font-heavy",
};

const SUBTITLE_CLASS_NAME = "text-body-l font-heavy";

/**
 * Title row of a section: heading on the type scale, optional one-line
 * description, optional action aligned to the end. Bottom margin included
 * so the section body starts at the same distance everywhere.
 */
export const SectionHeader = ({
  title,
  description,
  action,
  level = "h2",
  size = "default",
  align = "start",
  id,
  className,
}: SectionHeaderProps) => {
  const Heading = level;

  return (
    <div
      className={cn(
        "mb-xl flex gap-xl sm:mb-xxl",
        align === "center" ? "flex-col items-center text-center" : "items-end justify-between",
        className,
      )}
      data-slot="section-header"
      data-size={size}
    >
      <div className="min-w-0">
        <Heading
          id={id}
          className={cn(
            "text-balance",
            size === "subtitle" ? SUBTITLE_CLASS_NAME : HEADING_CLASS_NAMES[level],
          )}
        >
          {title}
        </Heading>
        {description ? (
          <p className="mt-xs text-body-m text-muted-foreground sm:text-body-l">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
};
