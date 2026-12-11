"use client";

import { useRef, useState, type ReactNode } from "react";

import Link from "next/link";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Card, CardHeader, CardPanel, CardTitle } from "@louez/ui";
import { cn } from "@louez/utils";

import { AI_DOT, AI_FOCUS, AI_LINK } from "@/components/dashboard/ai-credits/ai-tone";

import { AdvisorMiniature } from "./perks/advisor-miniature";
import { PhotoCompare } from "./perks/photo-compare";
import { VoiceMiniature } from "./perks/voice-miniature";

interface AiCreditsPerksProps {
  advisorEnabled: boolean;
  voiceEnabled: boolean;
  /** Tariffs in credits; 0 = not billed (or not sold) on this deployment. */
  photoCredits: number;
  bgRemovalCredits: number;
  voiceCreditsPerMinute: number;
  numberRentalCredits: number;
  /** The storefront advisor as customers see it, for the advisor tile's miniature. */
  advisorPreview: {
    storeName: string;
    logoUrl: string | null;
    primaryColor: string;
    welcomeMessage: string | null;
  };
}

/**
 * What credits unlock, for the merchant who does not use AI yet as much as
 * for the one who does: each use shown as customers meet it (the advisor in
 * the store's colours, a call, a photo before and after), what it costs,
 * whether it is on, and where to turn it on. No figures here: the month's
 * spending lives in the history, so the pitch never mixes with the data.
 *
 * One list, two shapes, chosen by the card's own width (`@container/perks`):
 * a swipeable row with a position marker under it on a phone, three tiles
 * side by side from a tablet up.
 */
