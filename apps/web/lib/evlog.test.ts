import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { before, describe, test } from "node:test";
import { pathToFileURL } from "node:url";

// The app's logger writes no secret a URL holds, a handoff's, a partner
// space's or a signing link's, on the console or in its log files: a request
// error on such a URL, and an event that names one, before the server is
// registered included. The logger keeps the output of the process that imports
// it, so each run is a server's process, read once it has ended.

const TSX_LOADER = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
const LOGGER = new URL("./evlog.ts", import.meta.url).href;

const ID = "AbCdEfGhIjKlMnOpQrStU";
const SECRET = "s".repeat(43);
const STATE = "t".repeat(43);
const RETURN_PATH = `/handoffs/return/${ID}/${STATE}`;

// A partner space's secret: its first character p (`%70` once encoded,
// `%2570` twice), then a run of x the output must never hold.
const TOKEN = `p${"x".repeat(42)}`;
const TAIL = TOKEN.slice(1);
const LEAK = "x".repeat(8);
const SPACE_PATH = `/partner/${TOKEN}/notifications`;

const PARTNER_LINES = {
  plainPath: SPACE_PATH,
  encodedPath: `/partner/%70${TAIL}/notifications`,
  doubleEncodedPath: `/partner/%2570${TAIL}`,
  plainUrl: `https://app.louez.test/partner/${TOKEN}?from=mail`,
  encodedUrl: `next=https%3A%2F%2Fapp.louez.test%2Fpartner%2F%70${TAIL}%2Fnotifications`,
  doubleEncodedUrl: `next=https%253A%252F%252Fapp.louez.test%252Fpartner%252F%2570${TAIL}`,
};

// A signing link's token, a 21-character id then its secret: its first
// character k (`%6B` once encoded, `%256B` twice), then a run of z the output
// must never hold.
const SIGNING_TOKEN = `k${"z".repeat(63)}`;
const SIGNING_TAIL = SIGNING_TOKEN.slice(1);
const SIGNING_LEAK = "z".repeat(8);
const SUBMIT_PATH = `/sign/${SIGNING_TOKEN}/submit`;

const SIGNING_LINES = {
  page: `/sign/${SIGNING_TOKEN}?lang=fr`,
  document: `/sign/${SIGNING_TOKEN}/document`,
  submit: SUBMIT_PATH,
  encodedPath: `/sign/%6B${SIGNING_TAIL}/document`,
  doubleEncodedPath: `/sign/%256B${SIGNING_TAIL}/submit`,
  plainUrl: `https://app.louez.test/sign/${SIGNING_TOKEN}`,
  encodedUrl: `next=https%3A%2F%2Fapp.louez.test%2Fsign%2F%6B${SIGNING_TAIL}%2Fsubmit`,
  doubleEncodedUrl: `next=https%253A%252F%252Fapp.louez.test%252Fsign%252F%256B${SIGNING_TAIL}`,
};
const OTHER_PAGES = [
  "/dashboard/visibility/partners/pl_partner_000000001",
  "https://velo.example.test/?partner=camping-les-pins",
  "/api/storefront/partner-consent",
  "/api/reservations/res_000000000000000001/sign",
  "/api/booking/v1/bookings/res_000000000000000001/sign?lang=fr",
  `/handoffs/${ID}/sign-in`,
  "/signup",
  "/dashboard/settings/design/signature",
];
const EMAIL = "camille.martin@example.test";
const MODES = ["production", "development"] as const;

/** What the server logs, from the logger's import to the end of its process. */
const SERVER = `// apps/web is CommonJS: its default export is module.exports.
import evlog from ${JSON.stringify(LOGGER)};

const { log, onRequestError, register } = evlog;
const {
  RETURN_PATH,
  SPACE_PATH,
  PARTNER_LINES,
  SUBMIT_PATH,
  SIGNING_LINES,
  OTHER_PAGES,
  HANDOFF_URL,
  EMAIL,
} = JSON.parse(process.env.LOGGED);

log.info({
  step: "before register",
  path: SPACE_PATH,
  signing: SUBMIT_PATH,
  url: HANDOFF_URL,
});
await register();
await onRequestError(
  Object.assign(new Error("Render failed for " + RETURN_PATH), { digest: "1" }),
  { path: RETURN_PATH, method: "GET", headers: {} },
  { routerKind: "App Router", routePath: "/handoffs/return/[id]/[state]", routeType: "route" },
);
await onRequestError(
  Object.assign(new Error("Route failed for " + SPACE_PATH), { digest: "2" }),
  { path: SPACE_PATH, method: "POST", headers: {} },
  { routerKind: "App Router", routePath: "/partner/[token]/notifications", routeType: "route" },
);
await onRequestError(
  Object.assign(new Error("Submission failed for " + SUBMIT_PATH), { digest: "3" }),
  { path: SUBMIT_PATH, method: "POST", headers: {} },
  { routerKind: "App Router", routePath: "/sign/[token]/submit", routeType: "route" },
);
log.error({ handoff: { url: HANDOFF_URL } });
log.info({ partner: PARTNER_LINES });
log.info({ signing: SIGNING_LINES });
log.info({ pages: OTHER_PAGES });
log.info({ customer: EMAIL });
`;

