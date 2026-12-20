"use client";

import { ArrowUpRight, Shuffle } from "lucide-react";
import { ProductImage } from "@/components/product/product-image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

import { Button, LogoIcon } from "@louez/ui";
import { DEMO_VERTICAL_KEYS, type DemoVerticalKey } from "@/lib/demo/verticals/types";

import { useBrowserDemoAnalytics } from "./use-browser-demo-analytics";

const covers = {
  velo: "/demo/velo/hero-1.webp",
  ski: "/demo/ski/hero-1.webp",
  evenementiel: "/demo/evenementiel/hero-1.webp",
};

export const DemoPicker = () => {
  const t = useTranslations("demo");
  const router = useRouter();
  const track = useBrowserDemoAnalytics();
  const locale = useLocale();
  const href = (trade: DemoVerticalKey) => `/demo?locale=${locale}&trade=${trade}`;
  return (
    <main className="mx-auto flex min-h-svh max-w-4xl flex-col items-center justify-center gap-xxl px-xl py-xxl text-center">
      <LogoIcon size={32} />
      <div className="space-y-m">
        <h1 className="text-display-xs font-heavy text-balance sm:text-display-s">
          {t("browser.welcome")}
        </h1>
        <p className="mx-auto max-w-md text-body-l text-balance text-muted-foreground">
          {t("browser.choose")}
        </p>
      </div>
      <div className="grid w-full gap-l sm:grid-cols-3">
        {DEMO_VERTICAL_KEYS.map((key) => (
          <Link
            className="group flex items-center gap-l corner-xl edge-s bg-card p-s text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring sm:flex-col sm:items-stretch"
            key={key}
            href={href(key)}
            prefetch={false}
            onClick={() =>
              track({ event: "demo_trade_selected", vertical: key, selection: "manual" })
            }
          >
            <div className="relative aspect-square w-20 shrink-0 overflow-hidden corner-l bg-muted sm:aspect-[4/3] sm:w-full">
              <ProductImage
                src={covers[key]}
                alt=""
                priority
                inset={false}
                containerClassName="size-full aspect-auto"
                sizes="(max-width: 639px) 80px, 280px"
                className="object-cover"
              />
            </div>
            <span className="flex flex-1 items-center justify-between gap-m pe-m text-body-l font-medium sm:items-start sm:px-m sm:pb-m">
              {t(`trades.${key}`)}
              <ArrowUpRight
                aria-hidden
                className="size-5 shrink-0 text-muted-foreground group-hover:text-foreground"
              />
            </span>
          </Link>
        ))}
      </div>
      <Button
        variant="tertiary"
        onClick={() => {
          const key = DEMO_VERTICAL_KEYS[Math.floor(Math.random() * DEMO_VERTICAL_KEYS.length)];
          track({ event: "demo_trade_selected", vertical: key, selection: "random" });
          router.push(href(key));
        }}
      >
        <Shuffle aria-hidden />
        {t("browser.random")}
      </Button>
    </main>
  );
};
