import type { ReactNode } from "react";

import {
  PageHeader,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";
import { cn } from "@louez/utils";

export function OnboardingStepHeader({
  title,
  description,
  className,
}: {
  /** Rich so a step can draw a partner's logo inside its title. */
  title: ReactNode;
  /** Optional: a title that already says it all stands alone. */
  description?: string;
  /** Overrides the gap under the header, for a step whose first block hangs on it. */
  className?: string;
}) {
  return (
    <PageHeader className={cn("mb-[calc(var(--space-xxl)*4/3)]", className)}>
      <PageHeaderContent className="space-y-m">
        <PageHeaderTitle size="page">{title}</PageHeaderTitle>
        {description && <PageHeaderDescription>{description}</PageHeaderDescription>}
      </PageHeaderContent>
    </PageHeader>
  );
}
