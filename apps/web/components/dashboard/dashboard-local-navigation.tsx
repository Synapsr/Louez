"use client";

import { createContext, useContext, useMemo, type MouseEvent, type ReactNode } from "react";

import { usePathname, useRouter } from "next/navigation";

/**
 * A dashboard shell mounted outside the app's routes (the public demo, the
 * landing scenes) shows the real sidebar, header and tab bar on a page of its
 * own: it says which dashboard page it shows and takes over every way of
 * leaving it. The real dashboard provides nothing and keeps Next's router.
 */
export type DashboardLocalNavigation = {
  /** The dashboard path the shell shows, `/dashboard/reservations` say. */
  pathname: string;
  /** Sidebar entries that can be opened; the others are shown disabled. All when absent. */
  availableHrefs?: string[];
  /** Any in-app destination: a link followed or a `router.push`. */
  onNavigate: (href: string) => void;
};

const DashboardLocalNavigationContext = createContext<DashboardLocalNavigation | null>(null);

export const useDashboardLocalNavigation = () => useContext(DashboardLocalNavigationContext);

/**
 * The shell's root. A link inside it, menus and sheets included (React events
 * cross portals), is never followed: its address goes to `onNavigate`. A
 * sidebar entry hands over the page it names, not the address it shows; a
 * button inside a link keeps its own action.
 */
export const DashboardLocalNavigationProvider = ({
  value,
  className,
  children,
}: {
  value: DashboardLocalNavigation;
  className?: string;
  children: ReactNode;
}) => {
  const follow = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const anchor = target?.closest("a[href]");
    if (!target || !anchor || event.defaultPrevented) return;
    // A button inside a link card (Accept, Mark picked up…) runs its own action.
    const control = target.closest("button, [role=button], input, select, textarea, label");
    if (control && control !== anchor && anchor.contains(control)) return;
    event.preventDefault();
    if (anchor.getAttribute("aria-disabled") === "true") return;
    const href = anchor.getAttribute("data-navigation-href") ?? anchor.getAttribute("href");
    if (href) value.onNavigate(href);
  };
  return (
    <DashboardLocalNavigationContext value={value}>
      {/* The middle button opens nothing in a new tab: it stays in the shell too. */}
      <div
        className={className}
        onClickCapture={follow}
        onAuxClickCapture={(event) => {
          if (event.button === 1) follow(event);
        }}
      >
        {children}
      </div>
    </DashboardLocalNavigationContext>
  );
};

/** The dashboard page shown: the shell's page, or the address bar's. */
export const useDashboardPathname = () => {
  const local = useDashboardLocalNavigation();
  const pathname = usePathname();
  return local?.pathname ?? pathname;
};

/** Next's router, its `push` and `replace` handed to the shell when there is one. */
export const useDashboardRouter = () => {
  const local = useDashboardLocalNavigation();
  const router = useRouter();
  return useMemo(
    () =>
      local
        ? {
            ...router,
            push: (href: string) => local.onNavigate(href),
            replace: (href: string) => local.onNavigate(href),
          }
        : router,
    [local, router],
  );
};
