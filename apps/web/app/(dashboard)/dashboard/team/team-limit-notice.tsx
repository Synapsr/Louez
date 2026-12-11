import Link from "next/link";

import { Button } from "@louez/ui";

interface TeamLimitNoticeProps {
  title: string;
  description: string;
  actionLabel: string;
}

/** Shown in place of the invite form when the plan allows no more members. */
export const TeamLimitNotice = ({ title, description, actionLabel }: TeamLimitNoticeProps) => (
  <div className="flex flex-col gap-l @md/team:flex-row @md/team:items-center @md/team:gap-xxl">
    <div className="min-w-0 flex-1 space-y-xxs">
      <p className="text-body-m font-medium">{title}</p>
      <p className="text-muted-foreground text-body-m">{description}</p>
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
