"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";

import type { MemberLimit } from "@louez/api/contracts/team";
import { toastManager } from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { cn } from "@louez/utils";

import { useAppForm } from "@/hooks/form/form";
import { orpcClient } from "@/lib/orpc/client";
import { orpc } from "@/lib/orpc/react";

import { TeamLimitNotice } from "./team-limit-notice";
import { teamErrorKey } from "./util.team-errors";

interface TeamInviteFormProps {
  limits: MemberLimit;
  readOnly?: boolean;
  onInvite?: (email: string) => void | Promise<void>;
}

export const TeamInviteForm = ({ limits, readOnly = false, onInvite }: TeamInviteFormProps) => {
  const t = useTranslations("dashboard.team");
  const tErrors = useTranslations("errors");
  const tValidation = useTranslations("validation");
  const router = useRouter();
  const { copy } = useCopyToClipboard();

  const hasNoCollaboratorAccess = limits.limit === 0;
  const isAtLimit = !limits.canAddMember && limits.limit !== null && limits.limit > 0;
  const showUsageBadge = limits.limit !== null && limits.limit > 0;

  /** The team page's own keys first, then the shared error keys. */
  const resolveErrorMessage = (error: unknown) => {
    const { scope, key, values } = teamErrorKey(error);
    if (scope === "team" && t.has(key)) return t(key, values);
    if (scope === "errors" && tErrors.has(key)) return tErrors(key);
    return tErrors("generic");
  };

  const inviteMutation = useMutation(orpc.dashboard.team.invite.mutationOptions());

  /** Invites, then reads the link to copy when this instance sends no e-mail. */
  const invite = async (email: string) => {
    if (onInvite) {
      await onInvite(email.toLowerCase().trim());
      return null;
    }
    if (readOnly) return null;

    const result = await inviteMutation.mutateAsync({ email: email.toLowerCase().trim() });
    router.refresh();
    const invitationUrl =
      result.invitation && result.invitationEmail === "not_configured"
        ? (await orpcClient.dashboard.team.invitationLink({ id: result.invitation.id })).url
        : null;
    return { outcome: result.outcome, invitationUrl };
  };

  const form = useAppForm({
    defaultValues: { email: "" },
    validators: { onSubmit: z.object({ email: z.email(tValidation("email")) }) },
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    onSubmit: async ({ value }) => {
      try {
        const result = await invite(value.email);

        if (!result) {
          form.reset();
          return;
        }

        if (result.invitationUrl) {
          // No e-mail sent: the link goes to the clipboard, or into the toast when it can't.
          const copied = await copy(result.invitationUrl);
          toastManager.add({
            title: copied ? t("invitationLinkCopied") : result.invitationUrl,
            type: "success",
          });
          form.reset();
          return;
        }

        toastManager.add({
          title: result.outcome === "invited" ? t("invitationSent") : t("memberAdded"),
          type: "success",
        });
        form.reset();
      } catch (error) {
        if (readOnly) return;
        toastManager.add({ title: resolveErrorMessage(error), type: "error" });
      }
    },
  });

  const seatsUsage = showUsageBadge && (
    <span
      className={cn(
        "shrink-0 text-body-s tabular-nums",
        limits.canAddMember ? "text-muted-foreground" : "text-reservation-pending-text font-medium",
      )}
    >
      {t("seatsUsage", { current: limits.current, limit: limits.limit ?? 0 })}
    </span>
  );

  return (
    <section
      aria-labelledby="team-invite-title"
      className="bg-muted border-border/70 space-y-l edge-b-s p-xl sm:p-xxl"
    >
      <div className="flex items-baseline justify-between gap-l">
        <h2 id="team-invite-title" className="text-body-m font-heavy">
          {t("addMember")}
        </h2>
        {seatsUsage}
      </div>

      {hasNoCollaboratorAccess ? (
        <TeamLimitNotice
          title={t("featureNotAvailable")}
          description={t("featureNotAvailableDescription")}
          actionLabel={t("upgradeToPro")}
        />
      ) : isAtLimit ? (
        <TeamLimitNotice
          title={t("limitReachedTitle")}
          description={t("limitReachedDescription", {
            current: limits.current,
            limit: limits.limit ?? 0,
          })}
          actionLabel={t("upgradeForMore")}
        />
      ) : (
        <form.AppForm>
          <form.Form
            className="space-y-m"
            formName="team-invite"
            {...(readOnly
              ? {
                  // Local demos must also bypass the form wrapper's remote validation logging.
                  onSubmit: (event: React.FormEvent<HTMLFormElement>) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void form.handleSubmit();
                  },
                }
              : {})}
          >
            <div className="flex flex-col gap-m @md/team:flex-row @md/team:items-start">
              <div className="min-w-0 flex-1">
                <form.AppField name="email">
                  {(field) => (
                    <field.Input
                      data-demo-target="team-invite-email"
                      type="email"
                      autoComplete="off"
                      autoFocus={false}
                      disabled={readOnly && !onInvite}
                      placeholder={t("emailPlaceholder")}
                      aria-labelledby="team-invite-title"
                      aria-describedby="team-invite-hint"
                      className="bg-background"
                    />
                  )}
                </form.AppField>
              </div>
              <form.SubscribeButton
                data-demo-target="team-invite-submit"
                disabled={readOnly && !onInvite}
                // The field's height beside it, not the page buttons' 40 px.
                className="w-full @md/team:w-auto in-[.theme-lagon]:h-9"
              >
                {t("invite")}
              </form.SubscribeButton>
            </div>
            <p id="team-invite-hint" className="text-muted-foreground text-body-s">
              {t("addMemberHint")}
            </p>
          </form.Form>
        </form.AppForm>
      )}
    </section>
  );
};
