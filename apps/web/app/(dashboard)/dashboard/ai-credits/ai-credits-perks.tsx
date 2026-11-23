"use client";

import { useRef, useState } from "react";

import Link from "next/link";

import { ArrowRight, Check, ImagePlus, MessagesSquare, PhoneCall, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Card, CardPanel } from "@louez/ui";
import { cn } from "@louez/utils";

import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";

interface AiCreditsPerksProps {
  advisorEnabled: boolean;
  voiceEnabled: boolean;
  /** Tariffs in credits; 0 = not billed (or not sold) on this deployment. */
  photoCredits: number;
  bgRemovalCredits: number;
  voiceCreditsPerMinute: number;
  numberRentalCredits: number;
  /** The dashboard chat exists on this deployment (it never spends credits). */
  assistantAvailable: boolean;
}

/**
 * The informative side of the wallet, for the merchant who does not use AI
 * yet as much as for the one who does: what credits unlock, what each use
 * costs, whether it is on, where to turn it on, and what is never charged.
 *
 * One list, three shapes, chosen by the page's width (`@container/credits`):
 * a column beside the wallet on a wide page, three tiles on a tablet, and a
 * swipeable row on a phone, with a position marker under it.
 */
export const AiCreditsPerks = ({
  advisorEnabled,
  voiceEnabled,
  photoCredits,
  bgRemovalCredits,
  voiceCreditsPerMinute,
  numberRentalCredits,
  assistantAvailable,
}: AiCreditsPerksProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const tNav = useTranslations("dashboard.navigation");
  const tProduct = useTranslations("dashboard.products.form");
  const tVoice = useTranslations("dashboard.settings.aiVoiceAgent.setup");

  const listRef = useRef<HTMLUListElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const perks = [
    {
      key: "advisor",
      icon: MessagesSquare,
      title: t("page.perkAdvisorTitle"),
      description: t("page.perkAdvisorDescription"),
      rates: [t("topup.rateConversations")],
      enabled: advisorEnabled,
      href: "/dashboard/ai-assistant/advisor",
      link: tNav("aiAdvisor"),
    },
    {
      key: "voice",
      icon: PhoneCall,
      title: t("page.perkVoiceTitle"),
      description: t("page.perkVoiceDescription"),
      rates: [
        voiceCreditsPerMinute > 0 ? tVoice("perMinuteChip", { credits: voiceCreditsPerMinute }) : null,
        numberRentalCredits > 0 ? tVoice("rentalChip", { credits: numberRentalCredits }) : null,
      ],
      enabled: voiceEnabled,
      href: "/dashboard/ai-assistant/voice",
      link: tNav("aiVoice"),
    },
    {
      key: "photos",
      icon: ImagePlus,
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

  const reassurances = [
    t("page.pitchFootnote"),
    t("page.reassuranceNoDebit"),
    assistantAvailable ? t("page.reassuranceAssistant") : null,
  ].filter((line): line is string => line !== null);

  // The phone's row: the card whose left edge is nearest the row's is current.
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
    <Card className="min-w-0">
      <CardPanel className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <DashboardIconTile icon={Sparkles} accent="primary" />
          <h3 className="text-base leading-snug font-semibold">{t("page.pitchTitle")}</h3>
        </div>

        <ul
          ref={listRef}
          onScroll={handleScroll}
          // Scrollable on a phone: reachable and scrollable with the keyboard.
          tabIndex={0}
          aria-label={t("page.pitchTitle")}
          className={cn(
            // `relative`: the cards' offsets are measured from the row itself.
            "focus-visible:ring-ring/50 relative rounded-xl outline-none focus-visible:ring-[3px]",
            // Phone: a swipeable row that bleeds to the card's edges.
            "-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 [scrollbar-width:none] sm:-mx-5 sm:scroll-px-5 sm:px-5 [&::-webkit-scrollbar]:hidden",
            // Tablet: three tiles side by side.
            "@2xl/credits:mx-0 @2xl/credits:grid @2xl/credits:grid-cols-3 @2xl/credits:overflow-visible @2xl/credits:px-0",
            // Beside the wallet: one column, rows split by hairlines.
            "@4xl/credits:divide-border/70 @4xl/credits:grid-cols-1 @4xl/credits:gap-0 @4xl/credits:divide-y",
          )}
        >
          {perks.map(({ key, icon, title, description, rates, enabled, href, link }) => (
            <li
              key={key}
              className={cn(
                "bg-muted/40 flex w-[80%] shrink-0 snap-start flex-col gap-2 rounded-xl p-3.5 @lg/credits:w-[46%]",
                "@2xl/credits:w-auto",
                "@4xl/credits:rounded-none @4xl/credits:bg-transparent @4xl/credits:px-0 @4xl/credits:py-4 @4xl/credits:first:pt-0 @4xl/credits:last:pb-0",
              )}
            >
              <div className="flex items-center gap-2.5">
                <DashboardIconTile icon={icon} accent="primary" size="sm" />
                <p className="min-w-0 flex-1 text-sm leading-snug font-semibold">{title}</p>
              </div>
              <p className="text-muted-foreground text-xs leading-relaxed">{description}</p>
              <p className="text-foreground/80 text-xs font-medium">
                {rates.filter(Boolean).join(" · ")}
              </p>
              <div className="mt-auto flex items-center justify-between gap-2 @2xl/credits:pt-1">
                <Link
                  href={href}
                  className="text-primary-ink hover:text-primary focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-medium outline-none focus-visible:ring-[3px] @2xl/credits:min-h-0"
                >
                  {link}
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
                {enabled && (
                  <Badge variant="success" size="sm">
                    {t("page.perkEnabled")}
                  </Badge>
                )}
              </div>
            </li>
          ))}
        </ul>

        {/* Where the phone's row stands; each dot also jumps to its card. */}
        <div className="-my-2 flex justify-center @2xl/credits:hidden">
          {perks.map(({ key, title }, index) => (
            <button
              key={key}
              type="button"
              onClick={() => scrollTo(index)}
              aria-label={title}
              aria-current={index === activeIndex ? "true" : undefined}
              className="group focus-visible:ring-ring/50 flex size-8 items-center justify-center rounded-full outline-none focus-visible:ring-[3px]"
            >
              <span
                className={cn(
                  "block h-1.5 rounded-full transition-all duration-200 motion-reduce:transition-none",
                  index === activeIndex ? "bg-primary w-4" : "bg-muted-foreground/30 w-1.5",
                )}
              />
            </button>
          ))}
        </div>

        <ul className="bg-badge-success-background/40 space-y-2 rounded-xl p-3.5">
          {reassurances.map((line) => (
            <li key={line} className="text-foreground/80 flex items-start gap-2 text-xs leading-relaxed">
              <Check className="text-badge-success-foreground mt-0.5 size-3.5 shrink-0" aria-hidden />
              {line}
            </li>
          ))}
        </ul>
      </CardPanel>
    </Card>
  );
};
