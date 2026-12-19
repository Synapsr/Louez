"use client";

import type { ReactNode } from "react";

import { useRouter } from "next/navigation";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetPanel,
  SheetTitle,
} from "@louez/ui";

/**
 * One statement in a side drawer over the page that lists it (`?statement=`), so the
 * month opens and closes without leaving the list. The content is drawn on the server
 * (statement-detail.tsx); closing drops the query.
 */
export const StatementSheet = ({
  title,
  description,
  closeHref,
  children,
}: {
  title: string;
  description: string;
  closeHref: string;
  children: ReactNode;
}) => {
  const router = useRouter();
  return (
    <Sheet
      defaultOpen
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
    >
      <SheetContent side="right" variant="inset" className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <SheetPanel className="space-y-xl">{children}</SheetPanel>
      </SheetContent>
    </Sheet>
  );
};
