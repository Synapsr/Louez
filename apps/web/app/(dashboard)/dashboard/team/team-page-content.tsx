"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import type { MemberLimit, TeamInvitation, TeamMember } from "@louez/api/contracts/team";
import { Card } from "@louez/ui";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";

import { TeamInviteForm } from "./team-invite-form";
import { TeamLimitNotice } from "./team-limit-notice";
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
 * One card for the whole team (Gleap #12): a single list — the owner first,
 * then pending invitations, then members, status in a quiet pill per row.
 * Inviting is one field in the header, the size of what it does; when the
 * plan allows no more members, a notice above the list says so instead.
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
  const hasNoCollaboratorAccess = limits.limit === 0;
  const isAtLimit = !limits.canAddMember && limits.limit !== null && limits.limit > 0;
  const canInvite = canManageMembers && !hasNoCollaboratorAccess && !isAtLimit;

  return (
    <div className="mx-auto max-w-3xl space-y-xl sm:space-y-xxl">
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderTitle className="truncate">{t("title")}</PageHeaderTitle>
          <PageHeaderDescription className="sm:text-body-l">
            {t("description")}
          </PageHeaderDescription>
        </PageHeaderContent>
        {/* On a phone the invite field takes its own row under the title:
            beside it, it squeezed the title to « Te… ». */}
        {canInvite && (
          <PageHeaderActions className="w-full sm:w-auto">
            <TeamInviteForm limits={limits} readOnly={readOnly} onInvite={onInvite} />
          </PageHeaderActions>
        )}
      </PageHeader>

      {canManageMembers && (hasNoCollaboratorAccess || isAtLimit) && (
        <div className="@container/team bg-muted p-xl corner-l">
          {hasNoCollaboratorAccess ? (
            <TeamLimitNotice
              title={t("featureNotAvailable")}
              description={t("featureNotAvailableDescription")}
              inAppDescription={t("featureNotAvailableDescriptionInApp")}
              actionLabel={t("upgradeToPro")}
              plan="pro"
            />
          ) : (
            <TeamLimitNotice
              title={t("limitReachedTitle")}
              description={t("limitReachedDescription", {
                current: limits.current,
                limit: limits.limit ?? 0,
              })}
              inAppDescription={t("limitReachedDescriptionInApp", {
                current: limits.current,
                limit: limits.limit ?? 0,
              })}
              actionLabel={t("upgradeForMore")}
              plan="ultra"
            />
          )}
        </div>
      )}

      <Card className="@container/team min-w-0 overflow-hidden">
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
