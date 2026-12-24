import type { SigningLinkSubmitInput } from "@louez/validations";

/** A signature its page refused, with the code and status it answered. */
export class SigningRefusal extends Error {
  constructor(
    readonly code: unknown,
    readonly status: number,
  ) {
    super(`signature refused: ${String(code)}`);
  }
}

/** What a signing link's page does, the link its only credential. */
export const signingMutations = {
  /** The customer's signature, sent to the link's page at `path`. */
  submit: (path: string) => ({
    mutationFn: async (input: SigningLinkSubmitInput) => {
      const response = await fetch(`${path}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        cache: "no-store",
      });
      if (response.ok) return;
      const body: { code?: unknown } = await response.json().catch(() => ({}));
      throw new SigningRefusal(body.code, response.status);
    },
  }),
};
