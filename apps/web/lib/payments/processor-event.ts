import { z } from "zod";

const eventSchema = z.object({ id: z.string().trim().min(1).max(255) });

/** A processor's event is a few bytes: the id of a page. */
const MAX_EVENT_BYTES = 4_096;

const parse = (body: string): unknown => {
  if (!body.trimStart().startsWith("{")) return Object.fromEntries(new URLSearchParams(body));
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
};

/**
 * The page a processor's event names, by its `id`: in a form (Mollie) or in JSON (SumUp).
 * Null for anything else.
 */
export const pageOfEvent = (body: string): string | null =>
  body.length > MAX_EVENT_BYTES ? null : (eventSchema.safeParse(parse(body)).data?.id ?? null);
