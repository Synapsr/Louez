"use client";

import {
  type ComponentProps,
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react";

import type { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { cva } from "class-variance-authority";

import { cn } from "@louez/utils";

import { Radio, RadioGroup } from "./radio-group";

type RadioCardDensity = "card" | "row" | "pill";

/**
 * A choice drawn as a card: one radio of a group, the whole card its label.
 *   card → a tile with a title and a description (settings, plans). Without
 *          an icon the radio leads, centred on the card's height; with a
 *          `RadioCardIcon` the icon leads and the radio ends the card, both
 *          centred on the title's line.
 *   row  → a list line, centred, an aside at the end (a price, a count)
 *   pill → a compact chip, the radio hidden, the checked one filled
 * Still a radio group underneath: arrow keys move the choice and a screen
 * reader announces each card as a radio, named by its title.
 */
const radioCardGroupVariants = cva("", {
  defaultVariants: {
    columns: 1,
    density: "card",
  },
  variants: {
    density: {
      card: "grid gap-xl",
      row: "grid gap-m",
      // `flex-row` undoes RadioGroup's own `flex-col`.
      pill: "flex flex-row flex-wrap gap-m",
    },
    // Card and row only: a pill group is flex, it ignores them.
    columns: {
      1: "grid-cols-1",
      2: "grid-cols-1 sm:grid-cols-2",
      3: "grid-cols-1 sm:grid-cols-3",
    },
  },
});

const radioCardVariants = cva(
  [
    "cursor-pointer transition-colors",
    // Keyboard focus lands on the radio (hidden in a pill): the card shows it.
    "has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-1 has-focus-visible:ring-offset-background",
    // Disabled: the whole card, and no hover answer.
    "has-data-disabled:cursor-not-allowed has-data-disabled:opacity-64",
  ],
  {
    defaultVariants: {
      density: "card",
    },
    variants: {
      density: {
        card: [
          "flex items-center gap-m corner-m edge-s border-border p-l",
          // An icon leads: the radio moves to the end; icon, text and radio
          // all centre on the card's height, whatever the text's lines.
          "has-[>[data-slot=radio-card-icon]]:[&>[data-slot=radio-card-indicator]]:order-last",
          "hover:bg-accent/50 has-data-checked:border-primary/48 has-data-checked:bg-accent/50",
          "has-data-disabled:not-has-data-checked:hover:bg-transparent",
        ],
        row: [
          "flex items-center gap-m corner-m edge-s border-border px-l py-m",
          "hover:bg-accent/50 has-data-checked:border-primary/48 has-data-checked:bg-accent/50",
          "has-data-disabled:not-has-data-checked:hover:bg-transparent",
        ],
        pill: [
          "inline-flex items-center gap-s corner-full edge-s border-input bg-background px-l py-s text-body-m",
          "hover:bg-muted has-data-checked:border-primary has-data-checked:bg-primary has-data-checked:text-primary-foreground",
          "has-data-disabled:not-has-data-checked:hover:bg-background",
        ],
      },
    },
  },
);

type RadioCardGroupContextValue = { density: RadioCardDensity };

const RadioCardGroupContext = createContext<RadioCardGroupContextValue>({ density: "card" });

type RadioCardGroupProps<Value> = Omit<RadioGroupPrimitive.Props<Value>, "className"> & {
  className?: string;
  density?: RadioCardDensity;
  /** Card and row only: how many cards side by side from `sm` up. */
  columns?: 1 | 2 | 3;
};

function RadioCardGroup<Value>({
  className,
  density = "card",
  columns = 1,
  ...props
}: RadioCardGroupProps<Value>) {
  const context = useMemo(() => ({ density }), [density]);

  return (
    <RadioCardGroupContext.Provider value={context}>
      {/* RadioGroup applies the read-only section's `useControlsDisabled`. */}
      <RadioGroup
        {...props}
        className={cn(radioCardGroupVariants({ columns, density }), className)}
        data-density={density}
        data-slot="radio-card-group"
      />
    </RadioCardGroupContext.Provider>
  );
}

/**
 * Ids of the card's title and description, set once each part mounts: the
 * radio is named by its title and described by its text (the wrapping label
 * reaches Base UI's hidden input, not always the role="radio").
 */
type RadioCardContextValue = {
  titleId: string;
  descriptionId: string;
  registerTitle: (id: string | undefined) => void;
  registerDescription: (id: string | undefined) => void;
};

const RadioCardContext = createContext<RadioCardContextValue | null>(null);

/** Extra label props pass through (a TooltipTrigger can render the card). */
type RadioCardProps = Omit<ComponentProps<"label">, "children" | "className"> & {
  value: unknown;
  disabled?: boolean;
  /** Shows the radio dot. Defaults to true for card and row, false for pill. */
  indicator?: boolean;
  className?: string;
  children?: ReactNode;
};

function RadioCard({ value, disabled, indicator, className, children, ...props }: RadioCardProps) {
  const { density } = useContext(RadioCardGroupContext);
  const baseId = useId();
  const [titleId, registerTitle] = useState<string | undefined>(undefined);
  const [descriptionId, registerDescription] = useState<string | undefined>(undefined);

  const context = useMemo<RadioCardContextValue>(
    () => ({
      titleId: `${baseId}-title`,
      descriptionId: `${baseId}-description`,
      registerTitle,
      registerDescription,
    }),
    [baseId],
  );

  const showsIndicator = indicator ?? density !== "pill";
  // The radio sits in a box as tall as the title's line, so it centres on
  // that line wherever the card aligns it.
  const radio = (
    <span className="flex h-(--line-m) shrink-0 items-center" data-slot="radio-card-indicator">
      <Radio
        value={value}
        disabled={disabled}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      />
    </span>
  );

  return (
    <RadioCardContext.Provider value={context}>
      <label
        {...props}
        className={cn(radioCardVariants({ density }), className)}
        data-density={density}
        data-slot="radio-card"
      >
        {showsIndicator ? radio : <span className="sr-only">{radio}</span>}
        {children}
      </label>
    </RadioCardContext.Provider>
  );
}

function RadioCardIcon({ className, ...props }: ComponentProps<"span">) {
  const { density } = useContext(RadioCardGroupContext);
  return (
    <span
      aria-hidden
      className={cn(
        "shrink-0",
        density === "card"
          ? // A card leads with its icon: ink, two sizes up, centred on the card.
            "text-foreground flex items-center [&_svg:not([class*='size-'])]:size-6"
          : "text-muted-foreground [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      data-slot="radio-card-icon"
      {...props}
    />
  );
}

function RadioCardContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex min-w-0 flex-1 flex-col gap-xs", className)}
      data-slot="radio-card-content"
      {...props}
    />
  );
}

/** Registers `id` as the card's title or description while it is mounted. */
function useRegisteredId(
  id: string | undefined,
  register: ((id: string | undefined) => void) | undefined,
) {
  useEffect(() => {
    if (!register) return;
    register(id);
    return () => register(undefined);
  }, [id, register]);
}

function RadioCardTitle({ className, id, ...props }: ComponentProps<"p">) {
  const card = useContext(RadioCardContext);
  const resolvedId = id ?? card?.titleId;
  useRegisteredId(resolvedId, card?.registerTitle);

  return (
    <p
      className={cn("text-body-m font-heavy", className)}
      data-slot="radio-card-title"
      id={resolvedId}
      {...props}
    />
  );
}

function RadioCardDescription({ className, id, ...props }: ComponentProps<"p">) {
  const card = useContext(RadioCardContext);
  const resolvedId = id ?? card?.descriptionId;
  useRegisteredId(resolvedId, card?.registerDescription);

  return (
    <p
      className={cn("text-muted-foreground text-body-m font-regular", className)}
      data-slot="radio-card-description"
      id={resolvedId}
      {...props}
    />
  );
}

function RadioCardAside({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn("ms-auto shrink-0 text-body-m font-medium tabular-nums", className)}
      data-slot="radio-card-aside"
      {...props}
    />
  );
}

export {
  RadioCardGroup,
  RadioCard,
  RadioCardIcon,
  RadioCardContent,
  RadioCardTitle,
  RadioCardDescription,
  RadioCardAside,
  radioCardGroupVariants,
  radioCardVariants,
  type RadioCardDensity,
  type RadioCardGroupProps,
  type RadioCardProps,
};
