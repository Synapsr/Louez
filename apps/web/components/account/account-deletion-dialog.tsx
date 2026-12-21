"use client";

import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { z } from "zod";

import { dashboardPath } from "@louez/api/platform/links";

import {
  ACCOUNT_DELETION_REASON_HEADER,
  accountDeletionReasonSchema,
  accountDeletionReasons,
  parseAccountDeletionReason,
  type AccountDeletionReason,
} from "@louez/auth/account-deletion";
import { authClient } from "@louez/auth/client";
import { Trash2Icon } from "lucide-react";
import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { RadioCard, RadioCardGroup, RadioCardTitle } from "@louez/ui/components/radio-card";

import { useAppForm } from "@/hooks/form/form";
import type { AccountDeletionPreview } from "@/lib/account-deletion/account-deletion";
import { clearAccountDeletionBrowserState } from "@/lib/account-deletion/browser-cleanup";

interface AccountDeletionDialogProps {
  preview: AccountDeletionPreview;
  verification: "email" | "password";
  /** Louez Cloud transfers a store's ownership on request; a self-hosted instance has its own way. */
  transferOwnership?: boolean;
}

interface AccountDeletionFormValues {
  reason: AccountDeletionReason | "";
  confirmation: string;
  password: string;
}

const accountDeletionDefaultValues: AccountDeletionFormValues = {
  reason: "",
  confirmation: "",
  password: "",
};

const reasonLabelKeys = {
  too_expensive: "accountDeletion.reasons.tooExpensive",
  missing_features: "accountDeletion.reasons.missingFeatures",
  difficult_to_use: "accountDeletion.reasons.difficultToUse",
  no_longer_needed: "accountDeletion.reasons.noLongerNeeded",
  switched_service: "accountDeletion.reasons.switchedService",
  technical_issues: "accountDeletion.reasons.technicalIssues",
  privacy_concerns: "accountDeletion.reasons.privacyConcerns",
  other: "accountDeletion.reasons.other",
} satisfies Record<AccountDeletionReason, string>;

