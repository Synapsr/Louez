import type { ReactNode } from "react";

import { cn } from "@louez/utils";

interface DesignSystemGroupProps {
  title: string;
  /** An anchor for the nav's sub-entries. */
  id?: string;
  note?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A labelled block inside a section: a family of tokens, or one component's specimens. */
export const DesignSystemGroup = ({
  title,
  id,
  note,
  className,
  children,
}: DesignSystemGroupProps) => (
  <div id={id} className={cn("scroll-mt-20 space-y-l", className)}>
    <div className="space-y-xxs">
      <h3 className="text-body-l font-medium">{title}</h3>
      {note && <p className="text-muted-foreground text-body-s text-pretty">{note}</p>}
    </div>
    {children}
  </div>
);
