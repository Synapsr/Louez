import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import {
  openSigningLink,
  readSigningLinkContentHash,
  signingPath,
} from "@louez/api/services/signing-links";

import { isLocale } from "@/i18n/config";
import { readSigningSummary } from "@/lib/signing/signing-summary";

import { SigningClosed } from "./signing-closed";
import { SigningScreen } from "./signing-screen";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("signing");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * A signing link's page: one document of one reservation for the customer to
 * read and sign, in the language they choose (`?lang`, the link's by default).
 * It reads nothing of the device's session: the link is its only credential.
 */
export default async function SigningPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const { token } = await params;
  const { lang } = await searchParams;
  const link = await openSigningLink(token);
  if (!link) return <SigningClosed reason="closed" />;
  if (link.status !== "active") {
    return <SigningClosed reason={link.status === "used" ? "used" : "closed"} />;
  }
  // The language is in the address, which the proxy reads before the page.
  if (!isLocale(lang)) redirect(`${signingPath(token)}?lang=${link.locale}`);

  const [summary, contentHash] = await Promise.all([
    readSigningSummary(link),
    readSigningLinkContentHash(link),
  ]);
  if (!summary || !contentHash) return <SigningClosed reason="closed" />;

  return (
    <SigningScreen
      path={signingPath(token)}
      locale={lang}
      documentType={link.documentType}
      openedHash={contentHash}
      summary={summary}
    />
  );
}
