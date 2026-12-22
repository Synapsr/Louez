import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { afterEach, before, beforeEach, describe, test } from "node:test";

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
  /** Lost after this many checks: the row went to another sender. */
  let claimHeldFor = Infinity;
  /** The e-mail service refuses the next send. */
  let failNextSend: Error | null = null;

  const context: EffectSendContext = {
    effectId: "effect_test",
    row: { storeId: "store_1", reservationId: null, customerId: null },
    signal: new AbortController().signal,
    throwIfAborted: () => {},
    assertClaim: async () => {
      claims += 1;
      if (claims > claimHeldFor) throw new Error("The claim was lost.");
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
      photoUrl: async (key) => `https://louez.test/files/${key}`,
      sendEmail: async (options) => {
        assert.equal(claims, mails.length + 1, "the claim is checked before each e-mail");
        if (failNextSend) {
          const error = failNextSend;
          failNextSend = null;
          throw error;
        }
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
    claimHeldFor = Infinity;
    failNextSend = null;
  });

  test("e-mails the report to each address of the team, its reply going to the member", async () => {
    const outcome = await senders["ai.contentReport"]({ channel: "email", report }, context);
    assert.equal(outcome, undefined);
    assert.deepEqual(
      mails.map((mail) => mail.to),
      ["team@instance.test", "ops@instance.test"],
      "one e-mail per address: the e-mail service checks one recipient",
    );
    assert.equal(claims, 2);
    const [mail] = mails;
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
    const { html } = contentReportEmail(report, null);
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

  test("a photo is linked from its storage key, at the app's absolute address", async () => {
    const key = "store_1/products/job_1-1-bg.webp";
    await senders["ai.contentReport"](
      { channel: "email", report: { ...report, surface: "product_photo", content: key } },
      context,
    );
    const [mail] = mails;
    assert.ok(
      mail.html.includes(
        `<a href="https://louez.test/files/${key}">https://louez.test/files/${key}</a>`,
      ),
    );
    assert.ok(mail.html.includes("AI product photo"));
  });

  test("a member without an address, or with one that is none, gets no reply-to", async () => {
    for (const reporterEmail of [
      null,
      "member@report.test\r\nBcc: everyone@report.test",
      "nobody",
    ]) {
      mails = [];
      claims = 0;
      await senders["ai.contentReport"](
        { channel: "email", report: { ...report, reporterEmail } },
        context,
      );
      assert.equal(mails.length, 2);
      for (const mail of mails) assert.equal(mail.replyTo, undefined, String(reporterEmail));
    }
  });

  test("a store's name on several lines stays on one line of the subject", () => {
    const { subject } = contentReportEmail(
      { ...report, store: { ...report.store, name: "Vélos\r\nBcc: everyone@report.test\nPort" } },
      null,
    );
    assert.equal(
      subject,
      "AI content report: Offensive or harmful (Vélos Bcc: everyone@report.test Port)",
    );
    assert.ok(!/[\r\n]/.test(subject));
  });

  test("a lost claim stops the sender before the next e-mail", async () => {
    claimHeldFor = 0;
    await assert.rejects(
      senders["ai.contentReport"]({ channel: "email", report }, context),
      /The claim was lost/,
    );
    assert.equal(mails.length, 0);

    claims = 0;
    claimHeldFor = 1;
    await assert.rejects(
      senders["ai.contentReport"]({ channel: "email", report }, context),
      /The claim was lost/,
    );
    assert.deepEqual(
      mails.map((mail) => mail.to),
      ["team@instance.test"],
    );
  });

  test("an e-mail the service refused fails the row, for the outbox to retry it", async () => {
    failNextSend = new Error("SMTP 451: try again later");
    await assert.rejects(
      senders["ai.contentReport"]({ channel: "email", report }, context),
      /SMTP 451/,
    );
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

// Who receives the e-mail: Louez's support where Louez hosts the instance,
// PLATFORM_ADMIN_EMAILS elsewhere, read from the raw variable as
// SKIP_ENV_VALIDATION leaves it.
describe("AI content report recipients", () => {
  let contentReportRecipients: typeof import("./content-report-effects").contentReportRecipients;
  const saved = {
    hostedBy: process.env.LOUEZ_HOSTED_BY,
    admins: process.env.PLATFORM_ADMIN_EMAILS,
  };

  before(async () => {
    ({ contentReportRecipients } = await import("./content-report-effects"));
  });

  const restore = (name: string, value: string | undefined) => {
    if (value === undefined) Reflect.deleteProperty(process.env, name);
    else process.env[name] = value;
  };
  afterEach(() => {
    restore("LOUEZ_HOSTED_BY", saved.hostedBy);
    restore("PLATFORM_ADMIN_EMAILS", saved.admins);
  });

  test("an instance Louez hosts sends reports to Louez's support, whoever its admins", () => {
    process.env.LOUEZ_HOSTED_BY = "lumycloud";
    process.env.PLATFORM_ADMIN_EMAILS = "ops@instance.test";
    assert.deepEqual(contentReportRecipients(), ["contact@louez.io"]);
  });

  test("a self-hosted instance sends them to each of its admins, once", () => {
    Reflect.deleteProperty(process.env, "LOUEZ_HOSTED_BY");
    process.env.PLATFORM_ADMIN_EMAILS =
      " Team@Instance.test, ops@instance.test,,team@instance.test, ";
    assert.deepEqual(contentReportRecipients(), ["team@instance.test", "ops@instance.test"]);
  });

  test("blanks and stray commas are nobody: no recipient, the e-mail is given up", () => {
    Reflect.deleteProperty(process.env, "LOUEZ_HOSTED_BY");
    for (const value of ["", " ", ",", " , ,"]) {
      process.env.PLATFORM_ADMIN_EMAILS = value;
      assert.deepEqual(contentReportRecipients(), [], JSON.stringify(value));
    }
    Reflect.deleteProperty(process.env, "PLATFORM_ADMIN_EMAILS");
    assert.deepEqual(contentReportRecipients(), []);
  });
});
