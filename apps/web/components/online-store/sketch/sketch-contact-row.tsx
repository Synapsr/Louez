import { cn } from "@louez/utils";

import { SketchBar } from "./sketch-bar";
import type { SketchPalette } from "./sketch-palette";

interface SketchContactRowProps {
  palette: SketchPalette;
  icon: React.ComponentType<{ className?: string }>;
  text: string;
  note?: string | null;
}

/** One contact row at its real size: a round icon, a small label, the value, an optional tag. */
export const SketchContactRow = ({ palette: p, icon: Icon, text, note }: SketchContactRowProps) => (
  <div className="flex items-center gap-xl">
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center corner-full",
        p.fillSoft,
        p.icon,
      )}
    >
      <Icon className="size-4" />
    </span>
    <span className="flex min-w-0 flex-col gap-s">
      <SketchBar className={cn("h-2.5 w-12", p.inkSoft)} />
      <span className="flex items-center gap-m">
        <span className={cn("truncate text-body-l", p.text)}>{text}</span>
        {note ? (
          <span className={cn("shrink-0 corner-s px-s text-body-s", p.fillSoft, p.textSoft)}>
            {note}
          </span>
        ) : null}
      </span>
    </span>
  </div>
);