/** Runs the server in a directory of its own and returns what it wrote. */
function runServer(mode: (typeof MODES)[number]): { console: string; files: string } {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "louez-evlog-")));
  try {
    writeFileSync(join(cwd, "server.mjs"), SERVER);
    const server = spawnSync(process.execPath, ["--import", TSX_LOADER, "server.mjs"], {
      cwd,
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: mode,
        NEXT_RUNTIME: "nodejs",
        LOGGED: JSON.stringify({
          RETURN_PATH,
          SPACE_PATH,
          PARTNER_LINES,
          SUBMIT_PATH,
          SIGNING_LINES,
          OTHER_PAGES,
          HANDOFF_URL: `https://app.louez.test/handoffs/${ID}${SECRET}`,
          EMAIL,
        }),
      },
    });
    assert.equal(server.status, 0, server.stderr);
    const logs = join(cwd, ".evlog", "logs");
    const files = readdirSync(logs).map((name) => readFileSync(join(logs, name), "utf8"));
    return { console: server.stdout + server.stderr, files: files.join("") };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

for (const mode of MODES) {
  describe(`the logger of a ${mode} server`, () => {
    let output: ReturnType<typeof runServer>;
    before(() => {
      output = runServer(mode);
    });

    for (const where of ["console", "files"] as const) {
      test(`${where}: no handoff secret, in a request error or an event`, () => {
        const text = output[where];
        assert.match(text, /Render failed/, "the error is written");
        assert.ok(text.includes(`/handoffs/return/${ID}/[redacted]`), text);
        assert.ok(text.includes(`https://app.louez.test/handoffs/${ID}[redacted]`), text);
        assert.ok(!text.includes(STATE), text);
        assert.ok(!text.includes(SECRET), text);
      });

      test(`${where}: no partner space's secret, plain or encoded, in a path or a URL`, () => {
        const text = output[where];
        assert.match(text, /Route failed/, "the error is written");
        assert.ok(!text.includes(LEAK), text);
        for (const kept of [
          "/partner/[redacted]/notifications",
          "https://app.louez.test/partner/[redacted]?from=mail",
          "%2Fpartner%2F[redacted]%2Fnotifications",
          "%252Fpartner%252F[redacted]",
        ]) {
          assert.ok(text.includes(kept), `${kept} in ${text}`);
        }
      });

      test(`${where}: no signing link's token, on its page, its document or its submission`, () => {
        const text = output[where];
        assert.match(text, /Submission failed/, "the error is written");
        assert.ok(!text.includes(SIGNING_LEAK), text);
        for (const kept of [
          "/sign/[redacted]?lang=fr",
          "/sign/[redacted]/document",
          "/sign/[redacted]/submit",
          "https://app.louez.test/sign/[redacted]",
          "%2Fsign%2F[redacted]%2Fsubmit",
          "%252Fsign%252F[redacted]",
        ]) {
          assert.ok(text.includes(kept), `${kept} in ${text}`);
        }
      });

      test(`${where}: the pages that only name a partner or a signature as they are`, () => {
        for (const page of OTHER_PAGES) {
          assert.ok(output[where].includes(page), `${page} in ${output[where]}`);
        }
      });

      test(`${where}: personal data masked in production only`, () => {
        assert.equal(output[where].includes(EMAIL), mode === "development", output[where]);
      });
    }

    test("console: the events logged before the server is registered", () => {
      // The tests above read their secrets with the rest of the output.
      assert.match(output.console, /before register/);
    });
  });
}
