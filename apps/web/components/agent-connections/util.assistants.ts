import type { ComponentType, SVGProps } from "react";

import { ChatGptIcon, ClaudeIcon, GrokIcon, LeChatIcon } from "@louez/ui/icons";

import { claudeConnectorLink } from "./util.assistant-links";

export type AssistantKey = "claude" | "chatgpt" | "grok" | "mistral";

export interface Assistant {
  key: AssistantKey;
  /** The brand name, the same in every language. */
  name: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** Opens the assistant with Louez filled in; without it, the user pastes the address. */
  addLink?: (mcpUrl: string) => string;
  /** The assistant's page the first step opens, when it has one. */
  startUrl?: string;
  /**
   * Louez's plugin in the assistant's directory. It connects to Louez's own
   * server (`PRODUCTION_MCP_URL`): any other instance keeps the manual steps.
   */
  pluginUrl?: string;
  /** False when the steps need no note under them (who may add it, what it can't do). */
  hasNote?: boolean;
}

/** The server Louez's published plugins connect to. */
export const PRODUCTION_MCP_URL = "https://app.louez.io/api/mcp";

/**
 * The plugin to install, when the assistant has one for this instance's
 * server: only Louez's own. Anywhere else (another instance, local
 * development) the plugin would reach the production server, so the manual
 * steps with this instance's address are the way.
 */
export const assistantPluginUrl = (assistant: Assistant, mcpUrl: string) =>
  mcpUrl === PRODUCTION_MCP_URL ? assistant.pluginUrl : undefined;

/** The assistants that can connect to Louez, in the order they are offered. */
export const ASSISTANTS: readonly Assistant[] = [
  {
    key: "claude",
    name: "Claude",
    Icon: ClaudeIcon,
    addLink: claudeConnectorLink,
    pluginUrl: "https://claude.ai/plugins/id/plugin_015nUGeVX8Xp8B9VPQtGnF5N",
    // Where it works and who adds it go without saying for Claude.
    hasNote: false,
  },
  {
    key: "chatgpt",
    name: "ChatGPT",
    Icon: ChatGptIcon,
    startUrl: "https://chatgpt.com/plugins",
    pluginUrl: "https://chatgpt.com/plugins/plugin_asdk_app_6af325c2f78c81918a01f29d7d928169",
  },
  { key: "grok", name: "Grok", Icon: GrokIcon, startUrl: "https://grok.com/connectors" },
  // Le Chat is called Vibe since August 2026.
  { key: "mistral", name: "Mistral Vibe", Icon: LeChatIcon, startUrl: "https://chat.mistral.ai" },
];
