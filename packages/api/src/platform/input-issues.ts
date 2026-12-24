import { toPublicSchemaIssue } from "@orpc/contract";
import { ORPCError, ValidationError } from "@orpc/server";

/**
 * A refused input's error with each issue's validation code (`invalid_type`), as the
 * `Error` schema documents it (platform/openapi.ts). oRPC answers with an issue's message
 * and path only, and keeps the issue the schema raised as the error's `cause`: the rest of
 * that issue, which may hold what the caller sent, stays there. Any other error is as it was.
 */
function withIssueCodes(error: unknown): unknown {
  if (!(error instanceof ORPCError) || error.code !== "BAD_REQUEST") return error;
  const { cause, message } = error;
  if (!(cause instanceof ValidationError)) return error;
  const issues = cause.issues.map((issue) => ({
    ...("code" in issue && typeof issue.code === "string" ? { code: issue.code } : {}),
    ...toPublicSchemaIssue(issue),
  }));
  return new ORPCError("BAD_REQUEST", { message, data: { issues }, cause });
}

/**
 * oRPC client interceptor that names the issues of a refused input by their code, on every
 * transport. Placed last, next to the procedure: the refusal log reads the codes it adds.
 */
export async function nameInputIssues<TResult>(options: {
  next: () => Promise<TResult>;
}): Promise<TResult> {
  try {
    return await options.next();
  } catch (error) {
    throw withIssueCodes(error);
  }
}
