import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

import { env } from "./env";
import type { SendEmailOptions } from "./types";
import { emailTextOf } from "./util.email-text";

function toBoolean(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  return String(value).toLowerCase() === "true";
}

function toPort(value: unknown): number {
  const parsed = Number(value);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return 587;
}

function readSmtpSetting(value: string | undefined): string {
  // Compose files and some hosts inject empty strings for unset variables;
  // treat those as "not configured" rather than as real values.
  return (value ?? "").trim();
}

/**
 * Whether an outgoing email transport is configured on this instance.
 *
 * Every email — auth OTP/magic links, reservation notifications, invites —
 * funnels through sendEmail below, so this single check is the source of
 * truth for "can this instance send email at all". Mirrors the
 * isSmsConfigured / isPushConfigured convention in the web app.
 */
export function isEmailConfigured(): boolean {
  return Boolean(
    readSmtpSetting(env.SMTP_HOST) &&
    readSmtpSetting(env.SMTP_USER) &&
    readSmtpSetting(env.SMTP_PASSWORD) &&
    readSmtpSetting(env.SMTP_FROM),
  );
}

// Dev-only delivery guard: in development, email is only sent to recipients on
// DEV_EMAIL_ALLOWLIST so real customers are never contacted from a dev machine.
// Entries are comma-separated and may be full addresses (you@example.com) or
// domain suffixes (@example.com). Empty/unset blocks all dev sends.
const devRecipientAllowlist = (env.DEV_EMAIL_ALLOWLIST ?? "")
  .split(",")
  .map((entry) => entry.trim().toLowerCase())
  .filter(Boolean);

function isAllowedDevRecipient(email: string) {
  const to = email.trim().toLowerCase();
  return devRecipientAllowlist.some((entry) =>
    entry.startsWith("@") ? to.endsWith(entry) : to === entry,
  );
}

function getDevPreviewUrl(html: string, explicitUrl?: string): string | undefined {
  if (explicitUrl) return explicitUrl;

  const href = html.match(/\bhref=(["'])(.*?)\1/i)?.[2];
  return href?.replaceAll("&amp;", "&");
}

// Created lazily so importing this module never requires SMTP settings —
// instances without an email provider must still boot and run.
let transporter: Transporter | null = null;

function getTransporter(): Transporter {
  transporter ??= nodemailer.createTransport({
    host: readSmtpSetting(env.SMTP_HOST),
    port: toPort(env.SMTP_PORT),
    secure: toBoolean(env.SMTP_SECURE),
    auth: {
      user: readSmtpSetting(env.SMTP_USER),
      pass: readSmtpSetting(env.SMTP_PASSWORD),
    },
    // nodemailer takes no abort signal. These bound one email well below an
    // outbox sender's timeout (nodemailer's defaults: 2 and 10 minutes).
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 45_000,
  });
  return transporter;
}

/**
 * Whether the address is in a top-level domain reserved so that no mail can be
 * delivered there (RFC 2606): `.example` and `.invalid`. Demo stores (apps/web
 * lib/demo) hold only such addresses, so a send that slipped past their guards
 * still reaches nobody, and never leaves for the SMTP provider.
 */
export function isUndeliverableEmailAddress(address: string): boolean {
  const domain =
    address
      .trim()
      .toLowerCase()
      .split("@")
      .pop()
      ?.replace(/[>\s]+$/, "") ?? "";
  return /\.(example|invalid)$/.test(domain);
}

export async function sendEmail({
  to,
  subject,
  html,
  attachments,
  devPreviewUrl,
  fromName,
  replyTo,
  redactLog,
}: SendEmailOptions) {
  if (isUndeliverableEmailAddress(to)) {
    console.log("[email] undeliverable reserved domain: an e-mail was skipped");
    return { messageId: `email-undeliverable-${Date.now()}`, success: true };
  }
  // No transport configured: log-and-skip with a synthetic success so callers
  // (auth flows, notification dispatchers) degrade instead of throwing.
  // Blocking flows should pre-check isEmailConfigured() to show an honest UI.
  if (!isEmailConfigured()) {
    // Neither the recipient nor the subject: both can name a person.
    console.log("[email] SMTP not configured: an e-mail was skipped");
    return { messageId: `email-disabled-${Date.now()}`, success: true };
  }

  const smtpFrom = readSmtpSetting(env.SMTP_FROM);

  // Build from address: use store name if provided, otherwise use SMTP_FROM as-is
  let from = smtpFrom;
  if (fromName) {
    // Extract email address from SMTP_FROM (e.g. "Louez.io <noreply@lumy.agency>" → "noreply@lumy.agency")
    const emailMatch = smtpFrom.match(/<(.+)>/);
    const emailAddress = emailMatch ? emailMatch[1] : smtpFrom;
    from = `"${fromName.replace(/"/g, "")}" <${emailAddress}>`;
  }

  // Fail-closed: anything that is not explicitly production keeps the dev allowlist guard
  // ON. Reads process.env directly because env.NODE_ENV's .default('development') is skipped
  // under SKIP_ENV_VALIDATION (an unset NODE_ENV must not silently send to all recipients).
  if (process.env.NODE_ENV !== "production") {
    console.log("[DEV] Email from:", from);
    console.log("[DEV] Email to:", to);
    console.log("[DEV] Subject:", subject);

    if (!isAllowedDevRecipient(to)) {
      const previewUrl = getDevPreviewUrl(html, devPreviewUrl);
      if (previewUrl) {
        console.log("[DEV] Email link:", redactLog ? redactLog(previewUrl) : previewUrl);
      }
      console.log("[DEV] Email skipped: recipient not in DEV_EMAIL_ALLOWLIST");

      return { messageId: `dev-skipped-${Date.now()}`, success: true };
    }
  }

  const result = await getTransporter().sendMail({
    from,
    to,
    subject,
    html,
    // A plain-text part beside the HTML, as mail clients and spam filters expect.
    text: emailTextOf(html),
    attachments,
    ...(replyTo ? { replyTo } : {}),
  });

  return {
    messageId: result.messageId,
    success: true,
  };
}
