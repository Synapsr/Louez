import type { ReactNode } from "react";

import { cn } from "@louez/utils";

interface AnalyticsSectionProps {
  title?: string;
  description?: string;
  /** At the end of the heading's line (a link, a button). */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * A block of an analytics page, straight on the page's white sheet: a
 * heading in words, no card, no icon tile. The figures carry the weight.
 */
export const AnalyticsSection = ({
  title,
  description,
  action,
  className,
  children,
}: AnalyticsSectionProps) => (
  <section className={cn("flex min-w-0 flex-col gap-l", className)}>
    {title || action ? (
      <header className="flex items-end justify-between gap-l">
        <div className="min-w-0 space-y-xxs">
          {title ? <h2 className="text-body-l font-medium">{title}</h2> : null}
          {description ? <p className="text-muted-foreground text-body-s">{description}</p> : null}
        </div>
        {action}
      </header>
    ) : null}
    {children}
  </section>
);

/** A figure on its own line, for the column beside a chart: words left, amount right. */
export const AnalyticsFact = ({
  label,
  detail,
  value,
}: {
  label: string;
  detail?: ReactNode;
  value: ReactNode;
}) => (
  <div className="flex items-start justify-between gap-l py-m">
    <div className="min-w-0">
      <p className="text-body-m">{label}</p>
      {detail ? <p className="text-muted-foreground text-body-s">{detail}</p> : null}
    </div>
    <span className="shrink-0 text-body-m font-medium tabular-nums">{value}</span>
  </div>
);

/** What a block says when it has nothing to show yet: one quiet line. */
export const AnalyticsNothing = ({ children }: { children: ReactNode }) => (
  <p className="text-muted-foreground py-m text-body-m">{children}</p>
);
