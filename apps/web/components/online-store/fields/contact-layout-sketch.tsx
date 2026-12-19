import type { StoreContactLayout } from "@louez/types";
import { cn } from "@louez/utils";

interface ContactLayoutSketchProps {
  layout: StoreContactLayout;
  className?: string;
}

const ROWS = ["a", "b", "c"] as const;

/** A thumbnail of one contact page shape: where the channels, the form and the big action go. */
export const ContactLayoutSketch = ({ layout, className }: ContactLayoutSketchProps) => (
  <div
    aria-hidden
    className={cn(
      "flex aspect-16/9 w-full flex-col gap-xs overflow-hidden",
      "corner-s edge-s p-s",
      "bg-background",
      className,
    )}
  >
    <div className="h-1.5 w-2/5 corner-full bg-foreground/80" />
    {layout === "full" ? (
      <div className="grid flex-1 grid-cols-[2fr_3fr] gap-s">
        <div className="flex flex-col gap-xs">
          {ROWS.map((key) => (
            <div key={key} className="flex items-center gap-xs">
              <div className="size-2 shrink-0 corner-full bg-muted-foreground/40" />
              <div className="h-1 flex-1 corner-full bg-muted-foreground/50" />
            </div>
          ))}
          <div className="mt-auto h-3 corner-s bg-muted" />
        </div>
        <div className="flex flex-col gap-xs corner-s edge-s bg-card p-xs">
          <div className="grid grid-cols-2 gap-xs">
            <div className="h-1.5 corner-s bg-muted" />
            <div className="h-1.5 corner-s bg-muted" />
          </div>
          <div className="h-1.5 corner-s bg-muted" />
          <div className="h-3 corner-s bg-muted" />
          <div className="h-1.5 w-1/3 corner-s bg-primary" />
        </div>
      </div>
    ) : layout === "message" ? (
      <div className="flex flex-1 flex-col items-center gap-xs px-xl">
        <div className={cn("flex w-full flex-col gap-xs", "corner-s edge-s p-xs", "bg-card")}>
          <div className="grid grid-cols-2 gap-xs">
            <div className="h-1.5 corner-s bg-muted" />
            <div className="h-1.5 corner-s bg-muted" />
          </div>
          <div className="h-1.5 corner-s bg-muted" />
          <div className="h-3 corner-s bg-muted" />
          <div className="h-1.5 w-1/3 corner-s bg-primary" />
        </div>
        <div className="h-1 w-1/2 corner-full bg-muted-foreground/40" />
      </div>
    ) : (
      <div
        className={cn(
          "flex flex-1 flex-col items-center justify-center gap-xs",
          "corner-s px-xl",
          "bg-muted",
        )}
      >
        <div className="size-3 corner-full bg-background" />
        <div className="h-1.5 w-1/2 corner-full bg-foreground/80" />
        <div className="h-2 w-2/5 corner-s bg-primary" />
      </div>
    )}
  </div>
);
