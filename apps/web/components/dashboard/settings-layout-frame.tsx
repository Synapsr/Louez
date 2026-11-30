"use client";

import type { ReactNode } from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ChevronLeftIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { SETTINGS_ROOT_HREF } from "./settings-navigation.constants";

type SettingsLayoutFrameProps = {
  children: ReactNode;
  nav: ReactNode;
  title: string;
};

/**
 * Below 1024 px the settings work like the iPhone's: the root shows only the
 * list of settings pages, a page shows only its content under a back link to
 * that list (a sub-page keeps only its own back link to its parent). From 1024 px the list sits beside the content, as a contents.
 */
export const SettingsLayoutFrame = ({ children, nav, title }: SettingsLayoutFrameProps) => {
  const pathname = usePathname();
  const isRoot = pathname === SETTINGS_ROOT_HREF;
  // A page below another one (an integration, a statement) shows its own back
  // link to its parent; a second one to the list above it would read as clutter.
  const isSubPage = pathname.slice(SETTINGS_ROOT_HREF.length).split("/").filter(Boolean).length > 1;

  return (
    // From 1024 px the frame fills the visible height (the dashboard scroll area,
    // 76px short of the screen, less its 48px of vertical padding): the title
    // stays put and the menu and the page each scroll on their own.
    <div className="space-y-4 sm:space-y-6 lg:flex lg:h-[calc(100svh-124px)] lg:flex-col lg:gap-6 lg:space-y-0">
      {!isRoot && !isSubPage && (
        <Link
          href={SETTINGS_ROOT_HREF}
          className="text-primary-ink -ml-1.5 inline-flex min-h-10 items-center gap-0.5 rounded-lg pr-2 text-[15px] font-semibold lg:hidden"
        >
          <ChevronLeftIcon className="size-5" aria-hidden />
          {title}
        </Link>
      )}

      {/* Below 1024 px a page shows the back link instead: the heading stays
          for screen readers, so every page still opens on its h1. */}
      <h1
        className={cn(
          "shrink-0 text-2xl font-extrabold tracking-tight sm:text-[26px]",
          !isRoot && "max-lg:sr-only",
        )}
      >
        {title}
      </h1>

      <div className="flex flex-col gap-4 sm:gap-6 lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[240px_1fr] lg:gap-8 xl:grid-cols-[260px_1fr] xl:gap-10">
        <div className={cn("min-w-0 lg:min-h-0", !isRoot && "hidden lg:block")}>{nav}</div>
        {/* The negative margin and padding give focus rings and card shadows
            room inside the scroll box. A div, not a second <main>: the
            dashboard's own <main> (SidebarInset) already holds it. */}
        <div
          id="settings-content"
          className={cn(
            "min-w-0 lg:-mx-2 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:px-2 lg:pb-6 lg:[scrollbar-width:thin]",
            isRoot && "hidden lg:block",
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
};
