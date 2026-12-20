import type { ReactNode } from "react";

interface LegalSectionProps {
  title: string;
  children: ReactNode;
}

/** One titled block of a legal page: heading on the type scale, quiet body. */
export const LegalSection = ({ title, children }: LegalSectionProps) => (
  <section className="flex flex-col gap-l">
    <h2 className="text-body-l font-heavy">{title}</h2>
    <div className="flex flex-col gap-l text-pretty text-body-m text-muted-foreground sm:text-body-l">
      {children}
    </div>
  </section>
);
