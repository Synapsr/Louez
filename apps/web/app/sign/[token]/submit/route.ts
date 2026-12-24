import { ORPCError } from "@orpc/server";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { db, inspections, stores } from "@louez/db";
import { signingLinkSubmitSchema } from "@louez/validations";
import { eq } from "drizzle-orm";

import { runAfterCommit } from "@/lib/api/after-commit";
import { log } from "@/lib/evlog";
import { ReportPhotoUnreadable } from "@/lib/pdf/generate-inspection";
import { submitLinkSignature } from "@/lib/signing/sign-with-link";

/** A report's signature is its inspection's last step: its pages, and its analytics event. */
async function reportSigned(reservationId: string, inspectionId: string) {
  const [row] = await db
    .select({
      store: { id: stores.id, name: stores.name, slug: stores.slug, ownerUserId: stores.userId },
      inspectionType: inspections.type,
    })
    .from(inspections)
    .innerJoin(stores, eq(stores.id, inspections.storeId))
    .where(eq(inspections.id, inspectionId))
    .limit(1);
  if (!row) return;
  runAfterCommit({
    type: "inspection.changed",
    store: row.store,
    reservationId,
    inspectionType: row.inspectionType,
    step: "signed",
    facts: {},
  });
}

const json = (body: Record<string, unknown>, status: number) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * The customer's signature on a signing link's page. Answers `{ ok: true }`
 * once it is recorded, or the refusal's `code` (`DOCUMENT_STALE`,
 * `SIGNING_LINK_CLOSED`, `DOCUMENT_UNAVAILABLE` while a photo of the report
 * cannot be read, …) for the page to say what to do. The link is its only
 * credential.
 */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = signingLinkSubmitSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ code: "INVALID_ARGUMENT" }, 400);

  let signed: Awaited<ReturnType<typeof submitLinkSignature>>;
  try {
    signed = await submitLinkSignature(token, parsed.data, request.headers);
  } catch (error) {
    if (error instanceof ORPCError) {
      const code = (error.data as { code?: unknown } | undefined)?.code;
      return json({ code: typeof code === "string" ? code : "SIGNING_FAILED" }, error.status);
    }
    if (error instanceof ReportPhotoUnreadable) {
      log.error("reservation", `link signature refused: ${describe(error)}`);
      return json({ code: "DOCUMENT_UNAVAILABLE" }, 409);
    }
    log.error("reservation", `link signature failed: ${describe(error)}`);
    return json({ code: "SIGNING_FAILED" }, 500);
  }

  // Recorded: what follows only refreshes the team's pages, and never undoes it.
  try {
    if (signed.inspectionId) await reportSigned(signed.reservationId, signed.inspectionId);
    else revalidatePath(`/dashboard/reservations/${signed.reservationId}`);
  } catch (error) {
    log.error("reservation", `link signature recorded, pages not refreshed: ${describe(error)}`);
  }
  return json({ ok: true }, 200);
}
