import type { ReactNode } from "react";

import { cn } from "@louez/utils";

interface TeamRowProps {
  avatar: ReactNode;
  /** The person: a name, or the e-mail when there is none. */
  title: ReactNode;
  /** Small text under the title: e-mail, date. */
  meta: ReactNode;
  /** Role or status pill. In its own column on a wide card, under the name otherwise. */
  status?: ReactNode;
  /** A direct action shown before the menu (e.g. resend an expired invitation). */
  action?: ReactNode;
  /** The row's menu. Its slot is kept even when empty so the pills line up. */
  menu?: ReactNode;
  className?: string;
  "data-demo-target"?: string;
}

/** One person in the team list: avatar, who, status, actions — every row the same grid. */
export const TeamRow = ({
  avatar,
  title,
  meta,
  status,
  action,
  menu,
  className,
  ...rest
}: TeamRowProps) => (
  <div
    {...rest}
    className={cn("flex items-center gap-3 px-4 py-3 sm:px-5 @md/team:gap-4", className)}
  >
    {avatar}
    <div className="min-w-0 flex-1">
      <div className="truncate text-sm font-medium">{title}</div>
      <div className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        {meta}
        {status && <span className="@md/team:hidden">{status}</span>}
      </div>
    </div>
    {status && <div className="hidden shrink-0 @md/team:block">{status}</div>}
    {action && <div className="hidden shrink-0 @sm/team:block">{action}</div>}
    <div className="flex size-8 shrink-0 items-center justify-center">{menu}</div>
  </div>
);
