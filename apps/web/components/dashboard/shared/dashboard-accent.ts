/**
 * Accent palette shared by every dashboard widget (home, analytics, …).
 *
 * Widgets used to bring their own colours (emerald / blue / orange / purple
 * Tailwind palettes, plus hand-written gradients in `dashboard-theme.css`), so
 * an icon tile and the badge sitting next to it never matched. The status
 * accents (success, progress, pending, submitted, failed) now resolve to the
 * reservation status tokens from `@louez/ui` (a soft ground with its text ink
 * for a surface, the status fill for a chart or a bar), so a tile reads in
 * the same colour as the status it stands for. `review` has no status of its
 * own: it takes the warning role. `neutral`, `primary` and `ai` keep the
 * stone and ink roles.
 */
export type DashboardAccent =
  | "success"
  | "progress"
  | "pending"
  | "submitted"
  | "review"
  | "neutral"
  | "primary"
  // Something that should have happened and did not: overdue hand-overs and returns.
  | "failed"
  // What belongs to the AI: the credits page's sections. Its colour lives in
  // its sky (Prune); in the interface it is put forward like the rest (Outremer).
  | "ai";

/** Background + foreground pair for an accented surface (icon tile, dot, …). */
export const DASHBOARD_ACCENT_SURFACE: Record<DashboardAccent, string> = {
  success: "bg-reservation-confirmed-soft text-reservation-confirmed-text",
  progress: "bg-reservation-ongoing-soft text-reservation-ongoing-text",
  pending: "bg-reservation-pending-soft text-reservation-pending-text",
  submitted: "bg-reservation-quote-soft text-reservation-quote-text",
  review: "bg-warning/10 text-warning-ink",
  // Stone with an ink mark: the plain tile of the back office.
  neutral: "bg-muted text-foreground",
  primary: "bg-primary/10 text-primary-ink",
  failed: "bg-reservation-rejected-soft text-reservation-rejected-text",
  ai: "bg-primary/10 text-primary-ink",
};

/** Solid fill for charts and progress bars: the status fill. */
export const DASHBOARD_ACCENT_FILL: Record<DashboardAccent, string> = {
  success: "bg-reservation-confirmed",
  progress: "bg-reservation-ongoing",
  pending: "bg-reservation-pending",
  submitted: "bg-reservation-quote",
  review: "bg-warning",
  neutral: "bg-muted-foreground",
  primary: "bg-primary",
  failed: "bg-reservation-rejected",
  ai: "bg-primary",
};
