import { NextResponse } from "next/server";

import { openSigningLink } from "@louez/api/services/signing-links";

import { isLocale } from "@/i18n/config";
import { renderContractForSigning } from "@/lib/pdf/generate";
import { renderInspectionForSigning } from "@/lib/pdf/generate-inspection";

/**
 * The document a signing link holds, as a PDF to read before signing: rendered
 * from the reservation as it stands, in the language asked (`?lang`), and never
 * stored. Only while the link opens: once signed, revoked or expired, nothing.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await openSigningLink(token);
  if (!link || link.status !== "active") return new NextResponse(null, { status: 404 });

  const lang = new URL(request.url).searchParams.get("lang");
  const locale = isLocale(lang) ? lang : link.locale;
  const rendered =
    link.documentType === "contract"
      ? await renderContractForSigning(link.reservationId, { locale, signature: null })
      : link.inspectionId
        ? await renderInspectionForSigning(link.inspectionId, { locale, signature: null })
        : null;
  if (!rendered) return new NextResponse(null, { status: 404 });

  return new NextResponse(new Uint8Array(rendered.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${rendered.fileName}"`,
      "Content-Language": locale,
      "Cache-Control": "no-store",
    },
  });
}
