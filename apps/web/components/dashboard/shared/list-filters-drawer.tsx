"use client";

import type { ReactNode } from "react";

import { SlidersHorizontal } from "lucide-react";

import {
  Badge,
  Button,
  Drawer,
  DrawerClose,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  DrawerTrigger,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { ACTIVE_FILTER_CONTROL } from "./filter-states";

/**
 * A list's phone bar keeps the search and this one trigger: every filter the
 * computer shows inline sits in a bottom sheet behind it, in the same order.
 * Choices apply at once, like the controls they stand for; the trigger wears
 * how many of them narrow the list.
 */
export const ListFiltersDrawer = ({
  label,
  activeCount,
  canReset = activeCount > 0,
  onReset,
  resetLabel,
  applyLabel,
  children,
}: {
  /** The trigger's and the sheet's name (« Filtres »). */
  label: string;
  activeCount: number;
  /** Something narrows the list (the badge may count less: status tabs, search). */
  canReset?: boolean;
  onReset: () => void;
  resetLabel: string;
  applyLabel: string;
  children: ReactNode;
}) => (
  <Drawer position="bottom">
    <DrawerTrigger
      render={
        <Button
          variant="outline"
          className={cn("h-11 shrink-0 px-3", activeCount > 0 && ACTIVE_FILTER_CONTROL)}
        />
      }
    >
      <SlidersHorizontal className="size-4" />
      {label}
      {activeCount > 0 && (
        <Badge variant="secondary" size="sm">
          {activeCount}
        </Badge>
      )}
    </DrawerTrigger>
    <DrawerPopup showCloseButton>
      <DrawerHeader>
        <DrawerTitle>{label}</DrawerTitle>
      </DrawerHeader>
      <DrawerPanel className="space-y-5">{children}</DrawerPanel>
      <DrawerFooter>
        <DrawerClose
          render={
            <Button variant="outline" className="h-11" disabled={!canReset} onClick={onReset} />
          }
        >
          {resetLabel}
        </DrawerClose>
        <DrawerClose render={<Button className="h-11" />}>{applyLabel}</DrawerClose>
      </DrawerFooter>
    </DrawerPopup>
  </Drawer>
);

/** One group of the sheet, under its small heading. */
export const ListFiltersSection = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-2">
    <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{title}</p>
    {children}
  </section>
);
