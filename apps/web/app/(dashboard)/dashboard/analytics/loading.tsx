import { SalesAnalyticsSkeleton } from "./sales/sales-analytics-skeleton";

/**
 * Under the analytics header (title and period stay put, they belong to the
 * layout) while sales opens, or the section's root on its way there; traffic
 * and the AI visits have their own. A period change keeps the page in place
 * instead (see the period filter).
 */
export default function AnalyticsLoading() {
  return <SalesAnalyticsSkeleton />;
}
