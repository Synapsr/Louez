import type { Metadata } from "next";
import { Suspense } from "react";

import { Logo } from "@louez/ui";

import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";

// The pages read the session and the handoff on every request.
export const instant = false;

// Their URL holds a secret: no other site learns it from a Referer.
export const metadata: Metadata = { referrer: "no-referrer" };

const HandoffLayout = ({ children }: { children: React.ReactNode }) => (
  <>
    <LagonThemeRoot />
    <div className="dashboard theme-lagon bg-background min-h-screen px-xl py-[calc(var(--space-xxl)*4/3)] sm:py-[calc(var(--space-xxl)*2)]">
      <div className="mx-auto w-full max-w-md space-y-xxl">
        <Logo className="text-foreground" />
        <Suspense>{children}</Suspense>
      </div>
    </div>
  </>
);

export default HandoffLayout;
