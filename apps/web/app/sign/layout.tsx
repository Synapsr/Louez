import type { Metadata } from "next";
import { Suspense } from "react";

import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";

// The page reads its link on every request.
export const instant = false;

// Its URL holds the link's secret: no other site learns it, and no search engine.
export const metadata: Metadata = {
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

/**
 * A signing link's page: the customer's, full screen, with nothing of the
 * dashboard. Its words come with the page ([token]/page.tsx), in the
 * language the customer chose.
 */
const SigningLayout = ({ children }: { children: React.ReactNode }) => (
  <>
    <LagonThemeRoot />
    <div className="dashboard theme-lagon bg-background min-h-dvh px-l py-xl sm:px-xl sm:py-xxl">
      <div className="mx-auto w-full max-w-3xl">
        <Suspense>{children}</Suspense>
      </div>
    </div>
  </>
);

export default SigningLayout;
