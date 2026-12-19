"use client";

import { createContext, useContext, type ReactNode, type Ref } from "react";

import { cn } from "@louez/utils";

import { Ciel } from "@/components/shared/ciel";
import type { Ciel as CielName } from "@/lib/matieres/ciels";

/**
 * Whose offer it is, which picks the window's Ciel (lib/matieres/ciels.ts).
 * `louez`: a step of Louez's own (test reservation, first product, "Se faire
 * connaître", the plan offer), on Lagon. `agent`: an AI assistant, on Nuit (the AI's sky).
 * `reeent`: a payments offer, on Ambre (money and offers), Stripe's wait included.
 */
export type HomeOfferTone = "reeent" | "agent" | "louez";

/** The window's sky per tone. */
const CIEL: Record<HomeOfferTone, CielName> = {
  louez: "lagon",
  agent: "nuit",
  reeent: "ambre",
};

/**
 * Whether the tiles under it draw their sky live. One sky moves per view: the
 * home's first card keeps it, a second card beside it and the "Nouveautés"
 * tile hold their still (home-next-step.tsx).
 */
const LiveSkyContext = createContext(true);

/** Holds the skies of the tiles inside it still. */
export const HomeOfferStillSky = ({ children }: { children: ReactNode }) => (
  <LiveSkyContext.Provider value={false}>{children}</LiveSkyContext.Provider>
);

/**
 * Whether the tile is featured: it takes the whole row (the offers' row
 * leaves nothing beside it), with a wider window. Set around a featured next
 * step (FEATURED_HOME_NEXT_STEPS, util.next-step.ts), or by the tile's own
 * `featured`; the tile hands it on to its vignette.
 */
const FeaturedContext = createContext(false);

/** Features the tiles inside it. */
export const HomeOfferFeatured = ({ children }: { children: ReactNode }) => (
  <FeaturedContext.Provider value>{children}</FeaturedContext.Provider>
);

/** Whether the tile drawing this vignette is featured: its window is 336 × 160px. */
export const useHomeOfferFeatured = () => useContext(FeaturedContext);

/* The window: 4px inside the card on its outer sides, its corner concentric
   (16 − 4px). A band across the top on a phone; from `sm`, a 184px column on
   the left, the card's full height. */
const WINDOW_CLASS =
  "relative isolate m-xs mb-zero h-30 shrink-0 overflow-hidden corner-l sm:mb-xs sm:me-zero sm:h-auto sm:min-h-30 sm:w-46 sm:self-stretch";

/* A featured tile's window, by the tile's own width (the sidebar changes it
   more than the screen does): a 160px band across the top, then from 36rem a
   336px column, 160px tall at least. Same 4px inset and concentric corner. */
const FEATURED_WINDOW_CLASS =
  "relative isolate m-xs mb-zero h-40 shrink-0 overflow-hidden corner-l @min-[36rem]/offer:mb-xs @min-[36rem]/offer:me-zero @min-[36rem]/offer:h-auto @min-[36rem]/offer:min-h-40 @min-[36rem]/offer:w-84 @min-[36rem]/offer:self-stretch";

type HomeOfferTileProps = {
  tone: HomeOfferTone;
  /** The whole row to itself (`HomeOfferFeatured` sets it around a featured step). */
  featured?: boolean;
  /** Another Ciel than the tone's, for a tile that is not an offer (the "Nouveautés" tile). */
  ciel?: CielName;
  /**
   * A small decorative composition on the window's sky, telling the offer at
   * a glance (home-offer-vignettes.tsx). Hidden from assistive technology.
   */
  vignette: ReactNode;
  /** A short line above the title (the "Nouveautés" tile's category and date). */
  eyebrow?: ReactNode;
  title: ReactNode;
  /** The muted line under the title: every card has one, a title alone reads empty. */
  text: ReactNode;
  /**
   * The card's buttons, pills, under the words (a featured card on a wide
   * row: stacked at its far end): the primary one (ink, `sm`) first, then at
   * most one quiet secondary (ghost, `sm`).
   */
  actions?: ReactNode;
  /** The close button, in the card's top corner. */
  dismiss?: ReactNode;
  /** What a step carries between its line and its buttons (a secondary link). */
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
  className?: string;
};

/**
 * An offer or a next step on the home — a step of Louez's own, an AI
 * assistant, reeent — up to two side by side, each half the row, or one
 * featured across it: a wider window, the words kept to a comfortable
 * measure and, on a wide row, the buttons at the far end. A white
 * card: a window of Ciel on the left with a vignette of tiny back-office
 * pieces floating on it; on the right the title, one muted line and the
 * card's real buttons. The buttons are the only actions; the card itself
 * does not react to the pointer.
 */
