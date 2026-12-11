"use client";

import type { ReactNode } from "react";

import { ChevronDown } from "lucide-react";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@louez/ui";

interface CustomerFieldAdvancedGroupProps {
  title: string;
  children: ReactNode;
}

/**
 * "Options avancées": a `PanelGroup` that starts folded, since these switches
 * are set once, if ever. Folded content stays mounted.
 */
export const CustomerFieldAdvancedGroup = ({
  title,
  children,
}: CustomerFieldAdvancedGroupProps) => (
  <Collapsible
    render={<section />}
    className="py-xxl first:pt-zero last:pb-zero"
    data-slot="panel-group"
  >
    <h2 className="text-body-l font-heavy">
      <CollapsibleTrigger className="group -my-xs flex w-full items-center justify-between gap-l corner-s py-xs text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="truncate">{title}</span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 -rotate-90 text-muted-foreground transition-transform duration-200 group-hover:text-foreground group-data-panel-open:rotate-0 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
    </h2>
    <CollapsiblePanel
      keepMounted
      className="-mx-xs -mb-xs px-xs pb-xs motion-reduce:transition-none"
    >
      <div className="flex flex-col gap-xl pt-xl">{children}</div>
    </CollapsiblePanel>
  </Collapsible>
);
