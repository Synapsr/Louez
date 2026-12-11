"use client";

import type { ReactNode } from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { PageHeaderTitle } from "@louez/ui/components/page-header";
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
    <div className="space-y-xl sm:space-y-xxl lg:flex lg:h-[calc(100svh-124px)] lg:flex-col lg:gap-xxl lg:space-y-zero">
      {!isRoot && !isSubPage && (
        <Link
          href={SETTINGS_ROOT_HREF}
          className={cn(
            "inline-flex min-h-10 items-center gap-xxs",
            "-ml-s corner-m pr-m",
            "text-body-m font-heavy",
            "text-primary-ink",
            "lg:hidden",
          )}
        >
          <ChevronLeftIcon className="size-5" aria-hidden />
          {title}
        </Link>
      )}

      {/* Below 1024 px a page shows the back link instead: the heading stays
          for screen readers, so every page still opens on its h1. */}
      <PageHeaderTitle size="page" className={cn("shrink-0", !isRoot && "max-lg:sr-only")}>
        {title}
      </PageHeaderTitle>

      <div
        className={cn(
          "flex flex-col gap-xl",
          "sm:gap-xxl",
          "lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[240px_1fr] lg:gap-[calc(var(--space-xxl)*4/3)]",
          "xl:grid-cols-[260px_1fr] xl:gap-[calc(var(--space-xxl)*5/3)]",
        )}
      >
        <div className={cn("min-w-0 lg:min-h-0", !isRoot && "hidden lg:block")}>{nav}</div>
        {/* The negative margin and padding give focus rings and card shadows
            room inside the scroll box. A div, not a second <main>: the
            dashboard's own <main> (SidebarInset) already holds it. */}
        <div
          id="settings-content"
          className={cn(
            "min-w-0 lg:-mx-m lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:px-m lg:pb-xxl lg:[scrollbar-width:thin]",
            isRoot && "hidden lg:block",
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
};
