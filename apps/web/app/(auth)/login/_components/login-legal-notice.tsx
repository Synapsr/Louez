"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { useInstanceConfig } from "@/components/instance-provider";

const VARIANT_CLASS_NAMES = {
  default: {
    notice:
      "text-muted-foreground absolute right-6 bottom-2 left-6 text-center text-[13.5px] lg:right-12 lg:bottom-2.5 lg:left-12",
    link: "hover:text-primary underline underline-offset-4",
  },
  // The sign-in opened from reeent: reeent's type, and on phones the notice follows the form.
  reeent: {
    notice:
      "font-urbanist text-reeent-text-2 mt-7 px-2 text-center text-[13px] leading-[normal] font-[520] lg:absolute lg:inset-x-0 lg:bottom-8 lg:mt-0",
    link: "hover:text-reeent-ink underline underline-offset-[3px]",
  },
} as const;

/**
 * The sign-in page's legal footer. `/terms` is Louez Cloud's terms of service, which bind
 * only its customers, so an instance that does not bill its stores links the privacy
 * policy alone (louez-billing docs/plans/design.md §7.2).
 */
export function LoginLegalNotice({ variant = "default" }: { variant?: "default" | "reeent" }) {
  const t = useTranslations("auth");
  const { billingEnabled } = useInstanceConfig();
  const classNames = VARIANT_CLASS_NAMES[variant];
  const privacyLink = (
    <Link href="/privacy" target="_blank" rel="noopener noreferrer" className={classNames.link}>
      {t("privacyPolicy")}
    </Link>
  );

  return (
    <p className={classNames.notice}>
      {billingEnabled ? (
        <>
          {t("termsAgreement")}{" "}
          <Link href="/terms" target="_blank" rel="noopener noreferrer" className={classNames.link}>
            {t("termsOfService")}
          </Link>{" "}
          {t("and")} {privacyLink}
        </>
      ) : (
        privacyLink
      )}
    </p>
  );
}
