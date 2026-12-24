import { ApiServiceError, getMarketplaceReservationContext } from "@louez/api/services";
import { bookingContractQuerySchema, bookingReservationParamsSchema } from "@louez/validations";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { bookingJson, bookingServiceError, verifyBookingGet } from "@/lib/booking-api-route";
import { useLogger, withEvlog } from "@/lib/evlog";
import { generateContract } from "@/lib/pdf/generate";
import { storedPdfBuffer } from "@/lib/pdf/util.stored-pdf";
import { readArchivedContract } from "@/lib/pdf/stored-contract";

const handleGet = async (
  request: NextRequest,
  context: { params: Promise<{ reservationId: string }> },
) => {
  const logger = useLogger();
  try {
    if (!(await verifyBookingGet(request))) {
      return bookingJson({ error: "Unauthorized" }, 401);
    }
    const params = bookingReservationParamsSchema.safeParse(await context.params);
    if (!params.success) {
      return bookingJson({ error: "errors.invalidData" }, 400);
    }
    const query = bookingContractQuerySchema.safeParse({
      lang: request.nextUrl.searchParams.get("lang") ?? undefined,
    });
    if (!query.success) {
      return bookingJson({ error: "errors.invalidData" }, 400);
    }

    const reservation = await getMarketplaceReservationContext(params.data.reservationId);
    if (!reservation.contractAvailable) {
      return bookingJson({ error: "contract_not_available" }, 409);
    }

    // An archived reservation's contract is a record: served as it was stored.
    const archived = await readArchivedContract(reservation.id);
    if (archived?.pdf) {
      return new NextResponse(new Uint8Array(archived.pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${archived.document.fileName}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    // Same behavior as the customer portal route: the contract to sign reflects the
    // latest reservation data in the requested locale; a signed one is the PDF signed.
    const contract = await generateContract({
      reservationId: reservation.id,
      regenerate: true,
      locale: query.data.lang,
    });
    if (!contract) {
      return bookingJson({ error: "errors.internalServerError" }, 500);
    }
    const pdfBuffer = storedPdfBuffer(contract);
    if (!pdfBuffer) {
      return bookingJson({ error: "errors.internalServerError" }, 500);
    }

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${contract.fileName}"`,
        ...(contract.locale ? { "Content-Language": contract.locale } : {}),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof ApiServiceError) return bookingServiceError(error);
    logger.error(
      error instanceof Error ? error : new Error("Marketplace booking contract request failed"),
    );
    return bookingJson({ error: "errors.internalServerError" }, 500);
  }
};

export const GET = withEvlog(handleGet);
