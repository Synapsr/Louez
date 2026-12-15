import type { ReactNode } from "react";

import {
  PageHeader,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";

export function OnboardingStepHeader({
  title,
  description,
}: {
  /** Rich so a step can draw a partner's logo inside its title. */
  title: ReactNode;
  /** Optional: a title that already says it all stands alone. */
  description?: string;
}) {
  return (
    <PageHeader className="mb-[calc(var(--space-xxl)*4/3)]">
      <PageHeaderContent className="space-y-m">
        <PageHeaderTitle size="page">{title}</PageHeaderTitle>
        {description && <PageHeaderDescription>{description}</PageHeaderDescription>}
      </PageHeaderContent>
    </PageHeader>
  );
}
