import assert from "node:assert/strict";
import { test } from "node:test";

import { assistantsHelpUrl, claudeConnectorLink } from "./util.assistant-links";

// An address with characters that must survive encoding: a port, a path, a query.
const MCP_URL = "https://app.louez.test:8443/api/mcp?x=1&y=é";

test("Claude's link opens the custom connector form with Louez's name and address", () => {
  const link = new URL(claudeConnectorLink(MCP_URL));
  assert.equal(link.origin + link.pathname, "https://claude.ai/customize/connectors");
  assert.equal(link.searchParams.get("modal"), "add-custom-connector");
  assert.equal(link.searchParams.get("connectorName"), "Louez");
  assert.equal(link.searchParams.get("connectorUrl"), MCP_URL);
});

test("Claude's link encodes the address, so its query stays inside one parameter", () => {
  const link = claudeConnectorLink(MCP_URL);
  assert.doesNotMatch(link, /[?&]y=/);
  assert.equal([...new URL(link).searchParams.keys()].length, 3);
});

test("the developers' help page is louez.io's, in French for French, in English otherwise", () => {
  assert.equal(
    assistantsHelpUrl("fr"),
    "https://louez.io/fr/aide/assistants-ia#other-tools-title",
  );
  for (const locale of ["en", "de", "ja"]) {
    assert.equal(
      assistantsHelpUrl(locale),
      "https://louez.io/en/help/ai-assistants#other-tools-title",
    );
  }
});
