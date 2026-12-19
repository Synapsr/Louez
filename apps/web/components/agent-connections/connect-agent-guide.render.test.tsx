import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

import messages from "@/messages/fr.json";

import { ConnectAgentAssistant } from "./connect-agent-assistant";
import { ConnectAgentDevelopers } from "./connect-agent-developers";
import { ConnectAgentGuide } from "./connect-agent-guide";
import { ASSISTANTS, type AssistantKey, PRODUCTION_MCP_URL } from "./util.assistants";

// tsx loads the shared UI package through CommonJS with the classic JSX runtime.
Object.assign(globalThis, { React });

// The connect guide, as the dialog shows it, in two steps: pick the assistant,
// then that assistant's steps alone. Developers get one line to the documentation.
// Without a DOM, clicks can't run here: each step is rendered as the guide
// shows it, the first by the guide itself, the second by its component.

const MCP_URL = "https://app.louez.test/api/mcp";

const withIntl = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="fr" timeZone="Europe/Paris" messages={messages}>
      {node}
    </NextIntlClientProvider>,
  );

const renderGuide = (oauthAvailable = true) =>
  withIntl(<ConnectAgentGuide mcpUrl={MCP_URL} oauthAvailable={oauthAvailable} />);

/** The second step, as the guide shows it once the user chose `key`. */
const renderStep = (key: AssistantKey, mcpUrl = MCP_URL) => {
  const assistant = ASSISTANTS.find((candidate) => candidate.key === key);
  assert.ok(assistant, `no assistant ${key}`);
  return withIntl(
    <ConnectAgentAssistant assistant={assistant} mcpUrl={mcpUrl} onBack={() => {}} />,
  );
};

test("the first step offers the four assistants, one button each, and nothing else", () => {
  const html = renderGuide();
  assert.match(html, />Quel assistant utilisez-vous \?</);
  for (const [key, name] of [
    ["claude", "Claude"],
    ["chatgpt", "ChatGPT"],
    ["grok", "Grok"],
    ["mistral", "Mistral Vibe"],
  ]) {
    assert.match(html, new RegExp(`<button [^>]*data-assistant="${key}"[^>]*>.*?${name}</span>`));
  }
  assert.doesNotMatch(html, /<ol/);
  assert.doesNotMatch(html, /Ajouter à Claude/);
  assert.doesNotMatch(html, new RegExp(`value="${MCP_URL}"`));
});

test("the first step keeps the logos out of the buttons' names", () => {
  const tiles = renderGuide().match(/<button [^>]*data-assistant=.*?<\/button>/g);
  assert.ok(tiles);
  assert.equal(tiles.length, 4);
  for (const tile of tiles) assert.match(tile, /<svg [^>]*aria-hidden="true"/);
});

test("the plain copy holds no jargon: developers get their own folded panel", () => {
  const html = renderGuide();
  const start = html.indexOf("data-agent-developers");
  const panel = start === -1 ? undefined : html.slice(html.lastIndexOf("<div", start));
  assert.ok(panel, "no developers' panel");
  assert.match(panel, />Pour les développeurs</);
  // The jargon stays in the developers' panel.
  assert.doesNotMatch(html.replace(panel, ""), /MCP|OAuth|Bearer|claude mcp add/);
});

test("choosing Claude shows the button that opens Claude with Louez filled in, in a new tab", () => {
  const html = renderStep("claude");
  const link = /<a [^>]*>(?:<[^>]*>)*Ajouter à Claude.*?<\/a>/.exec(html)?.[0];
  assert.ok(link, "no Add to Claude link");
  assert.match(
    link,
    /href="https:\/\/claude\.ai\/customize\/connectors\?modal=add-custom-connector&amp;connectorName=Louez&amp;connectorUrl=https%3A%2F%2Fapp\.louez\.test%2Fapi%2Fmcp"/,
  );
  assert.match(link, /target="_blank"/);
  assert.match(link, /rel="noopener noreferrer"/);
  // Claude takes the address from the link: no field to copy it from.
  assert.doesNotMatch(html, new RegExp(`value="${MCP_URL}"`));
  assert.equal(html.match(/<li /g)?.length, 3);
  // Claude's steps need no note.
  assert.doesNotMatch(html, /role="status"/);
});

