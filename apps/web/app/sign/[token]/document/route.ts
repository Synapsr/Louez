import { NextResponse } from "next/server";

import { openSigningLink, signingTarget } from "@louez/api/services/signing-links";

import { isLocale } from "@/i18n/config";
import { renderContractToSign } from "@/lib/pdf/generate";
import { renderInspectionToSign } from "@/lib/pdf/generate-inspection";

/**
 * The document a signing link holds, as a PDF to read before signing, in the
 * language asked (`?lang`), and never stored. Only while the link opens, and
 * only as it stood when the link was made: once signed, revoked, expired or
 * changed, nothing.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await openSigningLink(token);
  const target = link?.status === "active" ? signingTarget(link) : null;
  if (!link || !target) return new NextResponse(null, { status: 404 });

  const lang = new URL(request.url).searchParams.get("lang");
  const locale = isLocale(lang) ? lang : link.locale;
  const rendered =
    target.type === "contract"
      ? await renderContractToSign(target, { locale, signature: null })
      : await renderInspectionToSign(target, { locale, signature: null });
  if (!rendered || rendered.contentHash !== link.contentHash) {
    return new NextResponse(null, { status: 404 });
  }

  return new NextResponse(new Uint8Array(rendered.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${rendered.fileName}"`,
      "Content-Language": locale,
      "Cache-Control": "no-store",
    },
  });
}
