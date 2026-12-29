import { mock } from "node:test";

export interface SentRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: string;
}

type Answer = { status?: number; body?: unknown } | "no_answer";

/**
 * Stands for a processor's API: `answers` says what each `METHOD /path` gets, one after
 * the other when it lists several. A call it does not name fails the test.
 */
export function fakeApi(answers: Record<string, Answer | Answer[]>): SentRequest[] {
  const sent: SentRequest[] = [];
  const turns = new Map<string, number>();
  mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = init?.method ?? "GET";
    sent.push({
      method,
      url,
      headers: new Headers(init?.headers),
      body: typeof init?.body === "string" ? init.body : "",
    });
    const key = `${method} ${url.pathname}`;
    const named = answers[key];
    if (named === undefined) throw new Error(`Unexpected call: ${key}`);
    const turn = turns.get(key) ?? 0;
    turns.set(key, turn + 1);
    const answer = Array.isArray(named) ? named[Math.min(turn, named.length - 1)] : named;
    if (answer === undefined || answer === "no_answer") throw new TypeError("fetch failed");
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
      status: answer.status ?? 200,
    });
  });
  return sent;
}
