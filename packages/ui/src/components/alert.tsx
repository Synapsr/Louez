import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { cn } from "@louez/utils";

/**
 * The tone of an alert: a wash of its colour that fades in from the right,
 * under fine diagonal stripes, drawn on the `::before` layer behind the
 * content (`isolate` keeps it above the card's ground). Each tone sets
 * `--alert-tone` to the fill its danger button or badge uses; the layout
 * sets where the wash shows (`mask-image`). Each tone's `--alert-tint` and
 * `--alert-stripe` go as far as the muted description keeps 4.5:1 on the
 * strongest stripe (red and blue are the darkest tones, amber the lightest,
 * so it takes the most). Measured on the back office card: red 4.5, blue
 * 4.6, ink 4.7, green 4.7, amber 4.8 by day; 4.8 to 5.8 by night.
 */
const toneWash = [
  "before:bg-[color:color-mix(in_oklab,var(--alert-tone)_var(--alert-tint),transparent)]",
  "before:bg-[image:repeating-linear-gradient(135deg,color-mix(in_oklab,var(--alert-tone)_var(--alert-stripe),transparent)_0_5px,transparent_5px_10px)]",
];

const alertVariants = cva(
  [
    "relative isolate w-full text-foreground text-body-m [&>svg]:h-lh [&>svg]:w-4",
    // The wash's layer, on every alert (empty without a tone) so it never
    // takes a grid cell.
    "before:pointer-events-none before:absolute before:inset-0 before:-z-1 before:rounded-[inherit] before:content-['']",
  ],
  {
    defaultVariants: {
      layout: "default",
      variant: "default",
    },
    variants: {
      variant: {
        // The quiet one: the card and its edge, a muted icon, no hue.
        default: "border-border bg-card [&>svg]:text-muted-foreground",
        // Red, the danger button's red (`destructive`), its ink on the icon.
        error: [
          "border-border bg-card [--alert-tone:var(--destructive)] [&>svg]:text-destructive-ink",
          toneWash,
          "[--alert-tint:2%] [--alert-stripe:7%] dark:[--alert-tint:9%] dark:[--alert-stripe:9%]",
        ],
        // The danger button's name for the same tone.
        destructive: [
          "border-border bg-card [--alert-tone:var(--destructive)] [&>svg]:text-destructive-ink",
          toneWash,
          "[--alert-tint:2%] [--alert-stripe:7%] dark:[--alert-tint:9%] dark:[--alert-stripe:9%]",
        ],
        info: [
          "border-border bg-card [--alert-tone:var(--info)] [&>svg]:text-info-ink",
          toneWash,
          "[--alert-tint:2%] [--alert-stripe:7%] dark:[--alert-tint:9%] dark:[--alert-stripe:9%]",
        ],
        // A note with no hue: the ink's own wash, the ink icon.
        neutral: [
          "border-border bg-card [--alert-tone:var(--foreground)] [&>svg]:text-foreground",
          toneWash,
          "[--alert-tint:1%] [--alert-stripe:5%] dark:[--alert-tint:4%] dark:[--alert-stripe:5%]",
        ],
        // The strong one, on the primary (ink in the back office, the
        // store's colour on a storefront).
        primary:
          "border-transparent bg-primary text-primary-foreground [&>svg]:text-primary-foreground *:data-[slot=alert-description]:text-primary-foreground/85",
        success: [
          "border-border bg-card [--alert-tone:var(--success)] [&>svg]:text-success-ink",
          toneWash,
          "[--alert-tint:2%] [--alert-stripe:8%] dark:[--alert-tint:9%] dark:[--alert-stripe:9%]",
        ],
        warning: [
          "border-border bg-card [--alert-tone:var(--warning)] [&>svg]:text-warning-ink",
          toneWash,
          "[--alert-tint:4%] [--alert-stripe:11%] dark:[--alert-tint:9%] dark:[--alert-stripe:9%]",
        ],
      },
      layout: {
        // The boxed alert: icon, title and description on a grid, the action
        // to the right (under the text on phones, where an alert without an
        // icon keeps one column). The rows sit at the top
        // when a grid stretches the alert. The wash fills the right 60%.
        default: [
          "grid content-start items-start gap-x-m gap-y-xxs corner-l edge-s px-xl py-l shadow-s has-[>svg]:has-data-[slot=alert-action]:grid-cols-[calc(var(--spacing)*4)_1fr_auto] has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] sm:has-data-[slot=alert-action]:grid-cols-[1fr_auto] has-[>svg]:gap-x-m",
          "before:[mask-image:linear-gradient(to_right,transparent_40%,#000)]",
          // A single line (a title or a description alone): the icon, the
          // line and the action share one row and one centre, rather than
          // the line hugging the top of a taller button.
          "[&:is(:not(:has(>[data-slot=alert-title])),:not(:has(>[data-slot=alert-description])))]:items-center sm:[&:is(:not(:has(>[data-slot=alert-title])),:not(:has(>[data-slot=alert-description])))>[data-slot=alert-action]]:row-end-2",
        ],
        // A full-width strip across the top of a page or a panel: icon and
        // text centred on one line, the action right after the text, a single
        // stroke underneath. The wash comes in from both ends, the centred
        // text stays on the plain ground.
        banner: [
          "flex flex-wrap items-center justify-center gap-x-m gap-y-xs corner-zero edge-x-none edge-t-none edge-b-s px-xl py-m text-center [&>svg]:shrink-0 *:data-[slot=alert-action]:mt-zero *:data-[slot=alert-description]:block *:data-[slot=alert-description]:text-current",
          "before:[mask-image:linear-gradient(to_right,#000,transparent_30%,transparent_70%,#000)]",
        ],
      },
    },
  },
);

