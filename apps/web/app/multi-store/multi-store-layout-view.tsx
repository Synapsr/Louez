import type { ReactNode } from "react";

/**
 * Same ground as the dashboard: a misty blue page (the sidebar tone) with the
 * content on one floating white surface from `md` (the SidebarInset's radius
 * and shadow). Phones get the plain white surface, as in the dashboard.
 */
export const MultiStoreLayoutView = ({
  header,
  children,
}: {
  header: ReactNode;
  children: ReactNode;
}) => (
  <div className="bg-sidebar flex min-h-screen flex-col md:pb-l">
    {header}
    <main className="bg-background min-w-0 flex-1 md:mx-l md:corner-xl md:shadow-overlay">
      <div className="mx-auto max-w-7xl px-xl py-xl sm:px-xxl md:py-xxl lg:px-[calc(var(--space-xxl)*4/3)]">
        {children}
      </div>
    </main>
  </div>
);
