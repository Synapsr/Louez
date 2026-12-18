"use client";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@louez/ui";
import { ChevronDownIcon } from "@louez/ui/icons";

import { ConnectAgentDevelopersHeading } from "./connect-agent-developers-heading";
import { ConnectAgentDevelopersHelp } from "./connect-agent-developers-help";

interface ConnectAgentDevelopersProps {
  /** This instance's MCP address: the commands and install links point at it. */
  mcpUrl: string;
  /** False on an instance without HTTPS: API keys are the only way in. */
  oauthAvailable: boolean;
}

/**
 * In the connect dialog, the technical side folded away under the choice of
 * assistant (as in prod); open from the start on an instance without OAuth,
 * where it is the only way in.
 */
export const ConnectAgentDevelopers = ({
  mcpUrl,
  oauthAvailable,
  defaultOpen = false,
}: ConnectAgentDevelopersProps & { defaultOpen?: boolean }) => (
  <Collapsible
    defaultOpen={defaultOpen}
    className="bg-card shadow-hairline corner-s"
    data-agent-developers
  >
    <CollapsibleTrigger className="group/dev focus-visible:ring-ring flex w-full items-center gap-l corner-s p-m pe-l text-start outline-none focus-visible:ring-2">
      <ConnectAgentDevelopersHeading />
      <ChevronDownIcon
        aria-hidden="true"
        className="text-muted-foreground size-4 shrink-0 transition-transform duration-200 group-data-panel-open/dev:rotate-180 motion-reduce:transition-none"
      />
    </CollapsibleTrigger>
    <CollapsiblePanel className="motion-reduce:transition-none">
      <div className="border-t p-m">
        <ConnectAgentDevelopersHelp mcpUrl={mcpUrl} oauthAvailable={oauthAvailable} />
      </div>
    </CollapsiblePanel>
  </Collapsible>
);
