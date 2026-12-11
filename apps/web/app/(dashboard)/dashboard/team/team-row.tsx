import type { ReactNode } from "react";

import {
  ListItem,
  ListItemContent,
  ListItemDescription,
  ListItemLeading,
  ListItemTitle,
  ListItemTrailing,
} from "@louez/ui/components/list";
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

/**
 * One person in the team list: avatar, who, status, actions — every row the
 * same grid. The team list already wraps each row in its `li`, so the row
 * renders as a `div`; it opens nothing, its menu does.
 */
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
  <ListItem
    {...rest}
    render={<div />}
    density="none"
    className={cn("px-xl py-l sm:px-xxl @md/team:gap-xl", className)}
  >
    <ListItemLeading className="flex">{avatar}</ListItemLeading>
    <ListItemContent>
      <ListItemTitle className="text-body-m font-medium">
        <span className="truncate">{title}</span>
      </ListItemTitle>
      <ListItemDescription className="flex-wrap gap-x-m gap-y-xs text-body-s">
        {meta}
        {status && <span className="@md/team:hidden">{status}</span>}
      </ListItemDescription>
    </ListItemContent>
    {status && <ListItemTrailing className="hidden @md/team:block">{status}</ListItemTrailing>}
    {action && <ListItemTrailing className="hidden @sm/team:block">{action}</ListItemTrailing>}
    <ListItemTrailing className="flex size-8 items-center justify-center">{menu}</ListItemTrailing>
  </ListItem>
);
