import { NextResponse } from "next/server";

import { DASHBOARD_STORE_PARAM } from "@louez/api/platform/links";
import { readSignedDocumentFile } from "@louez/api/services/signed-documents";

import { storedPdfBuffer } from "@/lib/pdf/util.stored-pdf";
import { getCurrentStoreId, verifyStoreAccess } from "@/lib/store-context";

/**
 * One signed version of a reservation's contract or inspection report: the
 * bytes frozen when it was signed, served as they are and never rendered again.
 * The link the API gives names its store (`?store=`), which the member must
 * open; without it, the active store's.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; documentId: string }> },
) {
  const { id: reservationId, documentId } = await params;
  const named = new URL(request.url).searchParams.get(DASHBOARD_STORE_PARAM);
  const storeId = named
    ? (await verifyStoreAccess(named))
      ? named
      : null
    : await getCurrentStoreId();
  if (!storeId) return new NextResponse("Unauthorized", { status: 401 });

  const document = await readSignedDocumentFile({ storeId, reservationId }, documentId);
  const pdf = document ? storedPdfBuffer(document) : null;
  if (!document || !pdf) return new NextResponse("Document not found", { status: 404 });

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${document.fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
