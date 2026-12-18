"use client";

import Link from "next/link";

import { ArrowRightIcon } from "@louez/ui/icons";

import { ConnectAgentDevelopersHeading } from "./connect-agent-developers-heading";
import { MCP_DEVELOPERS_HREF } from "./util.assistant-links";

/** On the MCP page, the same tile as a link to the developers' sub-page. */
export const ConnectAgentDevelopersLink = () => (
  <Link
    href={MCP_DEVELOPERS_HREF}
    className="bg-card shadow-hairline hover:bg-accent/60 focus-visible:ring-ring flex items-center gap-l corner-s p-m pe-l outline-none transition-colors focus-visible:ring-2"
    data-agent-developers
  >
    <ConnectAgentDevelopersHeading />
    <ArrowRightIcon aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
  </Link>
);
