"use client";

import { useCallback, useEffect, useState } from "react";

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

import { useInstanceConfig } from "@/components/instance-provider";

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

export const LoginSocialProof = () => {
  const t = useTranslations("auth");
  // The perks are Louez Cloud's: an instance that does not bill shows none.
  const { billingEnabled } = useInstanceConfig();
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
    if (isPaused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const timer = setInterval(() => {
      carouselApi.scrollNext();
    }, ROTATION_MS);

    return () => clearInterval(timer);
  }, [carouselApi, isPaused]);

  return (
    <div className="flex max-w-md flex-col gap-10">
      <div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5" aria-hidden>
            {Array.from({ length: 5 }).map((_, i) => (
              <StarSolidIcon key={i} className="fill-louez-yellow text-louez-yellow h-4 w-4" />
            ))}
          </div>
          <span className="font-semibold">{t("socialProofRating")}</span>
        </div>
        {/* Ink, not muted: muted text falls to 3.4:1 on the sky's darkest blue. */}
        <p className="text-foreground mt-2 text-sm">{t("socialProofTrusted")}</p>
      </div>

      <Carousel
        setApi={setCarouselApi}
        opts={{ align: "start", loop: true }}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        className="select-none"
      >
        {/* A gap between the slides, so the next card never shows at the edge. */}
        <CarouselContent className="-ml-8">
          {reviews.map((review, index) => (
            <CarouselItem key={review.id} className="pl-8" aria-hidden={index !== activeIndex}>
              {/* Glass over the sky, as the site lays its screens on it. A
                  tight shadow: the carousel's viewport would clip a long one. */}
              <figure className="bg-background/70 shadow-card rounded-2xl p-6 ring-1 ring-white/80 backdrop-blur-md dark:ring-white/10">
                <blockquote className="text-xl leading-relaxed font-medium">
                  &ldquo;{t(`${review.id}Quote`)}&rdquo;
                </blockquote>
                <figcaption className="mt-6">
                  <a
                    href={review.shopUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${t("visitShop")} — ${review.name}`}
                    // Hidden slides are aria-hidden: keep their link out of the Tab order too.
                    tabIndex={index === activeIndex ? undefined : -1}
                    className="group focus-visible:ring-ring inline-flex items-center gap-3 rounded-lg outline-none focus-visible:ring-2"
                  >
                    <span className="shadow-card flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-0.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={review.logo}
                        alt=""
                        className="h-full w-full rounded-[12px] object-cover"
                        loading="lazy"
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold">{review.name}</span>
                      <span className="text-muted-foreground flex items-center gap-1 text-sm">
                        {t(`${review.id}Role`)}
                        <ArrowUpRight className="h-3.5 w-3.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" />
                      </span>
                    </span>
                  </a>
                </figcaption>
              </figure>
            </CarouselItem>
          ))}
        </CarouselContent>

        <div className="mt-6 flex items-center justify-center gap-1">
          {reviews.map((review, index) => (
            <button
              key={review.id}
              type="button"
              aria-label={review.name}
              aria-current={index === activeIndex}
              onClick={() => carouselApi?.scrollTo(index)}
              className={cn(
                "focus-visible:ring-ring relative h-1.5 rounded-full transition-all duration-300 outline-none after:absolute after:top-1/2 after:left-1/2 after:size-4 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] focus-visible:ring-2",
                index === activeIndex
                  ? "bg-foreground w-6"
                  : "bg-foreground/55 hover:bg-foreground/75 w-1.5",
              )}
            />
          ))}
        </div>
      </Carousel>

      {billingEnabled && (
        <div className="border-foreground/10 space-y-3 border-t pt-8">
          {perks.map((perk) => (
            <div key={perk} className="flex items-center gap-3">
              <span className="bg-background text-primary-ink shadow-card flex h-5 w-5 shrink-0 items-center justify-center rounded-full">
                <Check className="h-3 w-3" strokeWidth={3} />
              </span>
              <span className="text-foreground text-sm">{t(perk)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
