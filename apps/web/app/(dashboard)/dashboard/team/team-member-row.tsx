"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { MoreHorizontal, UserMinusIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import type { TeamMember } from "@louez/api/contracts/team";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogTitle,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  toastManager,
} from "@louez/ui";

import { UserAvatar } from "@/components/dashboard/shared/user-avatar";
import { orpc } from "@/lib/orpc/react";

import { TeamRow } from "./team-row";
import { teamErrorKey } from "./util.team-errors";

interface TeamMemberRowProps {
  member: TeamMember;
  isCurrentUser?: boolean;
  canManageMembers: boolean;
  readOnly?: boolean;
}

export const TeamMemberRow = ({
  member,
  isCurrentUser = false,
  canManageMembers,
  readOnly = false,
}: TeamMemberRowProps) => {
  const t = useTranslations("dashboard.team");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const format = useFormatter();
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const isOwner = member.role === "owner";
  const displayName = member.name || member.email;
  // The server refuses both anyway; the menu only offers what can succeed.
  const canRemove = canManageMembers && !isOwner && !isCurrentUser;

  const removeMutation = useMutation(
    orpc.dashboard.team.removeMember.mutationOptions({
      onSuccess: () => {
        setConfirmOpen(false);
        toastManager.add({ title: t("memberRemoved"), type: "success" });
        router.refresh();
      },
      onError: (error) => {
        const { scope, key } = teamErrorKey(error);
        toastManager.add({
          title: scope === "team" && t.has(key) ? t(key) : tErrors("generic"),
          type: "error",
        });
      },
    }),
  );

  const joinedOn = t("addedOn", {
    date: format.dateTime(new Date(member.joinedAt), {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
  });

  return (
    <>
      <TeamRow
        avatar={<UserAvatar src={member.imageUrl} seed={member.userId} size={36} />}
        title={
          <>
            {displayName}
            {isCurrentUser && (
              <span className="text-muted-foreground font-regular"> · {t("you")}</span>
            )}
          </>
        }
        meta={
          <>
            {member.name && (
              <>
                {/* Own line on a narrow card; joined by a dot on a wide one. */}
                <span className="max-w-full truncate max-@md/team:basis-full">{member.email}</span>
                <span aria-hidden className="hidden @md/team:inline">
                  ·
                </span>
              </>
            )}
            <span>{joinedOn}</span>
          </>
        }
        status={
          isOwner ? (
            <Badge variant="progress" className="text-body-s">
              {t("ownerBadge")}
            </Badge>
          ) : (
            <Badge variant="tertiary" className="text-body-s">
              {t("memberBadge")}
            </Badge>
          )
        }
        menu={
          canRemove && (
            <DropdownMenu modal={readOnly ? false : undefined}>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={readOnly || removeMutation.isPending}
                    aria-label={t("actionsFor", { name: displayName })}
                  />
                }
              >
                <MoreHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  className="text-destructive"
                  onClick={() => !readOnly && setConfirmOpen(true)}
                >
                  {t("removeMember")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
      />

      {canRemove && (
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogIcon tone="destructive">
                <UserMinusIcon />
              </AlertDialogIcon>
              <AlertDialogTitle>{t("removeConfirmTitle", { name: displayName })}</AlertDialogTitle>
              <AlertDialogDescription>{t("removeConfirmDescription")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter variant="stacked">
              <AlertDialogClose render={<Button type="button" variant="ghost" size="lg" />}>
                {tCommon("cancel")}
              </AlertDialogClose>
              <Button
                type="button"
                variant="destructive"
                size="xl"
                isPending={removeMutation.isPending}
                onClick={() => removeMutation.mutate({ id: member.id })}
              >
                {t("removeMember")}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
};
