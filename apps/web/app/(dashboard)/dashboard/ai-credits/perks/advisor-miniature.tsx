"use client";

import type { CSSProperties } from "react";

import { MessageCircleQuestionIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { AdvisorAssistantAvatar } from "@/components/storefront/advisor/advisor-assistant-avatar";
import { AdvisorTypingIndicator } from "@/components/storefront/advisor/advisor-typing-indicator";

import styles from "./perks.module.css";
import { storeColorVariables, storeInitial } from "./util.perks";

export interface AdvisorMiniatureProps {
  storeName: string;
  logoUrl: string | null;
  primaryColor: string;
  welcomeMessage: string | null;
}

const PRODUCT_SLOTS = ["a", "b", "c", "d"] as const;

/**
 * The advisor as the store's customers meet it, in miniature: the storefront
 * in outline behind, the open panel with the store's name and its welcome
 * message, the "Demander conseil" launcher in the store's colour. A picture:
 * hidden from assistive tech, nothing to focus, no request but the logo.
 *
 * `.light` and the store's variables are set on the storefront's layer, as
 * the storefront does on its root, so a light store stays light in the dark
 * dashboard: that layer is styled with tokens only (`dark:` would still match
 * inside).
 */
export const AdvisorMiniature = ({
  storeName,
  logoUrl,
  primaryColor,
  welcomeMessage,
}: AdvisorMiniatureProps) => {
  const t = useTranslations("storefront.advisor");
  // Runtime tenant colour, with the ink that reads best on it.
  const style = storeColorVariables(primaryColor) as CSSProperties;

  return (
    <div
      aria-hidden
      className="bg-well dark:bg-photo-ground @container/advisor-mini relative isolate aspect-4/3 overflow-hidden rounded-xl select-none"
    >
      {/* The ground is the dashboard's (as behind the photo tile); the
          storefront inside wears its own palette. */}
      <div
        style={style}
        className="light text-foreground absolute inset-0 [font-family:var(--font-sans)]"
      >
        {/* The storefront behind the panel: its products, in outline. */}
        <div className="absolute inset-3 grid grid-cols-2 gap-2 opacity-70">
          {PRODUCT_SLOTS.map((slot) => (
            <span key={slot} className="bg-background shadow-card rounded-lg" />
          ))}
        </div>

        <div className="bg-popover text-popover-foreground shadow-overlay absolute right-3 bottom-13 flex w-[74%] flex-col gap-2 rounded-xl p-2.5">
          <div className="flex min-w-0 items-center gap-1.5">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-5 w-auto max-w-16 shrink-0 object-contain"
              />
            ) : (
              <span className="bg-primary text-primary-foreground flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold">
                {storeInitial(storeName)}
              </span>
            )}
            <span className="truncate text-[11px] leading-tight font-semibold">{storeName}</span>
          </div>

          {/* One cell for both states: the message rests, the dots come and go. */}
          <div className="grid *:[grid-area:1/1]">
            <div className={styles.welcome}>
              <div className="flex items-start">
                <AdvisorAssistantAvatar />
                <p className="line-clamp-2 min-w-0 pt-0.5 text-[11px] leading-snug @[14rem]/advisor-mini:line-clamp-3 @[16rem]/advisor-mini:line-clamp-5 @[18rem]/advisor-mini:line-clamp-6">
                  {welcomeMessage?.trim() || t("welcome")}
                </p>
              </div>
            </div>
            <div className={styles.typing}>
              <AdvisorTypingIndicator />
            </div>
          </div>
        </div>

        <span className="bg-primary text-primary-foreground shadow-raised absolute right-3 bottom-3 inline-flex h-8 items-center gap-1.5 rounded-full ps-2.5 pe-3 text-[11px] font-semibold">
          <MessageCircleQuestionIcon className="size-3.5" />
          {t("open")}
        </span>
      </div>
    </div>
  );
};
