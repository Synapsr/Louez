import Link from "next/link";

import { Button } from "@louez/ui";

interface TeamLimitNoticeProps {
  title: string;
  description: string;
  actionLabel: string;
}

/** Shown in place of the invite form when the plan allows no more members. */
export const TeamLimitNotice = ({ title, description, actionLabel }: TeamLimitNoticeProps) => (
  <div className="flex flex-col gap-3 @md/team:flex-row @md/team:items-center @md/team:gap-6">
    <div className="min-w-0 flex-1 space-y-0.5">
      <p className="text-sm font-medium">{title}</p>
      <p className="text-muted-foreground text-sm">{description}</p>
    </div>
    <Button
      size="sm"
      className="w-full shrink-0 @md/team:w-auto"
      render={<Link href="/dashboard/settings/subscription" />}
    >
      {actionLabel}
    </Button>
  </div>
);
