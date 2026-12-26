import { NextResponse, type NextRequest } from "next/server";

import { z } from "zod";

import { log } from "@/lib/evlog";
import { pageOfEvent } from "@/lib/payments/processor-event";
import { settleNotifiedSession } from "@/lib/payments/settle-processor-sessions";

const connectionIdSchema = z.string().regex(/^[A-Za-z0-9_-]{21}$/);

/**
 * A processor says one of its pages changed. The event is not signed and is not believed:
 * it only makes Louez read that page now, with the store's key, if the page is one Louez
 * opened for that store. It always answers 200, so it tells no one which pages exist; a
 * page Louez could not settle is read again by the processor's next call and by the cron's
 * pass.
 */
export const POST = async (
  request: NextRequest,
  { params }: { params: Promise<{ connectionId: string }> },
) => {
  const connectionId = connectionIdSchema.safeParse((await params).connectionId);
  const checkoutId = pageOfEvent(await request.text());
  if (!connectionId.success || !checkoutId) return NextResponse.json({ received: true });

  try {
    await settleNotifiedSession(connectionId.data, checkoutId);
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
