"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";

import { ArrowUpRight, Check } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
} from "@louez/ui/components/carousel";
import { StarSolidIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

const reviews = [
  {
    id: "review1",
    name: "Timothée",
    logo: "/images/testimonials/bicy-dijon-logo.webp",
    shopUrl: "https://bicy-dijon.louez.io",
  },
  {
    id: "review2",
    name: "Martin",
    logo: "/images/testimonials/bloom-store-logo.svg",
    shopUrl: "https://bloom.louez.io",
  },
  {
    id: "review3",
    name: "Romain",
    logo: "/images/testimonials/les-freres-complices-logo.webp",
    shopUrl: "https://les-freres-complices.louez.io",
  },
] as const;

const perks = ["perk1", "perk2", "perk3"] as const;

const ROTATION_MS = 8000;

/**
 * The frosted rim of a glass card: white over the sky, blurred, a light sheen across it (brighter
 * at the top left), a bright hairline on its edge and the top's catch-light, and the shadow.
 */
const GLASS_FRAME = cn(
  "relative backdrop-blur-xl backdrop-saturate-150 shadow-l",
  "bg-linear-to-br from-white/50 via-white/20 to-white/35",
  "inset-ring-1 inset-ring-white/60 inset-shadow-[0_1px_0_rgb(255_255_255/0.9)]",
  "before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit]",
  "before:bg-[radial-gradient(120%_80%_at_0%_0%,rgb(255_255_255/0.45),transparent_55%)]",
  "dark:from-white/15 dark:via-white/5 dark:to-white/10 dark:inset-ring-white/15",
);

/**
 * The opaque card the rim holds, above the sheen: a white hairline where it meets the glass, and
 * a breath of shadow that seats it.
 */
const GLASS_CARD =
  "relative bg-card shadow-[0_0_0_1px_rgb(255_255_255/0.7),0_1px_2px_rgb(16_14_11/0.1),0_4px_12px_-4px_rgb(16_14_11/0.12)]";

/** How one block of the proof sits on the sky: in a glass rim (`frame`) or on the matter. */
interface ProofLook {
  frame: string | null;
  card: string;
  muted: string;
}

/**
 * The glass card: an opaque card in a 10 px frosted rim (m + xxs), its corner nested in the rim's,
 * ink text on the card. The column widens by the two rims so the text keeps its measure.
 */
const GLASS_COLUMN = "max-w-[calc(var(--container-md)+(var(--space-m)+var(--space-xxs))*2)]";

const GLASS: ProofLook = {
  frame: cn(GLASS_FRAME, "corner-xl p-[calc(var(--space-m)+var(--space-xxs))]"),
  card: cn(GLASS_CARD, "corner-s p-xxl text-foreground"),
  muted: "text-foreground",
};

/**
 * On the matter beside the glass card: no vertical padding (the column's gap spaces the blocks),
 * inset by the rim and the card's padding so its text lines up with the card's, and a soft shadow
 * under the white letters (as the carousel's dots). The panel's veil (LOGIN_SKY_VEIL) darkens
 * the sky behind it.
 */
const ON_SKY: ProofLook = {
  frame: null,
  card: cn(
    "px-[calc(var(--space-m)+var(--space-xxs)+var(--space-xxl))]",
    "text-white [text-shadow:0_1px_2px_rgb(16_14_11/0.35)]",
  ),
  muted: "text-white",
};

/** The reviews in glass; the rating and the perks white on the sky. */
const LOOK = { column: GLASS_COLUMN, rating: ON_SKY, reviews: GLASS, perks: ON_SKY };

/**
 * The carousel's dots stand on the sky with no pill around them: white, a faint
 * shadow keeping them apart from the sky's lighter passages.
 */
const DOT = "shadow-[0_0_2px_rgb(16_14_11/0.35)]";
const DOT_ACTIVE = "bg-white";
const DOT_IDLE = "bg-white/60 hover:bg-white/85";

/** The rating's stars: a warm star yellow on every sky. */
const STAR = "fill-[#f5b400] text-[#f5b400]";

/**
 * Room around the slides for a card's shadow (shadow-l: 36 px aside, 12 above, 60 below): the
 * carousel clips, so its window is grown by this much, and the slides are padded back.
 */
const SHADOW_ROOM = {
  window: cn(
    "*:data-[slot=carousel-content]:-mx-[calc(var(--space-xxl)*5/3)]",
    "*:data-[slot=carousel-content]:-mt-xl",
    "*:data-[slot=carousel-content]:-mb-[calc(var(--space-xxl)*8/3)]",
  ),
  track: "ml-0 pt-xl pb-[calc(var(--space-xxl)*8/3)]",
  // Centered in its slot: the slides keep the tallest card's height, so a shorter card sits in
  // the middle and the layout never jumps.
  slide: "flex items-center justify-center px-[calc(var(--space-xxl)*5/3)] *:w-full",
};

/**
 * The carousel's sides fade: a card leaving or entering melts over the slide's side room (the
 * same 5/3 × xxl). The mask sits on each card's outermost element, not on the window, because a
 * mask on an ancestor would cut the glass's backdrop blur off from the sky (a backdrop root). Its
 * gradient spans the window (--edge-fade-w) from the window's left edge, relative to the card
 * (--edge-fade-x): written on scroll, and by default the place of a card at rest. It reaches 100 %
 * above and below the card so the shadow keeps its vertical room.
 */
const EDGE_FADE = cn(
  "[mask-image:linear-gradient(to_right,transparent,black_calc(var(--space-xxl)*5/3),black_calc(100%-var(--space-xxl)*5/3),transparent)]",
  "[mask-size:var(--edge-fade-w,calc(100%+var(--space-xxl)*10/3))_300%]",
  "[mask-position:var(--edge-fade-x,calc(var(--space-xxl)*-5/3))_50%]",
  "[mask-repeat:no-repeat] [mask-clip:no-clip]",
);

/** Writes each card's place in the window, so its mask fades it at the window's edges. */
const placeEdgeFades = (api: NonNullable<CarouselApi>) => {
  const windowBox = api.rootNode().getBoundingClientRect();
  for (const card of api.rootNode().querySelectorAll<HTMLElement>("[data-edge-fade]")) {
    const cardBox = card.getBoundingClientRect();
    card.style.setProperty("--edge-fade-x", `${windowBox.left - cardBox.left}px`);
    card.style.setProperty("--edge-fade-w", `${windowBox.width}px`);
  }
};

/** A glass card wraps its content in the rim; a block on the sky is the content alone. */
const ProofSurface = ({
  frame,
  className,
  edgeFade = false,
  as: Tag = "div",
  children,
}: {
  frame: string | null;
  className: string;
  /** A carousel slide: its outermost element (the rim, or the card alone) fades at the edges. */
  edgeFade?: boolean;
  as?: "div" | "figure";
  children: ReactNode;
}) => {
  // The mark placeEdgeFades looks for.
  const fadeMark = edgeFade ? "" : undefined;
  if (!frame) {
    return (
      <Tag data-edge-fade={fadeMark} className={cn(className, edgeFade && EDGE_FADE)}>
        {children}
      </Tag>
    );
  }
  return (
    <div data-edge-fade={fadeMark} className={cn(frame, edgeFade && EDGE_FADE)}>
      <Tag className={className}>{children}</Tag>
    </div>
  );
};

/**
 * A veil of ink under the proof, deepest in the middle of the panel where the text sits and gone
 * by its edges, so the sky keeps its light around it: white straight on a light sky measured 1.6
 * to 1.8:1 at worst (Ambre, Lagon, Corail, 10 dec. 2026).
 */
export const LOGIN_SKY_VEIL = cn(
  "pointer-events-none absolute inset-0",
  "bg-[radial-gradient(ellipse_65%_60%_at_50%_50%,rgb(16_14_11/0.42),rgb(16_14_11/0.3)_55%,transparent)]",
);

/**
 * Louez Cloud's proof on /login and /signup: the rating, three loueurs' words, and the plan's
 * perks.
 */
export const LoginSocialProof = () => {
  const t = useTranslations("auth");
  const [carouselApi, setCarouselApi] = useState<CarouselApi>();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const updateActiveIndex = useCallback((api: CarouselApi) => {
    if (!api) return;
    setActiveIndex(api.selectedScrollSnap());
  }, []);

  useEffect(() => {
    if (!carouselApi) return;

    updateActiveIndex(carouselApi);
    carouselApi.on("select", updateActiveIndex);
    carouselApi.on("reInit", updateActiveIndex);

    return () => {
      carouselApi.off("select", updateActiveIndex);
      carouselApi.off("reInit", updateActiveIndex);
    };
  }, [carouselApi, updateActiveIndex]);

  useEffect(() => {
    if (!carouselApi) return;

    const place = () => placeEdgeFades(carouselApi);
    place();
    carouselApi.on("scroll", place);
    carouselApi.on("reInit", place);
    carouselApi.on("resize", place);

    return () => {
      carouselApi.off("scroll", place);
      carouselApi.off("reInit", place);
      carouselApi.off("resize", place);
    };
  }, [carouselApi]);

  useEffect(() => {
    if (!carouselApi) return;
    if (isPaused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const timer = setInterval(() => {
      carouselApi.scrollNext();
    }, ROTATION_MS);

    return () => clearInterval(timer);
  }, [carouselApi, isPaused]);

  return (
    <div
      className={cn(
        "relative flex w-full min-w-0 flex-col gap-[calc(var(--space-xxl)*5/3)]",
        LOOK.column,
      )}
    >
      <ProofSurface frame={LOOK.rating.frame} className={LOOK.rating.card}>
        <div className="flex items-center gap-m">
          <div className="flex items-center gap-xxs" aria-hidden>
            {Array.from({ length: 5 }).map((_, i) => (
              <StarSolidIcon key={i} className={cn("h-4 w-4", STAR)} />
            ))}
          </div>
          <span className="font-heavy">{t("socialProofRating")}</span>
        </div>
        <p className="mt-m text-body-m">{t("socialProofTrusted")}</p>
      </ProofSurface>

      <Carousel
        setApi={setCarouselApi}
        opts={{ align: "start", loop: true }}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        className={cn("select-none", SHADOW_ROOM.window)}
      >
        {/* The room of each slide also keeps the next card out of the window. */}
        <CarouselContent className={SHADOW_ROOM.track}>
          {reviews.map((review, index) => (
            <CarouselItem
              key={review.id}
              className={SHADOW_ROOM.slide}
              aria-hidden={index !== activeIndex}
            >
              {/* The quote keeps a looser line than Body XL (leading-relaxed): an
                  override of its text style, kept in analyze-styles.mjs. */}
              <ProofSurface
                as="figure"
                frame={LOOK.reviews.frame}
                className={LOOK.reviews.card}
                edgeFade
              >
                <blockquote className="text-body-xl leading-relaxed font-medium">
                  &ldquo;{t(`${review.id}Quote`)}&rdquo;
                </blockquote>
                <figcaption className="mt-xxl">
                  <a
                    href={review.shopUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${t("visitShop")} — ${review.name}`}
                    // Hidden slides are aria-hidden: keep their link out of the Tab order too.
                    tabIndex={index === activeIndex ? undefined : -1}
                    className="group focus-visible:ring-ring inline-flex items-center gap-l corner-m outline-none focus-visible:ring-2"
                  >
                    <span
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden",
                        "corner-l p-xxs",
                        "shadow-card bg-white",
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={review.logo}
                        alt=""
                        className="h-full w-full corner-l object-cover"
                        loading="lazy"
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-heavy">{review.name}</span>
                      <span
                        className={cn("flex items-center gap-xs text-body-m", LOOK.reviews.muted)}
                      >
                        {t(`${review.id}Role`)}
                        <ArrowUpRight className="h-3.5 w-3.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" />
                      </span>
                    </span>
                  </a>
                </figcaption>
              </ProofSurface>
            </CarouselItem>
          ))}
        </CarouselContent>

        <div className="mt-xxl flex justify-center">
          <div className="flex items-center gap-xs px-l py-m">
            {reviews.map((review, index) => (
              <button
                key={review.id}
                type="button"
                aria-label={review.name}
                aria-current={index === activeIndex}
                onClick={() => carouselApi?.scrollTo(index)}
                className={cn(
                  "relative h-1.5",
                  "corner-full",
                  "transition-all duration-300 outline-none",
                  "focus-visible:ring-ring",
                  "after:absolute after:top-1/2 after:left-1/2 after:size-4 after:-translate-x-1/2 after:-translate-y-1/2 after:content-['']",
                  "focus-visible:ring-2",
                  DOT,
                  index === activeIndex ? cn("w-6", DOT_ACTIVE) : cn("w-1.5", DOT_IDLE),
                )}
              />
            ))}
          </div>
        </div>
      </Carousel>

      <ProofSurface frame={LOOK.perks.frame} className={cn("space-y-l", LOOK.perks.card)}>
        {perks.map((perk) => (
          <div key={perk} className="flex items-center gap-l">
            <span
              className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center",
                "corner-full",
                "bg-background text-primary-ink shadow-card",
              )}
            >
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
            <span className="text-body-m">{t(perk)}</span>
          </div>
        ))}
      </ProofSurface>
    </div>
  );
};
