// The name each assistant gives the connector, the same in every language.
export const CONNECTOR_NAME = "Louez";

/** Claude.ai's "Add custom connector" form, filled with Louez's name and address. */
export const claudeConnectorLink = (mcpUrl: string) => {
  const url = new URL("https://claude.ai/customize/connectors");
  url.searchParams.set("modal", "add-custom-connector");
  url.searchParams.set("connectorName", CONNECTOR_NAME);
  url.searchParams.set("connectorUrl", mcpUrl);
  return url.toString();
};

/**
 * The help page on louez.io that connects each assistant, opened at its section
 * for developers (the MCP server, Claude Code, code editors, API keys). The site
 * speaks French and English: every other language reads the English page.
 */
export const assistantsHelpUrl = (locale: string) =>
  locale === "fr"
    ? "https://louez.io/fr/aide/assistants-ia#other-tools-title"
    : "https://louez.io/en/help/ai-assistants#other-tools-title";
