import type { ReactNode } from "react";

import { Card, CardPanel } from "@louez/ui";

/** A titled block of the partner's space. */
export const PartnerSpaceSection = ({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) => (
  <section className="space-y-l">
    <div>
      <h2 className="font-heavy">{title}</h2>
      {description && <p className="text-muted-foreground text-body-m">{description}</p>}
    </div>
    <Card>
      <CardPanel className="p-xl sm:p-xxl">{children}</CardPanel>
    </Card>
  </section>
);
