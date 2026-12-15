"use client";

import type { ReactNode } from "react";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

import { LouezLockup } from "@/components/shared/louez-lockup";

import { AccountSecuredDrawing, PasswordChangedDrawing } from "./password-alert-drawings";
import { useRevokePasswordAccess } from "./use-revoke-password-access";

interface PasswordAlertCardProps {
  email: string;
  /** False where the password is the only way in: it cannot be removed there. */
  available: boolean;
}

/**
 * The "Wasn't you?" page, no card around it: Louez's lockup (reassuring on a page
 * an e-mail led to), a drawing in the empty states' language (password-alert-drawings.tsx), the
 * question, what securing the account does in three numbered steps, and the one
 * action, full width and in ink; « It was me » stays a quiet way out under it.
 */
export const PasswordAlertCard = ({ email, available }: PasswordAlertCardProps) => {
  const t = useTranslations("dashboard.settings.accountSettings.passwordAlert");
  const { revoke, isPending, isDone, error } = useRevokePasswordAccess();

  const header = (tone: "error" | "success", title: string, description: ReactNode) => (
    <div className="space-y-l text-center">
      {tone === "error" ? <PasswordChangedDrawing /> : <AccountSecuredDrawing />}
      <div className="space-y-s">
        <h1 className="text-display-xs font-heavy tracking-tight">{title}</h1>
        <p className="text-muted-foreground mx-auto max-w-md text-body-l text-balance">
          {description}
        </p>
      </div>
    </div>
  );

  return (
    <div className="w-full space-y-xxl">
      <LouezLockup className="mx-auto w-fit" />

      {isDone ? (
        <>
          {header("success", t("doneTitle"), t("doneDescription"))}
          <Button size="lg" className="w-full" render={<Link href="/login" />}>
            {t("signInAgain")}
          </Button>
        </>
      ) : (
        <>
          {header(
            "error",
            t("title"),
            t.rich("description", {
              email,
              strong: (chunks) => <strong className="text-foreground font-medium">{chunks}</strong>,
            }),
          )}

          {available ? (
            <ol className="bg-muted space-y-m corner-xl p-xl">
              {[t("effectPassword"), t("effectSessions"), t("effectSignIn")].map(
                (effect, index) => (
                  <li key={effect} className="flex items-start gap-m text-body-m">
                    <span className="bg-card text-foreground grid size-6 shrink-0 place-items-center corner-full text-body-s font-medium tabular-nums shadow-key">
                      {index + 1}
                    </span>
                    <span className="pt-[2px]">{effect}</span>
                  </li>
                ),
              )}
            </ol>
          ) : (
            <p className="bg-muted corner-xl p-xl text-body-m">{t("unavailable")}</p>
          )}

          <div className="space-y-m">
            <FieldError role="alert">{error}</FieldError>
            <Button
              size="lg"
              className="w-full"
              isPending={isPending}
              disabled={!available}
              onClick={revoke}
            >
              {t("confirm")}
            </Button>
            <Button
              variant="link-muted"
              className="w-full"
              disabled={isPending}
              render={<Link href="/dashboard/account" />}
            >
              {t("itWasMe")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
};
