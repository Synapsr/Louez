import type { RedactConfig } from "evlog";
import { createFsDrain } from "evlog/fs";
import { createEvlog } from "evlog/next";
import { createInstrumentation } from "evlog/next/instrumentation/create";

import { LOG_SECRET_PATTERNS, REDACTED } from "@louez/api/platform/redact";

const drain = createFsDrain({
  dir: ".evlog/logs",
  maxFiles: 14,
  maxSizePerFile: 10 * 1024 * 1024,
  pretty: false,
});

/**
 * Applied to every event before it is printed or drained: the secrets of a
 * handoff's URLs, of a partner's space and of a signing link (packages/api
 * platform/redact.ts), and in production evlog's own personal-data maskers, as
 * without this option.
 */
export const evlogRedact: RedactConfig = {
  patterns: [...LOG_SECRET_PATTERNS],
  replacement: REDACTED,
  ...(process.env.NODE_ENV === "production" ? {} : { builtins: false }),
};

const evlogOptions = {
  service: "louez-web",
  sampling: {
    keep: [{ status: 400 }, { status: 500 }, { duration: 1000 }],
  },
  drain,
  redact: evlogRedact,
};

/**
 * `text` with the secrets `evlogRedact` replaces in every event, for a line
 * printed outside the logger: the e-mail transport's development log.
 */
export const redactLogText = (text: string): string =>
  LOG_SECRET_PATTERNS.reduce((result, pattern) => {
    pattern.lastIndex = 0;
    return result.replace(pattern, REDACTED);
  }, text);

export const { withEvlog, useLogger, log, createError, createEvlogError } =
  createEvlog(evlogOptions);

/** Sets the logger up once per server, then locks it: request handlers never set it up again. */
export const { register, onRequestError } = createInstrumentation(evlogOptions);
