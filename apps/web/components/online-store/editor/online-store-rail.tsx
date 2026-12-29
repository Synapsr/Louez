"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import {
  ONLINE_STORE_SECTIONS,
  ONLINE_STORE_SECTION_ICONS,
  type OnlineStoreSection,
  getOnlineStoreSectionHref,
} from "../online-store.constants";

interface OnlineStoreRailProps {
  section: OnlineStoreSection;
  /** Sections holding a field the last save refused, until it is fixed. */
  invalidSections: readonly OnlineStoreSection[];
}

/**
 * The five sections, in the order a visitor meets them. A vertical rail
 * beside the panel from `lg`, a horizontal strip above it on narrower
 * screens, where the five wrap onto a second line rather than scroll
 * sideways; the active section is the one whose page the sketch draws.
 * A section holding an invalid field carries a red dot, named for screen
 * readers.
 */
export const OnlineStoreRail = ({ section, invalidSections }: OnlineStoreRailProps) => {
  const t = useTranslations("dashboard.onlineStore");

  return (
    <nav
      aria-label={t("railLabel")}
      className={cn(
        "flex shrink-0 flex-wrap gap-xs",
        "edge-b-s px-m py-m",
        "lg:w-56 lg:flex-nowrap lg:flex-col lg:overflow-y-auto lg:edge-r-s lg:edge-b-none lg:px-l lg:py-xl",
      )}
    >
      {ONLINE_STORE_SECTIONS.map((id) => {
        const Icon = ONLINE_STORE_SECTION_ICONS[id];
        const active = id === section;
        const invalid = invalidSections.includes(id);

        return (
          <Link
            key={id}
            href={getOnlineStoreSectionHref(id)}
            data-leave-guard="off"
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex shrink-0 items-center gap-l",
              "corner-m px-l py-m",
              "text-body-m font-medium",
              "transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:items-start lg:py-l",
              active
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="size-4 shrink-0 lg:mt-xxs" />
            <span className="flex flex-col">
              <span className="flex items-center gap-s whitespace-nowrap">
                {t(`sections.${id}.label`)}
                {invalid ? (
                  <>
                    <span
                      aria-hidden
                      data-slot="online-store-rail-error"
                      className="size-2 shrink-0 corner-full bg-destructive"
                    />
                    <span className="sr-only">{t("sectionHasErrors")}</span>
                  </>
                ) : null}
              </span>
              <span className="hidden text-body-s font-regular text-muted-foreground lg:block">
                {t(`sections.${id}.description`)}
              </span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
};
