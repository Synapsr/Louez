import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { marked } from "marked";

import { WHATS_NEW_PURCHASE_MARKER, withoutPurchaseLines } from "./whats-new.purchases";

// Inside the Louez app, an announcement's write-up never points to a purchase:
// the lines that do carry a marker and are left out. A browser reads the same
// text as before, the marker being an HTML comment.

const CONTENT = new URL("../content/whats-new/", import.meta.url);
const writeUps = readdirSync(CONTENT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .flatMap((entry) =>
    readdirSync(new URL(`${entry.name}/`, CONTENT))
      .filter((file) => file.endsWith(".md"))
      .map((file) => ({
        name: `${entry.name}/${file}`,
        markdown: readFileSync(new URL(`${entry.name}/${file}`, CONTENT), "utf8"),
      })),
  );

// Words that send the reader to a plan, an upgrade or a top-up, by the
// write-up's language (the others fall back to English).
const PURCHASE_WORDS: Record<string, RegExp> = {
  en: /top[- ]?up|recharge|upgrade|plan that lifts|subscribe|\bbuy\b|purchase/i,
  fr: /rechargez|à la recharge|recharger vos|forfait qui la lève|plan supérieur|passez à|abonnez|achetez/i,
};

test("a marked line is left out, the rest is kept as written", () => {
  const markdown = [
    "Credits pay for the enhancement.",
    `Short on credits? Top them up from the page. ${WHATS_NEW_PURCHASE_MARKER}`,
    "",
    "- Kept",
    `- **Subscription**: the plan that lifts it. ${WHATS_NEW_PURCHASE_MARKER}`,
  ].join("\n");
  assert.equal(
    withoutPurchaseLines(markdown),
    ["Credits pay for the enhancement.", "", "- Kept"].join("\n"),
  );
});

test("a browser reads the marked sentence as part of its paragraph", () => {
  const html = marked.parse(
    `Credits pay for it.\nTop them up from the page. ${WHATS_NEW_PURCHASE_MARKER}`,
    { async: false },
  );
  assert.equal((html.match(/<p>/g) ?? []).length, 1);
  assert.match(html, /Top them up from the page/);
});

test("no write-up points to a purchase once the app left its marked lines out", () => {
  assert.ok(writeUps.length > 0);
  for (const { name, markdown } of writeUps) {
    const words = PURCHASE_WORDS[name.slice(-5, -3)];
    assert.ok(words, `${name}: a language the test reads`);
    for (const line of withoutPurchaseLines(markdown).split("\n")) {
      assert.doesNotMatch(line, words, `${name}: ${line}`);
    }
  }
});
