import Link from "next/link";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";

import { Button, Card, CardContent, Logo } from "@louez/ui";

import { AccountDeletionDialog } from "@/components/account/account-deletion-dialog";
import type { AccountDeletionPreview } from "@/lib/account-deletion/account-deletion";

import { LegalBackButton } from "@/app/(legal)/_components/legal-back-button";

/** The sign-in that comes back to this page. */
export const ACCOUNT_DELETION_SIGN_IN_HREF = "/login?callbackUrl=%2Faccount%2Fdelete";

interface AccountDeletionGuideProps {
  /** The signed-in account, or null: the page then explains and offers the sign-in. */
  account: { email: string; preview: AccountDeletionPreview } | null;
  /** How this instance confirms a deletion: an e-mailed link, or the password (self-hosted). */
  verification: "email" | "password";
  /** Louez Cloud transfers a store's ownership on request. */
  transferOwnership?: boolean;
}

/**
 * How to delete a Louez account and what happens to its data, public and
 * stable (the stores ask for this address), with the deletion itself for the
 * signed-in account. It stands outside the dashboard, so an account with no
 * store yet, or one stuck in onboarding, reaches it too.
 */
export const AccountDeletionGuide = ({
  account,
  verification,
  transferOwnership = false,
}: AccountDeletionGuideProps) => {
  const t = useTranslations("legalPages.accountDeletion");
  const tCommon = useTranslations("legalPages");
  const tApp = useTranslations("app");
  const contactEmail = tCommon("contactEmail");
  const mailLink = (chunks: ReactNode) => (
    <a href={`mailto:${contactEmail}`} className="text-primary underline underline-offset-4">
      {chunks}
    </a>
  );

  return (
    <div className="container mx-auto max-w-3xl px-xl py-[calc(var(--space-xxl)*4/3)] md:py-[calc(var(--space-xxl)*2)]">
      <div className="mb-[calc(var(--space-xxl)*4/3)] flex items-center justify-between">
        <LegalBackButton fallbackHref="/" label={tCommon("back")} />
        <Link href="/" aria-label={tApp("name")}>
          <Logo className="h-6 w-auto" />
        </Link>
      </div>

      <article className="space-y-[calc(var(--space-xxl)*4/3)]">
        <header className="space-y-l">
          <h1 className="text-display-xs font-heavy md:text-display-s">{t("title")}</h1>
          <p className="text-muted-foreground text-body-l leading-relaxed">{t("intro")}</p>
        </header>

        <Card>
          <CardContent className="flex flex-col gap-l sm:flex-row sm:items-center sm:justify-between">
            {account ? (
              <>
                <p className="text-body-m">{t("signedInAs", { email: account.email })}</p>
                <AccountDeletionDialog
                  preview={account.preview}
                  verification={verification}
                  transferOwnership={transferOwnership}
                />
              </>
            ) : (
              <>
                <p className="text-body-m">{t("signInPrompt")}</p>
                <Button render={<Link href={ACCOUNT_DELETION_SIGN_IN_HREF} />}>
                  {t("signIn")}
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        <section className="space-y-m">
          <h2 className="text-body-xl font-heavy">{t("howTitle")}</h2>
          <ol className="text-muted-foreground list-decimal space-y-m ps-xxl leading-relaxed">
            <li>{t("howSignIn")}</li>
            <li>{t("howConfirm")}</li>
            <li>{verification === "email" ? t("howEmail") : t("howPassword")}</li>
          </ol>
          <p className="text-muted-foreground leading-relaxed">
            {t.rich("howSharedStore", { email: contactEmail, link: mailLink })}
          </p>
          <p className="text-muted-foreground leading-relaxed">
            {t.rich("howNoAccess", { email: contactEmail, link: mailLink })}
          </p>
        </section>

        <section className="space-y-m">
          <h2 className="text-body-xl font-heavy">{t("deletedTitle")}</h2>
          <ul className="text-muted-foreground list-disc space-y-m ps-xxl leading-relaxed">
            <li>{t("deletedAccount")}</li>
            <li>{t("deletedStores")}</li>
            <li>{t("deletedServices")}</li>
            <li>{t("deletedAnalytics")}</li>
            <li>{t("deletedMemberships")}</li>
          </ul>
        </section>

        <section className="space-y-m">
          <h2 className="text-body-xl font-heavy">{t("keptTitle")}</h2>
          <ul className="text-muted-foreground list-disc space-y-m ps-xxl leading-relaxed">
            <li>{t("keptBilling")}</li>
            <li>{t("keptBackups")}</li>
            <li>{t("keptReason")}</li>
          </ul>
        </section>

        <footer className="edge-t-s pt-xxl">
          <p className="text-muted-foreground text-body-m">
            {tCommon("contactPrompt")} {mailLink(contactEmail)}
          </p>
        </footer>
      </article>
    </div>
  );
};
