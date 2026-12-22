import { integrationRequestErrors } from "@louez/api/contracts/integration-requests";
import type { IntegrationRequestsPort } from "@louez/api/platform/ports/integration-requests";
import { consumeRateLimit } from "@louez/api/platform/rate-limit";

import { notifyIntegrationRequested } from "@/lib/discord/platform-notifications";
import { sendEmail } from "@/lib/email/client";
import { isSelfHosted } from "@/lib/hosting";
import { LOUEZ_SUPPORT_EMAIL } from "@/lib/support-email";

/** Requests a store may send per hour: enough for a real list, not a flood of support emails. */
const INTEGRATION_REQUESTS_PER_HOUR = 5;
const HOUR_MS = 60 * 60 * 1000;

const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/**
 * A store asks for an integration Louez does not have: an email to the
 * support (reply goes to the person who asked) and a line in the team's
 * Discord. Either one reaching the team is enough; success is only said when one
 * did. A few times an hour per store. Only on an instance Louez hosts:
 * elsewhere nobody at Louez would be the one to answer.
 */
export const integrationRequestsPort: IntegrationRequestsPort = {
  send: async ({ store, tool, usage, requesterEmail }) => {
    if (isSelfHosted()) throw integrationRequestErrors.selfHosted();

    const limit = await consumeRateLimit(`integration-request:${store.id}`, {
      windowMs: HOUR_MS,
      max: INTEGRATION_REQUESTS_PER_HOUR,
    });
    if (!limit.allowed) throw integrationRequestErrors.tooMany(limit.retryAfterSeconds);

    const html = [
      `<p><strong>${escapeHtml(store.name)}</strong> (${escapeHtml(store.slug)}) demande une intégration.</p>`,
      `<p>Outil : <strong>${escapeHtml(tool)}</strong></p>`,
      usage ? `<p>Usage :<br>${escapeHtml(usage).replaceAll("\n", "<br>")}</p>` : "",
      requesterEmail ? `<p>Demandé par ${escapeHtml(requesterEmail)}</p>` : "",
    ].join("");

    const [email, discord] = await Promise.allSettled([
      sendEmail({
        to: LOUEZ_SUPPORT_EMAIL,
        subject: `Demande d'intégration : ${tool} (${store.name})`,
        html,
        replyTo: requesterEmail ?? undefined,
      }),
      notifyIntegrationRequested(store, tool, usage),
    ]);

    if (email.status === "rejected") {
      console.error("[integrations] request email failed:", email.reason);
    }
    const reached =
      email.status === "fulfilled" || (discord.status === "fulfilled" && discord.value === true);
    // Nothing reached the team: say so rather than thank for nothing.
    if (!reached) throw integrationRequestErrors.notSent();
  },
};