export const AccountDeletionDialog = ({
  preview,
  verification,
  transferOwnership = false,
}: AccountDeletionDialogProps) => {
  const t = useTranslations("dashboard.settings.accountSettings");
  const tLegal = useTranslations("legalPages");
  const [step, setStep] = useState<"reason" | "confirmation">("reason");
  const [rootError, setRootError] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);

  const schema = useMemo(
    () =>
      z.object({
        reason: accountDeletionReasonSchema.or(z.literal("")),
        confirmation: z
          .string()
          .refine(
            (value) =>
              preview.status === "ready" &&
              value.trim().toLowerCase() === preview.email.trim().toLowerCase(),
            t("accountDeletion.confirmationMismatch"),
          ),
        password:
          verification === "password"
            ? z.string().min(1, t("accountDeletion.passwordRequired"))
            : z.string(),
      }),
    [preview, t, verification],
  );

  const deletionMutation = useMutation({
    mutationFn: async (value: AccountDeletionFormValues) => {
      const reason = parseAccountDeletionReason(value.reason);
      const result = await authClient.deleteUser(
        {
          callbackURL: "/account-deleted",
          ...(verification === "password" ? { password: value.password } : {}),
        },
        reason ? { headers: { [ACCOUNT_DELETION_REASON_HEADER]: reason } } : {},
      );

      if (result.error) {
        throw new Error(result.error.message || t("accountDeletion.genericError"));
      }
      if (verification === "password") {
        clearAccountDeletionBrowserState();
      }
    },
  });

  const form = useAppForm({
    defaultValues: accountDeletionDefaultValues,
    validationLogic: revalidateLogic({
      mode: "submit",
      modeAfterSubmission: "change",
    }),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setRootError(null);
      try {
        await deletionMutation.mutateAsync(value);
        if (verification === "email") {
          setEmailSent(true);
          return;
        }

        await fetch("/api/account-deletion/clear-store-cookie", { method: "POST" }).catch(
          () => undefined,
        );
        window.location.assign("/account-deleted");
      } catch (error) {
        setRootError(
          error instanceof Error && error.message
            ? error.message
            : t("accountDeletion.genericError"),
        );
      }
    },
  });

  const reset = () => {
    form.reset();
    setStep("reason");
    setRootError(null);
    setEmailSent(false);
  };

  const title =
    preview.status === "blocked"
      ? t("accountDeletion.blockedTitle")
      : step === "reason"
        ? t("accountDeletion.reasonTitle")
        : t("accountDeletion.title");
  const description =
    preview.status === "blocked"
      ? t("accountDeletion.blockedDescription")
      : step === "reason"
        ? t("accountDeletion.reasonDescription")
        : t("accountDeletion.description");

  return (
    <Dialog onOpenChange={(open) => !open && reset()}>
      <DialogTrigger render={<Button variant="destructive" />}>{t("deleteAccount")}</DialogTrigger>
      <DialogPopup showCloseButton={false}>
        <DialogHeader>
          <DialogIcon tone="destructive">
            <Trash2Icon />
          </DialogIcon>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {preview.status === "blocked" ? (
          <>
            {/* No dead end: each store's team, where its members are removed,
                and the address that has its ownership transferred. */}
            <DialogPanel className="space-y-xl text-body-m">
              <ul className="list-disc space-y-m ps-xxl">
                {preview.stores.map((store) => (
                  <li key={store.id}>
                    {t("accountDeletion.blockedStore", {
                      count: store.otherMemberCount,
                      name: store.name,
                    })}{" "}
                    <Link
                      href={dashboardPath(store, "/dashboard/team")}
                      className="text-primary font-medium underline underline-offset-4"
                    >
                      {t("accountDeletion.blockedOpenTeam")}
                    </Link>
                  </li>
                ))}
              </ul>
              {transferOwnership && (
                <p className="text-muted-foreground">
                  {t.rich("accountDeletion.blockedTransfer", {
                    email: tLegal("contactEmail"),
                    link: (chunks) => (
                      <a
                        href={`mailto:${tLegal("contactEmail")}`}
                        className="text-primary underline underline-offset-4"
                      >
                        {chunks}
                      </a>
                    ),
                  })}
                </p>
              )}
              <p className="text-muted-foreground">{t("accountDeletion.blockedThen")}</p>
            </DialogPanel>
            <DialogFooter variant="stacked">
              <DialogClose render={<Button autoFocus variant="outline" size="xl" />}>
                {t("accountDeletion.close")}
              </DialogClose>
            </DialogFooter>
          </>
        ) : emailSent ? (
          <>
            <DialogPanel className="space-y-m">
              <p className="font-medium">{t("accountDeletion.emailSentTitle")}</p>
              <p className="text-body-m text-muted-foreground">
                {t("accountDeletion.emailSentDescription", { email: preview.email })}
              </p>
            </DialogPanel>
            <DialogFooter variant="stacked">
              <DialogClose render={<Button autoFocus variant="outline" size="xl" />}>
                {t("accountDeletion.close")}
              </DialogClose>
            </DialogFooter>
          </>
        ) : (
          <form.AppForm>
            <form.Form className="contents" formName="account-deletion">
              {step === "reason" ? (
                <DialogPanel>
                  <form.Field name="reason">
                    {(field) => (
                      <RadioCardGroup
                        density="row"
                        aria-label={t("accountDeletion.reasonTitle")}
                        value={field.state.value}
                        onValueChange={(value) => {
                          field.handleChange(parseAccountDeletionReason(value) ?? "");
                        }}
                      >
                        {accountDeletionReasons.map((reason) => (
                          <RadioCard key={reason} value={reason}>
                            <RadioCardTitle className="font-regular">
                              {t(reasonLabelKeys[reason])}
                            </RadioCardTitle>
                          </RadioCard>
                        ))}
                      </RadioCardGroup>
                    )}
                  </form.Field>
                </DialogPanel>
              ) : (
                <DialogPanel className="space-y-xxl">
                  <div className="space-y-m text-body-m">
                    {preview.stores.length > 0 && (
                      <div>
                        <p className="font-medium">{t("accountDeletion.storesDeleted")}</p>
                        <ul className="mt-xs list-disc ps-xxl text-muted-foreground">
                          {preview.stores.map((store) => (
                            <li key={store.id}>{store.name}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {preview.membershipsToLeave > 0 && (
                      <p>
                        {t("accountDeletion.membershipsLeft", {
                          count: preview.membershipsToLeave,
                        })}
                      </p>
                    )}
                    {preview.businessDocumentsToDelete > 0 && (
                      <p className="text-destructive">
                        {t("accountDeletion.businessDocumentsDeleted", {
                          count: preview.businessDocumentsToDelete,
                        })}
                      </p>
                    )}
                    {preview.legalRecordsToRetain > 0 && (
                      <p className="text-muted-foreground">
                        {t("accountDeletion.legalRetention", {
                          count: preview.legalRecordsToRetain,
                        })}
                      </p>
                    )}
                    {preview.googleCalendarConnected && (
                      <p className="text-muted-foreground">
                        {t("accountDeletion.googleCalendarNotice")}
                      </p>
                    )}
                  </div>

                  <form.AppField name="confirmation">
                    {(field) => (
                      <field.Input
                        label={t("accountDeletion.confirmationLabel", {
                          email: preview.email,
                        })}
                        autoComplete="off"
                      />
                    )}
                  </form.AppField>

                  {verification === "password" && (
                    <form.AppField name="password">
                      {(field) => (
                        <field.Input
                          label={t("accountDeletion.passwordLabel")}
                          type="password"
                          autoComplete="current-password"
                        />
                      )}
                    </form.AppField>
                  )}

                  <FieldError role="alert">{rootError}</FieldError>
                </DialogPanel>
              )}

              <DialogFooter variant="stacked">
                {step === "reason" ? (
                  <>
                    <DialogClose render={<Button type="button" variant="ghost" size="lg" />}>
                      {t("accountDeletion.cancel")}
                    </DialogClose>
                    <Button type="button" size="xl" onClick={() => setStep("confirmation")}>
                      {t("accountDeletion.continue")}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="lg"
                      disabled={deletionMutation.isPending}
                      onClick={() => setStep("reason")}
                    >
                      {t("accountDeletion.back")}
                    </Button>
                    <DialogClose
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="lg"
                          disabled={deletionMutation.isPending}
                        />
                      }
                    >
                      {t("accountDeletion.cancel")}
                    </DialogClose>
                    <form.SubscribeButton variant="destructive" size="xl">
                      {verification === "email"
                        ? t("accountDeletion.sendConfirmation")
                        : t("accountDeletion.deleteNow")}
                    </form.SubscribeButton>
                  </>
                )}
              </DialogFooter>
            </form.Form>
          </form.AppForm>
        )}
      </DialogPopup>
    </Dialog>
  );
};
