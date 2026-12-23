import type { ApiPorts } from "@louez/api/platform/ports";

import { env } from "@/env";
import { encryptCredentials } from "@/lib/payments/connections";
import { closeProcessorSessions } from "@/lib/payments/settle-processor-sessions";

/** The instance's encryption key, and the pages it opened on the stores' own processors. */
export const paymentProcessorsPort: NonNullable<ApiPorts["paymentProcessors"]> = {
  canKeepKeys: () => Boolean(env.INTEGRATION_ENCRYPTION_KEY),
  encryptCredentials,
  closeOpenPages: closeProcessorSessions,
};
