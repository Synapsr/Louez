"use client";

import { useState, type ComponentProps } from "react";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { ArrowLeftIcon, LockKeyholeIcon, MailIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Card } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";

import { SectionHeader } from "@/components/storefront/ui/section-header";
import { StorefrontLink } from "@/components/storefront/ui/storefront-link";
import { useStorefrontBasePath } from "@/contexts/store-context";
import type { LoginErrorCode } from "@/lib/customer-auth/util.account-redirect";
import { resolveStorefrontHref } from "@/lib/util.storefront-href";

import { LoginCodeStep } from "./login-code-step";
import { LoginEmailStep } from "./login-email-step";

interface LoginFormProps {
  storeSlug: string;
  requestCode?: ComponentProps<typeof LoginEmailStep>["requestCode"];
  verifyCode?: ComponentProps<typeof LoginCodeStep>["verifyCode"];
  onVerified?: () => void;
  autoFocus?: boolean;
  prefetch?: boolean;
  storeName: string;
  /** Whitelisted by the page; where the customer lands once signed in. */
  redirectPath: string;
  /** From `?error=`: why the customer was sent here (expired link…). */
  errorCode: LoginErrorCode | null;
  /** Prefills the email step (the address just typed at the checkout). */
  defaultEmail?: string;
}

/** Two steps, one card: the email step hands the address to the code step. */
export const LoginForm = ({
  storeSlug,
  storeName,
  redirectPath,
  errorCode,
  defaultEmail,
  requestCode,
  verifyCode,
  onVerified,
  autoFocus = true,
  prefetch,
}: LoginFormProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useTranslations("storefront");
  const basePath = useStorefrontBasePath() ?? "";
  const [email, setEmail] = useState<string | null>(null);

  const handleVerified = () => {
    if (onVerified) {
      onVerified();
      return;
    }
    queryClient.clear();
    router.push(resolveStorefrontHref(basePath, redirectPath));
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-xxl">
      <StorefrontLink
        href="/catalog"
        prefetch={prefetch}
        className="inline-flex min-h-11 w-fit items-center gap-m corner-m text-body-m text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeftIcon aria-hidden className="size-4" />
        {t("account.viewCatalog")}
      </StorefrontLink>
      <Card
        variant="raised"
        className="gap-xxl edge-s p-xxl sm:gap-[calc(var(--space-xxl)*4/3)] sm:p-[calc(var(--space-xxl)*4/3)]"
      >
        <div className="flex items-center gap-l">
          <IconTile size="xl" tone="primary">
            {email ? <MailIcon aria-hidden /> : <LockKeyholeIcon aria-hidden />}
          </IconTile>
          <div className="min-w-0 text-body-m">
            <p className="truncate font-medium">{storeName}</p>
            <p className="text-muted-foreground">{t("footer.account")}</p>
          </div>
        </div>
        <SectionHeader
          level="h1"
          title={t("account.loginTitle")}
          description={
            <span className="break-words">
              {email ? t("account.codeLine", { email }) : t("account.loginLine")}
            </span>
          }
          className="mb-zero sm:mb-zero"
        />

        {email ? (
          <LoginCodeStep
            requestCode={requestCode}
            verifyCode={verifyCode}
            autoFocus={autoFocus}
            storeSlug={storeSlug}
            email={email}
            onVerified={handleVerified}
            onChangeEmail={() => setEmail(null)}
          />
        ) : (
          <LoginEmailStep
            requestCode={requestCode}
            storeSlug={storeSlug}
            errorCode={errorCode}
            defaultEmail={defaultEmail}
            onCodeSent={setEmail}
          />
        )}

        <p className="edge-t-s pt-xxl text-center text-body-s text-muted-foreground">
          {t("account.securityNote")}
        </p>
      </Card>
    </div>
  );
};
