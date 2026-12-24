import { z } from "zod";

import { ProcessorError, type ProofFile } from "./contract";

const TIMEOUT_MS = 10_000;
/** Far above any answer Louez reads: a longer one is not the processor's. */
const MAX_ANSWER_BYTES = 1_000_000;

interface ProcessorRequest {
  readonly processor: string;
  readonly method: "GET" | "POST" | "DELETE";
  readonly url: string;
  readonly authorization: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?:
    | { readonly json: unknown }
    | { readonly form: Readonly<Record<string, string>> }
    | { readonly file: ProofFile };
}

function encodeBody(body: NonNullable<ProcessorRequest["body"]>): string | FormData {
  if ("json" in body) return JSON.stringify(body.json);
  if ("form" in body) return new URLSearchParams(body.form).toString();
  const form = new FormData();
  form.set("file", new Blob([body.file.bytes], { type: body.file.type }), body.file.name);
  return form;
}

/** The statuses that speak of the key, not of the request. */
const UNAUTHORIZED = new Set([401, 403]);
/** A processor's own name for a failure, such as `ERR_PARAMS`: one word, never a sentence. */
const failureAnswer = z.object({ code: z.string().regex(/^[A-Z][A-Z0-9_]{2,63}$/) });

function failureCode(text: string): string {
  try {
    const failure = failureAnswer.safeParse(JSON.parse(text));
    return failure.success ? ` ${failure.data.code}` : "";
  } catch {
    return "";
  }
}

/**
 * One call to a processor, sent once, with no redirect followed: a key never leaves for
 * another host. A failure throws a `ProcessorError` that names the call, the status and the
 * processor's code for it, never the key, the body or the rest of the answer.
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
        // A file's own boundary is written by `fetch`.
        ...(request.body && !("file" in request.body)
          ? {
              "Content-Type":
                "json" in request.body ? "application/json" : "application/x-www-form-urlencoded",
            }
          : {}),
        ...request.headers,
      },
      body: request.body && encodeBody(request.body),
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
    throw new ProcessorError(kind, `${call}: ${response.status}${failureCode(text)}`);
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
