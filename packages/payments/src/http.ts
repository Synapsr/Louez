import type { z } from "zod";

import { ProcessorError } from "./contract";

const TIMEOUT_MS = 10_000;
/** Far above any answer Louez reads: a longer one is not the processor's. */
const MAX_ANSWER_BYTES = 1_000_000;

interface ProcessorRequest {
  readonly processor: string;
  readonly method: "GET" | "POST" | "DELETE";
  readonly url: string;
  readonly authorization: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: { readonly json: unknown } | { readonly form: Readonly<Record<string, string>> };
}

/** The statuses that speak of the key, not of the request. */
const UNAUTHORIZED = new Set([401, 403]);

/**
 * One call to a processor, sent once, with no redirect followed: a key never leaves for
 * another host. A failure throws a `ProcessorError` that names the call and the status,
 * never the key, the body or the answer.
 */
export async function callProcessor<Answer>(
  request: ProcessorRequest,
  answer: z.ZodType<Answer>,
): Promise<Answer> {
  const call = `${request.processor} ${request.method} ${new URL(request.url).pathname}`;
  let response: Response;
  let text: string;
  try {
    response = await fetch(request.url, {
      method: request.method,
      headers: {
        Accept: "application/json",
        Authorization: request.authorization,
        ...(request.body
          ? {
              "Content-Type":
                "json" in request.body ? "application/json" : "application/x-www-form-urlencoded",
            }
          : {}),
        ...request.headers,
      },
      body: request.body
        ? "json" in request.body
          ? JSON.stringify(request.body.json)
          : new URLSearchParams(request.body.form).toString()
        : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    text = await response.text();
  } catch {
    throw new ProcessorError("unavailable", `${call}: no answer`);
  }

  if (!response.ok) {
    const kind = UNAUTHORIZED.has(response.status)
      ? "unauthorized"
      : response.status === 429 || response.status >= 500
        ? "unavailable"
        : "refused";
    throw new ProcessorError(kind, `${call}: ${response.status}`);
  }
  if (text.length > MAX_ANSWER_BYTES) {
    throw new ProcessorError("unavailable", `${call}: answer too long`);
  }

  let value: unknown;
  try {
    value = text === "" ? null : JSON.parse(text);
  } catch {
    throw new ProcessorError("unavailable", `${call}: answer is not JSON`);
  }
  const parsed = answer.safeParse(value);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path.join(".") ?? "";
    throw new ProcessorError("unavailable", `${call}: unexpected answer (${field})`);
  }
  return parsed.data;
}
