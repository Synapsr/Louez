import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { openSigningLink, signingPath, signingTarget } from "@louez/api/services/signing-links";
import { db } from "@louez/db";

import { isLocale } from "@/i18n/config";
import { readDocumentSnapshot, snapshotFingerprint } from "@/lib/signing/document-snapshot";
import { signingSummaryOf } from "@/lib/signing/signing-summary";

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
 * It shows the document only as it stood when the link was made: changed
 * since, it says so, and the customer asks the store for a new link. It reads
 * nothing of the device's session: the link is its only credential. Its words
 * (the `signing` ones only) come with the page, not the layout: Next keeps a
 * layout when only the query changes, so a language picked would not reach
 * the form.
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
  const view = await signingView(token, lang);
  const locale = isLocale(lang) ? lang : await getLocale();
  const messages = await getMessages({ locale });
  return (
    <NextIntlClientProvider locale={locale} messages={{ signing: messages.signing }}>
      {view}
    </NextIntlClientProvider>
  );
}

async function signingView(token: string, lang: string | undefined) {
  const link = await openSigningLink(token);
  if (!link) return <SigningClosed reason="closed" />;
  if (link.status !== "active") {
    return <SigningClosed reason={link.status === "used" ? "used" : "closed"} />;
  }
  // The language is in the address, which the proxy reads before the page.
  if (!isLocale(lang)) redirect(`${signingPath(token)}?lang=${link.locale}`);

  const target = signingTarget(link);
  const snapshot = target ? await readDocumentSnapshot(db, target) : null;
  if (!snapshot) return <SigningClosed reason="closed" />;
  if (snapshotFingerprint(snapshot) !== link.contentHash) return <SigningClosed reason="stale" />;

  return (
    <SigningScreen
      path={signingPath(token)}
      locale={lang}
      documentType={link.documentType}
      summary={signingSummaryOf(snapshot)}
    />
  );
}