test("choosing ChatGPT shows the address to copy, then its steps with their link", () => {
  const html = renderStep("chatgpt");
  assert.match(html, />Adresse de connexion</);
  assert.equal(html.split(`value="${MCP_URL}"`).length - 1, 1);
  assert.match(html, /aria-label="Copier"/);
  assert.match(html, /href="https:\/\/chatgpt\.com\/plugins"/);
  assert.doesNotMatch(html, /Ajouter à/);
  assert.ok(html.indexOf(MCP_URL) < html.indexOf("<ol"), "the address comes before the steps");
});

test("the second step names the chosen assistant and offers to go back to the first", () => {
  for (const { key, name } of ASSISTANTS) {
    const html = renderStep(key);
    assert.match(html, new RegExp(`<h3 tabindex="-1"[^>]*>${name}</h3>`));
    assert.match(html, /<button [^>]*>.*?Changer d’assistant/);
    assert.doesNotMatch(html, /Pour les développeurs/);
  }
});

test("without OAuth, the guide says so, skips the choice and explains API keys", () => {
  const html = renderGuide(false);
  assert.match(html, /HTTPS/);
  assert.doesNotMatch(html, /data-assistant=/);
  assert.doesNotMatch(html, /Quel assistant utilisez-vous/);
  assert.equal(html.split(`value="${MCP_URL}"`).length - 1, 1);
  assert.match(html, /Authorization: Bearer/);
  assert.match(html, /href="\/dashboard\/settings\/integrations\/mcp\/developers#api-keys"/);
});

test("the developers' panel holds this instance's tools, then the documentation in a new tab", () => {
  const html = withIntl(<ConnectAgentDevelopers mcpUrl={MCP_URL} oauthAvailable defaultOpen />);
  assert.match(html, />Pour les développeurs</);
  assert.match(html, new RegExp(`value="claude mcp add --transport http louez ${MCP_URL}"`));
  assert.match(html, /href="cursor:\/\/anysphere\.cursor-deeplink\/mcp\/install\?/);
  assert.match(html, /href="vscode:mcp\/install\?/);
  assert.match(html, /href="\/dashboard\/settings\/integrations\/mcp\/developers#api-keys"/);
  assert.match(
    html,
    /href="https:\/\/louez\.io\/fr\/aide\/assistants-ia#other-tools-title"[^>]*target="_blank"/,
  );
});

test("without OAuth, the developers' panel keeps to API keys: no command, no install link", () => {
  const html = withIntl(
    <ConnectAgentDevelopers mcpUrl={MCP_URL} oauthAvailable={false} defaultOpen />,
  );
  assert.match(html, /Authorization: Bearer/);
  assert.doesNotMatch(html, /claude mcp add|cursor:|vscode:/);
});

test("on Louez's own server, Claude and ChatGPT add Louez through their plugin", () => {
  for (const [key, href] of [
    ["claude", "https://claude.ai/plugins/id/plugin_015nUGeVX8Xp8B9VPQtGnF5N"],
    ["chatgpt", "https://chatgpt.com/plugins/plugin_asdk_app_6af325c2f78c81918a01f29d7d928169"],
  ] as const) {
    const html = renderStep(key, PRODUCTION_MCP_URL);
    assert.match(html, new RegExp(`<a [^>]*href="${href}"[^>]*target="_blank"`));
    assert.match(html, /la fiche du plugin Louez/);
    // The way without the plugin follows, under its own title.
    assert.match(html, /data-assistant-manual/);
    assert.match(html, />Sans le plugin</);
  }
  // Without the plugin: Claude's form filled in, ChatGPT's address to paste.
  assert.match(
    renderStep("claude", PRODUCTION_MCP_URL),
    /href="https:\/\/claude\.ai\/customize\/connectors\?/,
  );
  assert.match(
    renderStep("chatgpt", PRODUCTION_MCP_URL),
    new RegExp(`value="${PRODUCTION_MCP_URL}"`),
  );
});

test("on another server, the steps are the manual ones alone, with no plugin", () => {
  const html = renderStep("chatgpt");
  assert.doesNotMatch(html, /plugin_asdk/);
  assert.doesNotMatch(html, /data-assistant-manual/);
  assert.match(html, new RegExp(`value="${MCP_URL}"`));
});
