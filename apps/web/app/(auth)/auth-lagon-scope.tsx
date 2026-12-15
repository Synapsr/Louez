import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";

/**
 * The back office's look (Lagon) around a sign-in page: it is the door of the back office. Worn
 * by each page, not the auth layout, because the sign-in opened from reeent wears reeent's look
 * and `.theme-lagon` above it would override its buttons, fields and titles.
 */
export const AuthLagonScope = ({ children }: { children: React.ReactNode }) => (
  <>
    <LagonThemeRoot />
    <div className="theme-lagon min-h-screen bg-background">{children}</div>
  </>
);
