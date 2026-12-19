"use server";

import { z } from "zod";

import { consumeRateLimit } from "@louez/api/platform/rate-limit";

import { auth } from "@/lib/auth";
import { refuseOnDemoStore } from "@/lib/demo/refuse-on-demo-store";
import { notifyIntegrationRequested } from "@/lib/discord/platform-notifications";
import { sendEmail } from "@/lib/email/client";
import { isSelfHosted } from "@/lib/hosting";
import { getCurrentStore, hasPermission } from "@/lib/store-context";

/** Where integration requests land, besides the team's Discord channel. */
const SUPPORT_EMAIL = "contact@louez.io";
/** Requests a store may send per hour: enough for a real list, not a flood of support emails. */
const INTEGRATION_REQUESTS_PER_HOUR = 5;
const HOUR_MS = 60 * 60 * 1000;

const requestSchema = z.object({
  tool: z.string().trim().min(2).max(120),
  usage: z.string().trim().max(1000).optional(),
});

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
 * did. Only members who manage settings, a few times an hour per store. Only on
 * an instance Louez hosts: elsewhere nobody at Louez would be the one to answer.
 */
export async function requestIntegration(input: z.input<typeof requestSchema>) {
  if (isSelfHosted()) return { error: "errors.unauthorized" };

  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return demoRefusal;

  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) return { error: "errors.invalidData" };

  const store = await getCurrentStore();
  if (!store) return { error: "errors.unauthorized" };
  // A settings page action: the members who manage settings, as every other one.
  if (!hasPermission(store.role, "manage_settings")) return { error: "errors.permissionDenied" };

  const limit = await consumeRateLimit(`integration-request:${store.id}`, {
    windowMs: HOUR_MS,
    max: INTEGRATION_REQUESTS_PER_HOUR,
  });
  if (!limit.allowed) return { error: "errors.tooManyRequests" };

  const session = await auth();
  const { tool, usage } = parsed.data;
  const requester = session?.user?.email ?? null;

  const html = [
    `<p><strong>${escapeHtml(store.name)}</strong> (${escapeHtml(store.slug)}) demande une intégration.</p>`,
    `<p>Outil : <strong>${escapeHtml(tool)}</strong></p>`,
    usage ? `<p>Usage :<br>${escapeHtml(usage).replaceAll("\n", "<br>")}</p>` : "",
    requester ? `<p>Demandé par ${escapeHtml(requester)}</p>` : "",
  ].join("");

  const [email, discord] = await Promise.allSettled([
    sendEmail({
      to: SUPPORT_EMAIL,
      subject: `Demande d'intégration : ${tool} (${store.name})`,
      html,
      replyTo: requester ?? undefined,
    }),
    notifyIntegrationRequested({ id: store.id, name: store.name, slug: store.slug }, tool, usage),
  ]);

  if (email.status === "rejected") {
    console.error("[integrations] request email failed:", email.reason);
  }
  const reached =
    email.status === "fulfilled" || (discord.status === "fulfilled" && discord.value === true);
  // Nothing reached the team: say so rather than thank for nothing.
  if (!reached) return { error: "errors.generic" };
  return { success: true };
}
