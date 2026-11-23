"use client";

import { useRef, useState } from "react";

import Link from "next/link";

import { ArrowRight, Check, ImagePlus, MessagesSquare, PhoneCall } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button, Card, CardPanel } from "@louez/ui";
import { cn } from "@louez/utils";

import type { AiCreditsOffer } from "@/components/dashboard/ai-credits/util.ai-credits-offer";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";

interface AiCreditsPerksProps {
  advisorEnabled: boolean;
  voiceEnabled: boolean;
  /** Tariffs in credits; 0 = not billed (or not sold) on this deployment. */
  photoCredits: number;
  bgRemovalCredits: number;
  voiceCreditsPerMinute: number;
  numberRentalCredits: number;
  /** The plans that include credits every month, cheapest first (empty: none does). */
  plans: AiCreditsOffer[];
  currentPlanSlug: string;
  /** A plan includes more monthly credits than the store's: the note links to the plans. */
  canChangePlan: boolean;
}

/**
 * The informative side of the wallet, for the merchant who does not use AI
 * yet as much as for the one who does: what credits unlock, what each use
 * costs, whether it is on, where to turn it on, the way to discover the
 * assistant, and that only what is used is paid.
 *
 * A section of the page's flow. One list, two shapes, chosen by the page's
 * width (`@container/credits`): a swipeable row of cards with a position
 * marker under it on a phone, three tiles side by side from a tablet up.
 */
export const AiCreditsPerks = ({
  advisorEnabled,
  voiceEnabled,
  photoCredits,
  bgRemovalCredits,
  voiceCreditsPerMinute,
  numberRentalCredits,
  plans,
  currentPlanSlug,
  canChangePlan,
}: AiCreditsPerksProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const tNav = useTranslations("dashboard.navigation");
  const tProduct = useTranslations("dashboard.products.form");
  const tVoice = useTranslations("dashboard.settings.aiVoiceAgent.setup");
  const tPlans = useTranslations("dashboard.settings.subscription.plans.features");
  const tSms = useTranslations("dashboard.sms");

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
        <h3 className="text-base leading-snug font-semibold">{t("page.pitchTitle")}</h3>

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
          )}
        >
          {perks.map(({ key, icon, title, description, rates, enabled, href, link }) => (
            <li
              key={key}
              className={cn(
                "bg-muted/40 flex w-[80%] shrink-0 snap-start flex-col gap-2 rounded-xl p-3.5 @lg/credits:w-[46%]",
                "@2xl/credits:w-auto",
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

        {/* The way to discover the assistant and the reassurance: stacked on
            a phone, side by side once the section is wide. */}
        <div className="flex flex-col gap-4 @2xl/credits:flex-row-reverse @2xl/credits:items-center">
          <Button
            variant="outline"
            className="max-sm:h-11 @2xl/credits:shrink-0"
            render={<Link href="/dashboard/ai-assistant/advisor" />}
          >
            {t("page.pitchSecondaryCta")}
          </Button>

          {/* How credits come: the prepaid ones never expire; the plans that
              include some renew them on the 1st. Without such a plan, main's
              one-line note. */}
          <div className="bg-badge-success-background/40 text-foreground/80 flex items-start gap-2 rounded-xl p-3.5 text-xs leading-relaxed @2xl/credits:flex-1">
            <Check className="text-badge-success-foreground mt-0.5 size-3.5 shrink-0" aria-hidden />
            {plans.length === 0 ? (
              <p>{t("page.pitchFootnote")}</p>
            ) : (
              <div className="min-w-0 space-y-1.5">
                <p className="text-foreground font-medium">{t("page.pitchFootnotePay")}</p>
                <ul className="space-y-1">
                  <li>
                    <span className="text-foreground font-medium">{t("page.prepaidTitle")}</span>
                    {" · "}
                    {t("page.prepaidHint")}
                  </li>
                  {plans.map((plan) => (
                    <li key={plan.slug} className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                      <span>
                        <span className="text-foreground font-medium">{plan.name}</span>
                        {" · "}
                        {tPlans("aiCreditsPerMonth", { count: plan.monthlyCredits })}
                        {" · "}
                        {t("page.monthlyRenewal")}
                      </span>
                      {plan.slug === currentPlanSlug && (
                        <Badge variant="outline" size="sm">
                          {tSms("topup.upsell.currentPlan")}
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
                {canChangePlan && (
                  <Link
                    href="/dashboard/settings/subscription"
                    className="text-primary-ink hover:text-primary focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-1 rounded-sm font-medium outline-none focus-visible:ring-[3px] sm:min-h-0"
                  >
                    {tSms("quota.upgradePlan")}
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      </CardPanel>
    </Card>
  );
};
