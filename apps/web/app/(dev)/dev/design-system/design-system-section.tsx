import type { ReactNode } from "react";

interface DesignSystemSectionProps {
  id: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}

/** One chapter of the board, its anchor offset below the sticky header. */
export const DesignSystemSection = ({
  id,
  title,
  description,
  children,
}: DesignSystemSectionProps) => (
  <section id={id} className="scroll-mt-20 space-y-xxl">
    <header className="space-y-xs">
      <h2 className="font-display text-display-xxs font-medium text-pretty">{title}</h2>
      {description && (
        <p className="text-muted-foreground text-body-m max-w-2xl text-pretty">{description}</p>
      )}
    </header>
    {children}
  </section>
);
