"use client";

import { useEffect } from "react";

import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";

import { isStaleBuildError, reportIfStaleBuild } from "@/lib/app-version/stale-build";

export default function DashboardError({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry?: () => void;
}) {
  // `reset` only re-renders the segment with the same server payload, so a
  // failed server fetch fails again. `retry` (Next 16.3+) refreshes the route
  // first, which actually re-fetches the data.
  // An action of an older build than the server's (lib/app-version) fails the
  // same way until the page loads the new one: the notice says so, retry reloads.
  const handleRetry = isStaleBuildError(error) ? () => window.location.reload() : (retry ?? reset);

  useEffect(() => {
    console.error("Dashboard error:", error);
    reportIfStaleBuild(error);
  }, [error]);

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center p-xl">
      <QueryErrorState onRetry={handleRetry} className="w-full max-w-md" />
      {process.env.NODE_ENV === "development" && (
        <div className="w-full max-w-md corner-m bg-muted p-l text-body-s font-data text-muted-foreground overflow-auto">
          {error.message}
        </div>
      )}
    </div>
  );
}