export const AiCreditsPerks = ({
  advisorEnabled,
  voiceEnabled,
  photoCredits,
  bgRemovalCredits,
  voiceCreditsPerMinute,
  numberRentalCredits,
  advisorPreview,
}: AiCreditsPerksProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const tNav = useTranslations("dashboard.navigation");
  const tProduct = useTranslations("dashboard.products.form");
  const tVoice = useTranslations("dashboard.settings.aiVoiceAgent.setup");

  const listRef = useRef<HTMLUListElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const perks: {
    key: string;
    visual: ReactNode;
    title: string;
    description: string;
    rates: (string | null)[];
    enabled: boolean;
    href: string;
    link: string;
  }[] = [
    {
      key: "advisor",
      visual: <AdvisorMiniature {...advisorPreview} />,
      title: t("page.perkAdvisorTitle"),
      description: t("page.perkAdvisorDescription"),
      rates: [t("topup.rateConversations")],
      enabled: advisorEnabled,
      href: "/dashboard/ai-assistant/advisor",
      link: tNav("aiAdvisor"),
    },
    {
      key: "voice",
      visual: <VoiceMiniature />,
      title: t("page.perkVoiceTitle"),
      description: t("page.perkVoiceDescription"),
      rates: [
        voiceCreditsPerMinute > 0
          ? tVoice("perMinuteChip", { credits: voiceCreditsPerMinute })
          : null,
        numberRentalCredits > 0 ? tVoice("rentalChip", { credits: numberRentalCredits }) : null,
      ],
      enabled: voiceEnabled,
      href: "/dashboard/ai-assistant/voice",
      link: tNav("aiVoice"),
    },
    {
      key: "photos",
      visual: <PhotoCompare />,
      title: t("page.perkImagesTitle"),
      description: t("page.perkImagesDescription"),
      rates: [
        photoCredits > 0 ? tProduct("aiCreditsPerImage", { count: photoCredits }) : null,
        bgRemovalCredits > 0
          ? tProduct("aiCreditsBgRemoval", { count: bgRemovalCredits })
          : tProduct("aiCreditsBgRemovalFree"),
      ],
      // Photos are enhanced one by one, on demand: there is nothing to turn on.
      enabled: false,
      href: "/dashboard/products",
      link: tNav("products"),
    },
  ];

  // The phone's row: the tile whose left edge is nearest the row's is current.
  const handleScroll = () => {
    const list = listRef.current;
    if (!list) return;
    const distances = Array.from(list.children, (item) =>
      Math.abs((item as HTMLElement).offsetLeft - list.scrollLeft),
    );
    setActiveIndex(distances.indexOf(Math.min(...distances)));
  };

  const scrollTo = (index: number) => {
    listRef.current?.children[index]?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "start",
    });
  };

  return (
    // The page's other cards: the same header and padding (CardHeader/CardTitle).
    <Card className="@container/perks min-w-0">
      <CardHeader>
        <CardTitle render={<h2 />}>{t("page.pitchTitle")}</CardTitle>
      </CardHeader>
      <CardPanel className="flex flex-col gap-l">
        <ul
          ref={listRef}
          onScroll={handleScroll}
          // Scrollable on a phone: reachable and scrollable with the keyboard.
          tabIndex={0}
          aria-label={t("page.pitchTitle")}
          className={cn(
            // `relative`: the tiles' offsets are measured from the row itself.
            "relative corner-l outline-none focus-visible:ring-[3px]",
            AI_FOCUS,
            // Phone: a swipeable row that bleeds to the card's edges. The
            // bottom padding keeps the links' focus halo inside the scroller.
            "flex gap-xl overflow-x-auto overscroll-x-contain [scrollbar-width:none]",
            "-mx-xl scroll-px-4 px-xl pb-xs",
            "snap-x snap-mandatory",
            "sm:-mx-xxl sm:scroll-px-5 sm:px-xxl [&::-webkit-scrollbar]:hidden",
            // Tablet up: three tiles side by side.
            "@3xl/perks:mx-zero @3xl/perks:grid @3xl/perks:grid-cols-3 @3xl/perks:gap-xxl @3xl/perks:overflow-visible @3xl/perks:px-zero",
          )}
        >
          {perks.map(({ key, visual, title, description, rates, enabled, href, link }) => (
            <li
              key={key}
              className={cn(
                "flex w-[80%] shrink-0 flex-col gap-m",
                "snap-start",
                "@lg/perks:w-[46%] @3xl/perks:w-auto",
              )}
            >
              <div className="mb-xs">{visual}</div>
              <div className="flex flex-wrap items-center gap-x-m gap-y-xs">
                <p className="text-body-m font-heavy">{title}</p>
                {enabled && (
                  <Badge variant="success" size="sm">
                    {t("page.perkEnabled")}
                  </Badge>
                )}
              </div>
              <p className="text-muted-foreground text-body-m">{description}</p>
              <p className="text-muted-foreground text-body-s">
                {rates.filter(Boolean).join(" · ")}
              </p>
              <div className="mt-auto pt-xs">
                <Link
                  href={href}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-xs",
                    "corner-s",
                    "text-body-m font-medium",
                    "outline-none",
                    "focus-visible:ring-[3px] @3xl/perks:min-h-0",
                    AI_LINK,
                    AI_FOCUS,
                  )}
                >
                  {link}
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </div>
            </li>
          ))}
        </ul>

        {/* Where the phone's row stands; each dot also jumps to its tile (44px targets). */}
        <div className="-my-l flex justify-center @3xl/perks:hidden">
          {perks.map(({ key, title }, index) => (
            <button
              key={key}
              type="button"
              onClick={() => scrollTo(index)}
              aria-label={title}
              aria-current={index === activeIndex ? "true" : undefined}
              className={cn(
                "flex size-11 items-center justify-center corner-full outline-none focus-visible:ring-[3px]",
                AI_FOCUS,
              )}
            >
              <span
                className={cn(
                  "block h-1.5 corner-full transition-all duration-200 motion-reduce:transition-none",
                  index === activeIndex ? cn(AI_DOT, "w-4") : "bg-muted-foreground/75 w-1.5",
                )}
              />
            </button>
          ))}
        </div>
      </CardPanel>
    </Card>
  );
};
