"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { Skeleton } from "@louez/ui/components/skeleton";
import { cn } from "@louez/utils";

/**
 * The head of a back-office page: a way back, the title (the one title step
 * of the back office), a line of description and the page's actions. A detail
 * page (a reservation, a customer) uses `DetailHeader` instead, which can
 * stick to the top and shrink while the page scrolls.
 *
 * The actions centre on the title and its description, as one block. With
 * actions, put the way back (`PageHeaderBack`) above the header rather than
 * in its content, so it doesn't pull the actions off that centre.
 */

function PageHeader({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("flex flex-wrap items-center justify-between gap-l", className),
    "data-slot": "page-header",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

/** The way back, above the header. Pass `render={<Link href />}` and the arrow icon as a child. */
function PageHeaderBack({ className, render, ...props }: useRender.ComponentProps<"a">) {
  const defaultProps = {
    className: cn(
      "text-muted-foreground hover:text-foreground inline-flex items-center gap-s text-body-m transition-colors",
      className,
    ),
    "data-slot": "page-header-back",
  };

  return useRender({
    defaultTagName: "a",
    props: mergeProps<"a">(defaultProps, props),
    render,
  });
}

function PageHeaderContent({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("min-w-0 flex-1 space-y-xs", className),
    "data-slot": "page-header-content",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

const pageHeaderTitleVariants = cva("font-heavy", {
  defaultVariants: {
    size: "page",
  },
  variants: {
    size: {
      page: "text-body-xl sm:text-body-xxl",
      section: "text-body-l sm:text-body-xl",
    },
  },
});

type PageHeaderTitleSize = NonNullable<VariantProps<typeof pageHeaderTitleVariants>["size"]>;

interface PageHeaderTitleProps extends useRender.ComponentProps<"h1"> {
  /** `page` for a page of its own, `section` for a page inside a section that already has its h1 (the settings). */
  size?: PageHeaderTitleSize;
}

function PageHeaderTitle({ className, size = "page", render, ...props }: PageHeaderTitleProps) {
  const defaultProps = {
    className: cn(pageHeaderTitleVariants({ size }), className),
    "data-slot": "page-header-title",
    "data-size": size,
  };

  return useRender({
    defaultTagName: "h1",
    props: mergeProps<"h1">(defaultProps, props),
    render,
  });
}

function PageHeaderDescription({ className, render, ...props }: useRender.ComponentProps<"p">) {
  const defaultProps = {
    className: cn("text-muted-foreground text-body-m", className),
    "data-slot": "page-header-description",
  };

  return useRender({
    defaultTagName: "p",
    props: mergeProps<"p">(defaultProps, props),
    render,
  });
}

function PageHeaderActions({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("flex shrink-0 flex-wrap items-center gap-m", className),
    "data-slot": "page-header-actions",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

const pageHeaderSkeletonTitleVariants = cva("", {
  defaultVariants: {
    size: "page",
  },
  variants: {
    size: {
      page: "h-7 w-48 sm:h-8",
      section: "h-6 w-40 sm:h-7",
    },
  },
});

interface PageHeaderSkeletonProps {
  size?: PageHeaderTitleSize;
  /** Draws the description line. */
  description?: boolean;
  /** The actions to draw: how many pills, or one width class per action (`size-9 sm:w-32` for a button that is an icon on a phone). */
  actions?: number | readonly string[];
  className?: string;
}

/**
 * The header while the page loads, laid out by the same parts as the real one
 * so both move together when the spacing is tuned.
 */
function PageHeaderSkeleton({
  size = "page",
  description = true,
  actions = 0,
  className,
}: PageHeaderSkeletonProps) {
  const actionWidths =
    typeof actions === "number" ? Array.from({ length: actions }, () => "w-28") : actions;
  return (
    <PageHeader className={className} data-slot="page-header-skeleton" data-size={size}>
      <PageHeaderContent>
        <Skeleton className={pageHeaderSkeletonTitleVariants({ size })} />
        {description && <Skeleton className="h-4 w-72 max-w-full" />}
      </PageHeaderContent>
      {actionWidths.length > 0 && (
        <PageHeaderActions>
          {actionWidths.map((width, index) => (
            <Skeleton key={index} className={cn("h-9 corner-full", width)} />
          ))}
        </PageHeaderActions>
      )}
    </PageHeader>
  );
}

const detailHeaderVariants = cva("group/detail-header flex min-w-0 items-center gap-l", {
  defaultVariants: {
    sticky: false,
  },
  variants: {
    sticky: {
      false: "",
      true: "sticky top-0 z-20 bg-background/95 backdrop-blur-sm edge-b-s py-m",
    },
  },
});

interface DetailHeaderProps extends useRender.ComponentProps<"header"> {
  /** Keeps the header at the top of the scrolling page. */
  sticky?: boolean;
  /** The smaller title, once the page has scrolled. The caller decides when. */
  compact?: boolean;
}

function DetailHeader({
  className,
  sticky = false,
  compact = false,
  render,
  ...props
}: DetailHeaderProps) {
  const defaultProps = {
    className: cn(detailHeaderVariants({ sticky }), className),
    "data-slot": "detail-header",
    "data-sticky": sticky ? "" : undefined,
    "data-compact": compact ? "" : undefined,
  };

  return useRender({
    defaultTagName: "header",
    props: mergeProps<"header">(defaultProps, props),
    render,
  });
}

/** The back button's place, before the title. */
function DetailHeaderLeading({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("shrink-0", className),
    "data-slot": "detail-header-leading",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function DetailHeaderContent({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("min-w-0 flex-1 space-y-xxs", className),
    "data-slot": "detail-header-content",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function DetailHeaderTitle({ className, render, ...props }: useRender.ComponentProps<"h1">) {
  const defaultProps = {
    className: cn(
      "truncate text-body-xl font-heavy sm:text-body-xxl group-data-[compact]/detail-header:text-body-l",
      className,
    ),
    "data-slot": "detail-header-title",
  };

  return useRender({
    defaultTagName: "h1",
    props: mergeProps<"h1">(defaultProps, props),
    render,
  });
}

function DetailHeaderMeta({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("flex flex-wrap items-center gap-s text-body-m text-muted-foreground", className),
    "data-slot": "detail-header-meta",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function DetailHeaderActions({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("flex shrink-0 items-center gap-m", className),
    "data-slot": "detail-header-actions",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

export {
  DetailHeader,
  DetailHeaderActions,
  DetailHeaderContent,
  DetailHeaderLeading,
  DetailHeaderMeta,
  DetailHeaderTitle,
  PageHeader,
  PageHeaderActions,
  PageHeaderBack,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderSkeleton,
  PageHeaderTitle,
  detailHeaderVariants,
  pageHeaderTitleVariants,
};
export type {
  DetailHeaderProps,
  PageHeaderSkeletonProps,
  PageHeaderTitleProps,
  PageHeaderTitleSize,
};