export const HomeOfferTile = ({
  tone,
  featured: featuredProp,
  ciel,
  vignette,
  eyebrow,
  title,
  text,
  actions,
  dismiss,
  children,
  ref,
  className,
}: HomeOfferTileProps) => {
  const live = useContext(LiveSkyContext);
  const featuredAround = useContext(FeaturedContext);
  const featured = featuredProp ?? featuredAround;
  const body = (
    <>
      <FeaturedContext.Provider value={featured}>
        <Ciel
          animated={live}
          className={featured ? FEATURED_WINDOW_CLASS : WINDOW_CLASS}
          name={ciel ?? CIEL[tone]}
        >
          {vignette}
        </Ciel>
      </FeaturedContext.Provider>
      <div
        className={cn(
          // 16px all round, the window's 4px plus its 12px corner: the words
          // start where the window's curve ends. The words from the top, the
          // buttons at the foot: two cards side by side (as tall as each
          // other) line up their titles and their buttons.
          "flex min-w-0 flex-1 flex-col p-xl",
          // Featured on a wide row: the words and the buttons on one line,
          // both centred on the window's height, the buttons at the far end.
          featured &&
            "@min-[52rem]/offer:flex-row @min-[52rem]/offer:items-center @min-[52rem]/offer:gap-xxl",
          // Room for the close button beside the words, never under it; on a
          // phone it sits on the window's band, above them.
          dismiss &&
            (featured
              ? "@min-[36rem]/offer:pe-[calc(var(--space-xxl)+var(--space-xl))]"
              : "sm:pe-[calc(var(--space-xxl)+var(--space-xl))]"),
        )}
      >
        {/* Featured, the words keep a comfortable line however wide the
            row: 65 characters of the grey line's size at most. */}
        <div className={cn("flex min-w-0 flex-col", featured && "max-w-prose text-body-m")}>
          {eyebrow && <p className="text-muted-foreground mb-xxs text-body-s">{eyebrow}</p>}
          {/* 21px on every screen; reeent's logo in a title (`<reeent>`) is
              drawn at this text's x-height. */}
          <p className="text-foreground text-body-xl font-medium text-pretty">{title}</p>
          <p className="text-muted-foreground mt-xs text-body-m text-pretty">{text}</p>
          {children && <div className="mt-m">{children}</div>}
        </div>
        {actions && (
          <div
            className={cn(
              "mt-auto flex flex-wrap items-center gap-s pt-l",
              // Featured on a wide row: one column at the far end, the primary
              // over the secondary, both as wide as the wider one and a size
              // up (40px, as `lg`), the row having the room.
              featured &&
                "@min-[52rem]/offer:ms-auto @min-[52rem]/offer:mt-zero @min-[52rem]/offer:min-w-48 @min-[52rem]/offer:shrink-0 @min-[52rem]/offer:flex-col @min-[52rem]/offer:items-stretch @min-[52rem]/offer:pt-zero @min-[52rem]/offer:[&_[data-slot=button]]:h-10 @min-[52rem]/offer:[&_[data-slot=button]]:px-xxl @min-[52rem]/offer:[&_[data-slot=button]]:text-body-m",
            )}
          >
            {actions}
          </div>
        )}
      </div>
    </>
  );
  return (
    <div
      ref={ref}
      data-slot="home-offer-tile"
      data-featured={featured || undefined}
      className={cn(
        "fade-in slide-in-from-top-1 relative isolate flex min-w-0 flex-col",
        // Featured: across every column of the row, laid out by its own
        // width (the layout sits one level in: a container cannot query itself).
        featured ? "@container/offer col-span-full" : "sm:flex-row",
        "corner-xl",
        "bg-card shadow-card animate-in duration-300 motion-reduce:animate-none",
        className,
      )}
    >
      {featured ? (
        <div className="flex flex-1 flex-col @min-[36rem]/offer:flex-row">{body}</div>
      ) : (
        body
      )}
      {dismiss && (
        // 8px from the card's top and end, its corner concentric (16 − 8px).
        // The theme has no inset scale: the spacing token is read directly.
        <div className="bg-card shadow-hairline absolute end-(--space-m) top-(--space-m) z-10 corner-m">
          {dismiss}
        </div>
      )}
    </div>
  );
};
