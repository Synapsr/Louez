"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { MailXIcon, MoreHorizontal } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import type { TeamInvitation } from "@louez/api/contracts/team";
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
import { IconTile } from "@louez/ui/components/icon-tile";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";

import { orpcClient } from "@/lib/orpc/client";
import { orpc } from "@/lib/orpc/react";

import { TeamRow } from "./team-row";

interface TeamInvitationRowProps {
  invitation: TeamInvitation;
  canManageMembers: boolean;
  readOnly?: boolean;
}

const dateFormat = { day: "2-digit", month: "short", year: "numeric" } as const;

export const TeamInvitationRow = ({
  invitation,
  canManageMembers,
  readOnly = false,
}: TeamInvitationRowProps) => {
  const t = useTranslations("dashboard.team");
  const tErrors = useTranslations("errors");
  const format = useFormatter();
  const router = useRouter();
  const { copy } = useCopyToClipboard();

  const onError = () => toastManager.add({ title: tErrors("generic"), type: "error" });
  const resendMutation = useMutation(
    orpc.dashboard.team.resendInvitation.mutationOptions({
      onSuccess: async (result) => {
        router.refresh();
        if (result.invitationEmail === "queued") {
          toastManager.add({ title: t("invitationResent"), type: "success" });
          return;
        }
        // This instance sends no e-mail: the user shares the new link.
        const { url } = await orpcClient.dashboard.team.invitationLink({ id: invitation.id });
        const copied = await copy(url);
        toastManager.add({ title: copied ? t("invitationLinkCopied") : url, type: "success" });
      },
      onError,
    }),
  );
  // Cancelling asks first, like removing a member: the link the person
  // received stops working.
  const [confirmOpen, setConfirmOpen] = useState(false);
  const cancelMutation = useMutation(
    orpc.dashboard.team.cancelInvitation.mutationOptions({
      onSuccess: () => {
        setConfirmOpen(false);
        toastManager.add({ title: t("invitationCancelled"), type: "success" });
        router.refresh();
      },
      onError,
    }),
  );
  const isPending = resendMutation.isPending || cancelMutation.isPending;
  const resend = () => !readOnly && resendMutation.mutate({ id: invitation.id });
  const cancel = () => !readOnly && cancelMutation.mutate({ id: invitation.id });

  const meta = invitation.expired
    ? t("expiredOn", { date: format.dateTime(new Date(invitation.expiresAt), dateFormat) })
    : t("invitedOn", { date: format.dateTime(new Date(invitation.invitedAt), dateFormat) });

  return (
    <>
      <TeamRow
        data-demo-target="team-pending-invitation"
        avatar={
          // Not a member yet: an outline drawn dashed, no fill (no colour variant).
          <IconTile
            size="md"
            shape="round"
            tone="muted"
            variant={null}
            className="border-muted-foreground/40 text-muted-foreground edge-s border-dashed text-body-m font-medium uppercase"
          >
            {invitation.email.charAt(0)}
          </IconTile>
        }
        title={<span className="text-foreground/80">{invitation.email}</span>}
        meta={<span>{meta}</span>}
        status={
          invitation.expired ? (
            <Badge variant="failed" className="text-body-s">
              {t("expiredBadge")}
            </Badge>
          ) : (
            <Badge variant="pending" className="text-body-s">
              {t("pendingBadge")}
            </Badge>
          )
        }
        // An expired link is useless: resending is the one thing to do, so it is in view.
        action={
          canManageMembers &&
          invitation.expired && (
            // The spinner says the resend is on its way; the button stays still
            // while the cancel runs.
            <Button
              variant="outline"
              size="sm"
              disabled={readOnly || cancelMutation.isPending}
              isPending={resendMutation.isPending}
              onClick={resend}
            >
              {t("resend")}
            </Button>
          )
        }
        menu={
          canManageMembers && (
            <DropdownMenu modal={readOnly ? false : undefined}>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={readOnly || isPending}
                    aria-label={t("actionsFor", { name: invitation.email })}
                  />
                }
              >
                <MoreHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={resend}>{t("resendInvitation")}</DropdownMenuItem>
                <DropdownMenuItem
                  className="text-destructive"
                  onClick={() => !readOnly && setConfirmOpen(true)}
                >
                  {t("cancelInvitation")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
      />

      {canManageMembers && (
        // Held open while the cancel runs: closing it would hide whether it went through.
        <AlertDialog
          open={confirmOpen}
          onOpenChange={(next) => (next || !cancelMutation.isPending) && setConfirmOpen(next)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogIcon tone="destructive">
                <MailXIcon />
              </AlertDialogIcon>
              <AlertDialogTitle>
                {t("cancelInvitationConfirmTitle", { email: invitation.email })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t("cancelInvitationConfirmDescription")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter variant="stacked">
              <AlertDialogClose
                render={<Button type="button" variant="ghost" size="lg" />}
                disabled={cancelMutation.isPending}
              >
                {t("cancel")}
              </AlertDialogClose>
              <Button
                type="button"
                variant="destructive"
                size="xl"
                isPending={cancelMutation.isPending}
                onClick={cancel}
              >
                {t("cancelInvitation")}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
};
