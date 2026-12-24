import assert from "node:assert/strict";
import { test } from "node:test";

// The app's logger prints no secret a URL holds, a handoff's, a partner
// space's or a signing link's: a request error on such a URL and an event that
// names one, as the server writes them to stdout and stderr (the console line
// comes before any drain).

const ID = "AbCdEfGhIjKlMnOpQrStU";
const SECRET = "s".repeat(43);
const STATE = "t".repeat(43);

async function captureOutput(run: () => void | Promise<void>): Promise<string> {
  const written: string[] = [];
  const original = { out: process.stdout.write, err: process.stderr.write };
  const capture = (chunk: string | Uint8Array) => {
    written.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
    return true;
  };
  process.stdout.write = capture;
  process.stderr.write = capture;
  try {
    await run();
  } finally {
    process.stdout.write = original.out;
    process.stderr.write = original.err;
  }
  return written.join("");
}

test("the logger prints no handoff secret, in a request error or an event", async () => {
  const evlog = await import("./evlog");
  evlog.register();
  const returnPath = `/handoffs/return/${ID}/${STATE}`;

  const output = await captureOutput(() => {
    evlog.onRequestError(
      Object.assign(new Error(`Render failed for ${returnPath}`), { digest: "1" }),
      { path: returnPath, method: "GET", headers: {} },
      {
        routerKind: "App Router",
        routePath: "/handoffs/return/[id]/[state]",
        routeType: "route",
        renderSource: "react-server-components",
      },
    );
    evlog.log.error({ handoff: { url: `https://app.louez.test/handoffs/${ID}${SECRET}` } });
  });

  assert.match(output, /Render failed/, "the error is printed");
  assert.ok(output.includes(ID), "the id stays");
  assert.ok(!output.includes(STATE), output);
  assert.ok(!output.includes(SECRET), output);
});

// A partner space's secret: its first character p (`%70` once encoded,
// `%2570` twice), then a run of x the output must never hold.
const TOKEN = `p${"x".repeat(42)}`;
const TAIL = TOKEN.slice(1);
const LEAK = "x".repeat(8);

test("the logger prints no partner space's secret, plain or encoded, in a path or a URL", async () => {
  const evlog = await import("./evlog");
  evlog.register();
  const spacePath = `/partner/${TOKEN}/notifications`;
  const lines = {
    plainPath: `/partner/${TOKEN}/notifications`,
    encodedPath: `/partner/%70${TAIL}/notifications`,
    doubleEncodedPath: `/partner/%2570${TAIL}`,
    plainUrl: `https://app.louez.test/partner/${TOKEN}?from=mail`,
    encodedUrl: `next=https%3A%2F%2Fapp.louez.test%2Fpartner%2F%70${TAIL}%2Fnotifications`,
    doubleEncodedUrl: `next=https%253A%252F%252Fapp.louez.test%252Fpartner%252F%2570${TAIL}`,
  };

  const output = await captureOutput(() => {
    evlog.onRequestError(
      Object.assign(new Error(`Route failed for ${spacePath}`), { digest: "2" }),
      { path: spacePath, method: "POST", headers: {} },
      {
        routerKind: "App Router",
        routePath: "/partner/[token]/notifications",
        routeType: "route",
        renderSource: "react-server-components",
      },
    );
    evlog.log.info({ partner: lines });
  });

  assert.match(output, /Route failed/, "the error is printed");
  assert.ok(!output.includes(LEAK), output);
  for (const kept of [
    "/partner/[redacted]/notifications",
    "https://app.louez.test/partner/[redacted]?from=mail",
    "%2Fpartner%2F[redacted]%2Fnotifications",
    "%252Fpartner%252F[redacted]",
  ]) {
    assert.ok(output.includes(kept), `${kept} in ${output}`);
  }
});

test("the logger leaves other partner pages and links as they are", async () => {
  const evlog = await import("./evlog");
  evlog.register();
  const kept = [
    "/dashboard/visibility/partners/pl_partner_000000001",
    "https://velo.louez.io/?partner=camping-les-pins",
    "/api/storefront/partner-consent",
  ];
  const output = await captureOutput(() => {
    evlog.log.info({ pages: kept });
  });
  for (const text of kept) assert.ok(output.includes(text), `${text} in ${output}`);
  assert.ok(!output.includes("[redacted]"), output);
});

// A signing link's token, a 21-character id then its secret: its first
// character k (`%6B` once encoded, `%256B` twice), then a run of z the output
// must never hold.
const SIGNING_TOKEN = `k${"z".repeat(63)}`;
const SIGNING_TAIL = SIGNING_TOKEN.slice(1);
const SIGNING_LEAK = "z".repeat(8);

test("the logger prints no signing link's token, on its page, its document or its submission", async () => {
  const evlog = await import("./evlog");
  evlog.register();
  const submitPath = `/sign/${SIGNING_TOKEN}/submit`;
  const lines = {
    page: `/sign/${SIGNING_TOKEN}?lang=fr`,
    document: `/sign/${SIGNING_TOKEN}/document`,
    submit: submitPath,
    encodedPath: `/sign/%6B${SIGNING_TAIL}/document`,
    doubleEncodedPath: `/sign/%256B${SIGNING_TAIL}/submit`,
    plainUrl: `https://app.louez.test/sign/${SIGNING_TOKEN}`,
    encodedUrl: `next=https%3A%2F%2Fapp.louez.test%2Fsign%2F%6B${SIGNING_TAIL}%2Fsubmit`,
    doubleEncodedUrl: `next=https%253A%252F%252Fapp.louez.test%252Fsign%252F%256B${SIGNING_TAIL}`,
  };

  const output = await captureOutput(() => {
    evlog.onRequestError(
      Object.assign(new Error(`Route failed for ${submitPath}`), { digest: "3" }),
      { path: submitPath, method: "POST", headers: {} },
      {
        routerKind: "App Router",
        routePath: "/sign/[token]/submit",
        routeType: "route",
        renderSource: "react-server-components",
      },
    );
    evlog.log.info({ signing: lines });
  });

  assert.match(output, /Route failed/, "the error is printed");
  assert.ok(!output.includes(SIGNING_LEAK), output);
  for (const kept of [
    "/sign/[redacted]?lang=fr",
    "/sign/[redacted]/document",
    "/sign/[redacted]/submit",
    "https://app.louez.test/sign/[redacted]",
    "%2Fsign%2F[redacted]%2Fsubmit",
    "%252Fsign%252F[redacted]",
  ]) {
    assert.ok(output.includes(kept), `${kept} in ${output}`);
  }
});

test("the logger leaves the pages whose path only names a signature as they are", async () => {
  const evlog = await import("./evlog");
  evlog.register();
  const kept = [
    "/api/reservations/res_000000000000000001/sign",
    "/api/booking/v1/bookings/res_000000000000000001/sign?lang=fr",
    `/handoffs/${ID}/sign-in`,
    "/signup",
    "/dashboard/settings/design/signature",
  ];
  const output = await captureOutput(() => {
    evlog.log.info({ pages: kept });
  });
  for (const text of kept) assert.ok(output.includes(text), `${text} in ${output}`);
  assert.ok(!output.includes("[redacted]"), output);
});
