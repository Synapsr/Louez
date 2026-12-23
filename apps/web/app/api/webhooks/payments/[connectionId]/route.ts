import { NextResponse, type NextRequest } from "next/server";

import { z } from "zod";

import { log } from "@/lib/evlog";
import { settleNotifiedSession } from "@/lib/payments/settle-processor-sessions";

const connectionIdSchema = z.string().regex(/^[A-Za-z0-9_-]{21}$/);
const eventSchema = z.object({ id: z.string().trim().min(1).max(255) });

/** A processor's event is a few bytes: the id of a page. */
const MAX_BODY_BYTES = 4_096;

/**
 * A processor says one of its pages changed (Mollie: a form that holds its `id`). The
 * event is not signed and is not believed: it only makes Louez read that page now, with
 * the store's key, if the page is one Louez opened for that store. It always answers 200,
 * so it tells no one which pages exist; a page Louez could not settle is read again by the
 * processor's next call and by the cron's pass.
 */
export const POST = async (
  request: NextRequest,
  { params }: { params: Promise<{ connectionId: string }> },
) => {
  const connectionId = connectionIdSchema.safeParse((await params).connectionId);
  const body = await request.text();
  const event = eventSchema.safeParse({
    id: body.length <= MAX_BODY_BYTES ? new URLSearchParams(body).get("id") : null,
  });
  if (!connectionId.success || !event.success) return NextResponse.json({ received: true });

  try {
    await settleNotifiedSession(connectionId.data, event.data.id);
  } catch (error) {
    log.error({
      payments: {
        event: "processor_event_failed",
        connectionId: connectionId.data,
        error: error instanceof Error ? error.message : String(error),
      },
    });
    // The processor calls again later.
    return NextResponse.json({ received: false }, { status: 503 });
  }
  return NextResponse.json({ received: true });
};
