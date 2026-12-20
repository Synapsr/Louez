import type { ReactNode } from "react";
import Link from "next/link";
import { LogoIcon, Separator, SidebarInset } from "@louez/ui";
export const DashboardContentFrame = ({
  mobileTrigger,
  trigger,
  breadcrumbs,
  actions,
  bottomBar,
  children,
}: {
  mobileTrigger?: ReactNode;
  trigger: ReactNode;
  breadcrumbs: ReactNode;
  actions?: ReactNode;
  /** The phone's tab bar, floating over the bottom of the scroll area. */
  bottomBar?: ReactNode;
  children: ReactNode;
}) => {
  return (
    <SidebarInset className="min-h-0 min-w-0 overflow-clip">
      {/* The sheet's own top: white like the page, a hairline under it, no
          frosted glass (the page scrolls below it, never under it). A
          container: the search field shows by the room the header has, which
          the sidebar and the assistant panel change at any screen width. */}
      <header
        // The app pads it by its status bar (app/styles/native-app.css).
        data-dashboard-header
        className="@container/header bg-background z-30 flex h-14 shrink-0 items-center gap-m edge-b-s pr-xl pl-s max-md:sticky max-md:top-0"
      >
        <div className="flex min-w-0 flex-1 items-center gap-m">
          {/* On phones the tab bar's "Menu" opens the sidebar instead. */}
          <div data-desktop-nav className="hidden shrink-0 items-center gap-m md:flex">
            {trigger}
            <Separator orientation="vertical" className="h-4 shrink-0" />
          </div>
          {/* Phones have no sidebar to carry the brand: the monogram leads the
              breadcrumb instead, and like the sidebar logo it goes home. */}
          {mobileTrigger ?? (
            <Link
              data-phone-nav
              href="/dashboard"
              aria-label="Louez"
              className="focus-visible:ring-ring/40 shrink-0 corner-m outline-hidden focus-visible:ring-[3px] md:hidden"
            >
              <LogoIcon size={26} className="size-[26px]" />
            </Link>
          )}
          {breadcrumbs}
        </div>
        {actions}
      </header>
      {/* One gutter at every width, the header's own, above the page as beside
          it: the page's right edge meets the header's buttons. A page that
          bleeds to the edges (a sticky bar, a full-height tool) takes it back
          with `-mx-(--dashboard-gutter)` and `-mt-(--dashboard-gutter)`.
          The scroll area from `md` up; on a phone the document scrolls (the
          header sticks, the tab bar is fixed), see the dashboard layout. */}
      <div
        data-dashboard-content
        className="min-h-0 flex-1 overflow-x-clip px-(--dashboard-gutter) [--dashboard-gutter:var(--space-xl)] md:overflow-y-auto md:overscroll-contain"
      >
        {/* On phones the tab bar floats over the bottom: leave room to scroll past it. */}
        <div className="min-h-full pt-(--dashboard-gutter) pb-m max-md:pb-[calc(var(--dashboard-tabbar-h,0px)+--spacing(2))] md:pb-xxl">
          {children}
        </div>
      </div>
      {bottomBar}
    </SidebarInset>
  );
};
