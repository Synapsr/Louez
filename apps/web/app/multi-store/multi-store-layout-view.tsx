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
  <div className="bg-sidebar flex min-h-screen flex-col md:pb-2.5">
    {header}
    <main className="bg-background min-w-0 flex-1 md:mx-2.5 md:rounded-[20px] md:shadow-overlay">
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 md:py-6 lg:px-8">{children}</div>
    </main>
  </div>
);
