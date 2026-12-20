import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BacklogSection } from "./backlog-section";
import { CielsSection } from "./ciels-section";
import { ColorsSection } from "./colors-section";
import { ComponentsSection } from "./components-section";
import { DesignSystemHeader } from "./design-system-header";
import { DesignSystemNav } from "./design-system-nav";
import { MotionSection } from "./motion-section";
import { PatternsSection } from "./patterns-section";
import { ShapesSection } from "./shapes-section";
import { SpacingSection } from "./spacing-section";
import { TypographySection } from "./typography-section";
import { isDesignSystemEnabled } from "./util.design-system-access";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Design system · Dev",
  robots: {
    index: false,
    follow: false,
  },
};

/**
 * Louez's whole design system on one page, under the back office's scope and
 * with the Graphical editor mounted: every value is read from the live theme,
 * so a change in the editor shows here at once.
 */
const DesignSystemDevPage = () => {
  if (!isDesignSystemEnabled()) {
    notFound();
  }

  return (
    <>
      <DesignSystemHeader />
      <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-xxl px-xl py-xxl lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-[calc(var(--space-xxl)*2)] lg:px-[calc(var(--space-xxl)*4/3)]">
        <DesignSystemNav />
        <main className="min-w-0 space-y-[calc(var(--space-xxl)*8/3)] pb-[calc(var(--space-xxl)*4)]">
          <ColorsSection />
          <TypographySection />
          <SpacingSection />
          <ShapesSection />
          <MotionSection />
          <CielsSection />
          <ComponentsSection />
          <PatternsSection />
          <BacklogSection />
        </main>
      </div>
    </>
  );
};

export default DesignSystemDevPage;
