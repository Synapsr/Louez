"use client";

import { useTranslations } from "next-intl";

import type { TeamInvitation, TeamMember } from "@louez/api/contracts/team";

import { TeamInvitationRow } from "./team-invitation-row";
import { TeamMemberRow } from "./team-member-row";

interface TeamListProps {
  members: TeamMember[];
  invitations: TeamInvitation[];
  canManageMembers: boolean;
  currentUserId?: string;
  readOnly?: boolean;
}

const byDate =
  <T,>(read: (item: T) => Date) =>
  (a: T, b: T) =>
    read(a).getTime() - read(b).getTime();

/**
 * The whole team as one list, in the order people look for it: who owns the
 * store, who has been invited and not answered yet, then who is in.
 */
export const TeamList = ({
  members,
  invitations,
  canManageMembers,
  currentUserId,
  readOnly = false,
}: TeamListProps) => {
  const t = useTranslations("dashboard.team");

  const joined = byDate<TeamMember>((member) => new Date(member.joinedAt));
  const owners = members.filter((member) => member.role === "owner").sort(joined);
  const others = members.filter((member) => member.role !== "owner").sort(joined);
  // Newest invitation first: the one just sent shows right under the owner.
  const pending = [...invitations].sort(
    (a, b) => new Date(b.invitedAt).getTime() - new Date(a.invitedAt).getTime(),
  );

  const memberRow = (member: TeamMember) => (
    <li key={member.id}>
      <TeamMemberRow
        member={member}
        isCurrentUser={member.userId === currentUserId}
        canManageMembers={canManageMembers}
        readOnly={readOnly}
      />
    </li>
  );

  return (
    <ul aria-label={t("listLabel")} className="divide-border/70 divide-y">
      {owners.map(memberRow)}
      {pending.map((invitation) => (
        <li key={invitation.id}>
          <TeamInvitationRow
            invitation={invitation}
            canManageMembers={canManageMembers}
            readOnly={readOnly}
          />
        </li>
      ))}
      {others.map(memberRow)}
      {pending.length === 0 && others.length === 0 && (
        <li className="text-muted-foreground px-xl py-xl text-body-m sm:px-xxl">
          {t("noMembers")}
        </li>
      )}
    </ul>
  );
};
