import { cn } from "@louez/utils";

interface SkeletonProps extends React.ComponentProps<"div"> {
  /** `span` where a block may not go: inside a label, a heading or a paragraph. */
  as?: "div" | "span";
}

function Skeleton({ as: Tag = "div", className, ...props }: SkeletonProps) {
  return (
    <Tag
      className={cn(
        "animate-skeleton corner-s [--skeleton-highlight:--alpha(var(--color-white)/64%)] [background:linear-gradient(120deg,transparent_40%,var(--skeleton-highlight),transparent_60%)_var(--color-muted)_0_0/200%_100%_fixed] dark:[--skeleton-highlight:--alpha(var(--color-white)/4%)]",
        Tag === "span" && "block",
        className,
      )}
      data-slot="skeleton"
      {...props}
    />
  );
}

export { Skeleton };
export type { SkeletonProps };
