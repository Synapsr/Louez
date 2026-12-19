"use client";

import { useEffect } from "react";

import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";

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
  const handleRetry = retry ?? reset;

  useEffect(() => {
    console.error("Dashboard error:", error);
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
