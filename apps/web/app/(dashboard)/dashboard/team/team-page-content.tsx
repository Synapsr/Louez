"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import type { MemberLimit, TeamInvitation, TeamMember } from "@louez/api/contracts/team";
import { Card } from "@louez/ui";
import {
  PageHeader,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";

import { TeamInviteForm } from "./team-invite-form";
import { TeamList } from "./team-list";

interface TeamPageContentProps {
  members: TeamMember[];
  invitations: TeamInvitation[];
  limits: MemberLimit;
  canManageMembers: boolean;
  /** The signed-in user, marked "you" in the list and never offered for removal. */
  currentUserId?: string;
  readOnly?: boolean;
  onInvite?: (email: string) => void | Promise<void>;
}

/**
 * One card for the whole team (Gleap #12): the invite form as a compact band on
 * top, then a single list — the owner first, then pending invitations, then
 * members. Status lives in a quiet pill per row, not in separate boxes.
 */
export const TeamPageContent = ({
  members,
  invitations,
  limits,
  canManageMembers,
  currentUserId,
  readOnly = false,
  onInvite,
}: TeamPageContentProps) => {
  const t = useTranslations("dashboard.team");

  return (
    <div className="mx-auto max-w-3xl space-y-xl sm:space-y-xxl">
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderTitle className="truncate">{t("title")}</PageHeaderTitle>
          <PageHeaderDescription className="sm:text-body-l">
            {t("description")}
          </PageHeaderDescription>
        </PageHeaderContent>
      </PageHeader>

      <Card className="@container/team min-w-0 overflow-hidden">
        {canManageMembers && (
          <TeamInviteForm limits={limits} readOnly={readOnly} onInvite={onInvite} />
        )}
        <TeamList
          members={members}
          invitations={invitations}
          canManageMembers={canManageMembers}
          currentUserId={currentUserId}
          readOnly={readOnly}
        />
      </Card>

      {canManageMembers && (
        <p className="text-muted-foreground px-xs text-body-m">
          {t("googleAccessReminder")}{" "}
          <Link
            href="/online-store/seo"
            prefetch={readOnly ? false : undefined}
            onClick={readOnly ? (event) => event.preventDefault() : undefined}
            className="text-foreground underline underline-offset-4"
          >
            {t("reviewGoogleAccess")}
          </Link>
        </p>
      )}
    </div>
  );
};