type AlertProps = Omit<React.ComponentProps<"div">, "role"> &
  VariantProps<typeof alertVariants> & {
    /**
     * `alert` (the default) is announced at once; `status` waits its turn,
     * for a notice that is not urgent; `null` renders no role, for an alert
     * that is part of the page rather than news. `note` and `region` stay
     * accepted for the callers that set them.
     */
    role?: "alert" | "status" | "note" | "region" | null;
  };

function Alert({ className, variant, layout, ...props }: AlertProps) {
  // An explicit `role={undefined}` has always meant no role (it overrode the
  // default); only an absent `role` falls back to `alert`.
  const { role, ...rest } = "role" in props ? props : { ...props, role: "alert" as const };

  return (
    <div
      // `layout={null}` falls back to the default (cva would drop the grid).
      className={cn(alertVariants({ layout: layout ?? undefined, variant }), className)}
      data-layout={layout ?? "default"}
      data-slot="alert"
      role={role ?? undefined}
      {...rest}
    />
  );
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("font-medium [svg~&]:col-start-2", className)}
      data-slot="alert-title"
      {...props}
    />
  );
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col gap-l text-muted-foreground [svg~&]:col-start-2", className)}
      data-slot="alert-description"
      {...props}
    />
  );
}

/**
 * The action on the right of an alert. In the back office its buttons are
 * rounded rectangles, never pills, inside the alert's rounded box
 * (`corner-s`: the alert's radius less the inset is below it); a banner has
 * no rounded box to nest in, so its buttons keep their own pill. A storefront
 * keeps the store's own button shape.
 */
function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex gap-xs",
        // On a phone, under the text: in the text's column, beside the icon's when there is one.
        "max-sm:mt-m max-sm:[svg~&]:col-start-2",
        "sm:row-start-1 sm:row-end-3 sm:self-center sm:[[data-slot=alert-description]~&]:col-start-2 sm:[[data-slot=alert-title]~&]:col-start-2 sm:[svg~&]:col-start-2 sm:[svg~[data-slot=alert-description]~&]:col-start-3 sm:[svg~[data-slot=alert-title]~&]:col-start-3",
        "in-[.theme-lagon]:in-data-[layout=default]:*:data-[slot=button]:corner-s",
        className,
      )}
      data-slot="alert-action"
      {...props}
    />
  );
}

export { Alert, AlertTitle, AlertDescription, AlertAction, alertVariants };
