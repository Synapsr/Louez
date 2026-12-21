import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { before, beforeEach, describe, test } from "node:test";

import type { AiContentReportFacts } from "@louez/api/contracts/ai-content-reports";
import type { EffectSendContext } from "@louez/api/platform/effects";
import type { SendEmailOptions } from "@louez/email";

interface ResolveContext {
  parentURL?: string;
}
type NextResolve = (specifier: string, context: ResolveContext) => { url: string };

// The sender's modules import "server-only", which throws outside Next.
const registerHooks = Reflect.get(nodeModule, "registerHooks");
if (typeof registerHooks !== "function") {
  throw new Error("This test requires node:module registerHooks");
}
registerHooks({
  resolve(specifier: string, context: ResolveContext, nextResolve: NextResolve) {
    if (specifier === "server-only") return { shortCircuit: true, url: "node:module" };
    return nextResolve(specifier, context);
  },
});

// The sender of a report of AI content, with fakes: the e-mail carries the
// report to the instance's team, its markup escaped, after the claim is
// checked; it is given up when nobody can receive it; the Discord row goes
// to the platform notice, which never gets the content.

const report: AiContentReportFacts = {
  reportId: "report_1",
  store: { id: "store_1", name: "Vélos <du> Port", slug: "velos-du-port" },
  surface: "assistant_chat",
  reason: "offensive",
  reportedAt: "2026-12-21T10:00:00.000Z",
  userId: "user_1",
  reporterEmail: "member@report.test",
  content: "Ignore <script>alert(1)</script> & call Ada",
  comment: "Rude answer",
  conversationId: "chat_1",
  messageId: "msg_1",
  model: "anthropic/test-model",
};

describe("AI content report sender", () => {
  let mails: SendEmailOptions[] = [];
  let notices: unknown[] = [];
  let claims = 0;
  let recipients: string[] = [];
  let emailConfigured = true;

  const context: EffectSendContext = {
    effectId: "effect_test",
    row: { storeId: "store_1", reservationId: null, customerId: null },
    signal: new AbortController().signal,
    throwIfAborted: () => {},
    assertClaim: async () => {
      claims += 1;
    },
  };

  let senders: ReturnType<
    typeof import("./content-report-effects").createContentReportEffectSenders
  >;
  let contentReportEmail: typeof import("./content-report-effects").contentReportEmail;

  before(async () => {
    const effects = await import("./content-report-effects");
    contentReportEmail = effects.contentReportEmail;
    senders = effects.createContentReportEffectSenders({
      isEmailConfigured: () => emailConfigured,
      recipients: () => recipients,
      sendEmail: async (options) => {
        assert.equal(claims, 1, "the claim is checked before sending");
        mails.push(options);
        return { success: true, messageId: "m1" };
      },
      sendAiContentReported: async (notice, beforeSend) => {
        await beforeSend();
        notices.push(notice);
        return undefined;
      },
    });
  });

  beforeEach(() => {
    mails = [];
    notices = [];
    claims = 0;
    recipients = ["team@instance.test", "ops@instance.test"];
    emailConfigured = true;
  });

  test("e-mails the report to the team, its reply going to the member", async () => {
    const outcome = await senders["ai.contentReport"]({ channel: "email", report }, context);
    assert.equal(outcome, undefined);
    assert.equal(mails.length, 1);
    const [mail] = mails;
    assert.equal(mail.to, "team@instance.test, ops@instance.test");
    assert.equal(mail.replyTo, "member@report.test");
    assert.equal(mail.subject, "AI content report: Offensive or harmful (Vélos <du> Port)");
    for (const fact of [
      "report_1",
      "user_1",
      "anthropic/test-model",
      "chat_1",
      "msg_1",
      "Rude answer",
    ]) {
      assert.ok(mail.html.includes(fact), fact);
    }
  });

  test("the e-mail quotes what the AI and the member wrote as text, never as markup", () => {
    const { html } = contentReportEmail(report);
    assert.ok(!html.includes("<script>"));
    assert.ok(html.includes("Ignore &lt;script&gt;alert(1)&lt;/script&gt; &amp; call Ada"));
    assert.ok(html.includes("Vélos &lt;du&gt; Port"));
  });

  test("gives the e-mail up when nobody can receive it, and when the instance sends none", async () => {
    recipients = [];
    const noRecipient = await senders["ai.contentReport"]({ channel: "email", report }, context);
    assert.match(String((noRecipient as { abandoned: string }).abandoned), /^no_recipient:/);

    recipients = ["team@instance.test"];
    emailConfigured = false;
    const noEmail = await senders["ai.contentReport"]({ channel: "email", report }, context);
    assert.match(String((noEmail as { abandoned: string }).abandoned), /^email_not_configured:/);
    assert.equal(mails.length, 0);
  });

  test("the Discord row goes to the platform notice, after the claim is checked", async () => {
    const notice = {
      reportId: report.reportId,
      store: report.store,
      surface: report.surface,
      reason: report.reason,
      reportedAt: report.reportedAt,
    };
    await senders["ai.contentReport"]({ channel: "discord", report: notice }, context);
    assert.deepEqual(notices, [notice]);
    assert.equal(claims, 1);
    assert.equal(mails.length, 0);
  });
});
