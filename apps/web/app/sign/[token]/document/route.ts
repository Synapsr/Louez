import { NextResponse } from "next/server";

import { openSigningLink, signingTarget } from "@louez/api/services/signing-links";

import { isLocale } from "@/i18n/config";
import { renderContractToSign } from "@/lib/pdf/generate";
import { renderInspectionToSign, ReportPhotoUnreadable } from "@/lib/pdf/generate-inspection";

const refusal = (code: string, status: number) =>
  NextResponse.json({ code }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * The document a signing link holds, as a PDF to read before signing, in the
 * language asked (`?lang`), and never stored. Only while the link opens, and
 * only as it stood when the link was made. Otherwise its refusal's `code`:
 * `SIGNING_LINK_CLOSED` once signed, revoked or expired (404), `DOCUMENT_STALE`
 * once changed (409), `DOCUMENT_UNAVAILABLE` while a photo of the report
 * cannot be read (409): the customer asks the store for a new link.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await openSigningLink(token);
  const target = link?.status === "active" ? signingTarget(link) : null;
  if (!link || !target) return refusal("SIGNING_LINK_CLOSED", 404);

  const lang = new URL(request.url).searchParams.get("lang");
  const locale = isLocale(lang) ? lang : link.locale;
  let rendered: Awaited<ReturnType<typeof renderContractToSign>>;
  try {
    rendered =
      target.type === "contract"
        ? await renderContractToSign(target, { locale, signature: null })
        : await renderInspectionToSign(target, { locale, signature: null });
  } catch (error) {
    if (error instanceof ReportPhotoUnreadable) return refusal("DOCUMENT_UNAVAILABLE", 409);
    throw error;
  }
  if (!rendered) return refusal("SIGNING_LINK_CLOSED", 404);
  if (rendered.contentHash !== link.contentHash) return refusal("DOCUMENT_STALE", 409);

  return new NextResponse(new Uint8Array(rendered.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${rendered.fileName}"`,
      "Content-Language": locale,
      "Cache-Control": "no-store",
    },
  });
}
