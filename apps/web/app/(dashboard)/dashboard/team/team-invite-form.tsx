"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";

import type { MemberLimit } from "@louez/api/contracts/team";
import { toastManager } from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";

import { useAppForm } from "@/hooks/form/form";
import { orpcClient } from "@/lib/orpc/client";
import { orpc } from "@/lib/orpc/react";

import { teamErrorKey } from "./util.team-errors";

interface TeamInviteFormProps {
  limits: MemberLimit;
  readOnly?: boolean;
  onInvite?: (email: string) => void | Promise<void>;
}

/**
 * Inviting someone, compact: one e-mail field and its button, in the page's
 * header, with the seats left under it. The plan's limits are the page's
 * concern (`TeamPageContent`), which shows its notice instead of this form.
 */
export const TeamInviteForm = ({ limits, readOnly = false, onInvite }: TeamInviteFormProps) => {
  const t = useTranslations("dashboard.team");
  const tErrors = useTranslations("errors");
  const tValidation = useTranslations("validation");
  const router = useRouter();
  const { copy } = useCopyToClipboard();

  const showUsage = limits.limit !== null && limits.limit > 0;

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

  return (
    <form.AppForm>
      <form.Form
        className="w-full space-y-xs sm:w-80"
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
        <div className="flex items-start gap-s">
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
                  aria-label={t("addMember")}
                  aria-describedby="team-invite-hint"
                />
              )}
            </form.AppField>
          </div>
          <form.SubscribeButton
            data-demo-target="team-invite-submit"
            disabled={readOnly && !onInvite}
            className="shrink-0"
          >
            {t("invite")}
          </form.SubscribeButton>
        </div>
        {/* Who gets added at once and who gets an e-mail: said to screen
            readers; the toast says which happened. */}
        <p id="team-invite-hint" className="sr-only">
          {t("addMemberHint")}
        </p>
        {showUsage && (
          <p className="text-muted-foreground ps-l text-body-s tabular-nums">
            {t("seatsUsage", { current: limits.current, limit: limits.limit ?? 0 })}
          </p>
        )}
      </form.Form>
    </form.AppForm>
  );
};
