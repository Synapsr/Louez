import type { ReactNode } from "react";

import { Card } from "@louez/ui";
import { cn } from "@louez/utils";

interface AccountCardProps {
  title?: ReactNode;
  /** Right-aligned slot next to the title (a badge, a count). */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * The one surface of the account pages: the raised `Card` as a section,
 * padded by the card's own `--card-padding`, h3 title.
 */
export const AccountCard = ({ title, aside, className, children }: AccountCardProps) => (
  <Card
    variant="raised"
    render={<section />}
    className={cn("gap-xl p-(--card-padding)", className)}
  >
    {title ? (
      <header className="flex flex-wrap items-center justify-between gap-l">
        <h3 className="text-body-l font-heavy">{title}</h3>
        {aside ? <div className="ms-auto max-w-full">{aside}</div> : null}
      </header>
    ) : null}
    {children}
  </Card>
);
