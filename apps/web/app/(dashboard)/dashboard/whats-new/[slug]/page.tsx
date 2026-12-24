import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";

import { Badge, Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { nativeBackLinkProps } from "@/components/native/util.native-back";
import { isNativeAppRequest } from "@/lib/native/app-context.server";
import { getCurrentStore } from "@/lib/store-context";
import { getWhatsNewBodyHtml } from "@/lib/whats-new.content";
import {
  findWhatsNewAnnouncement,
  parseWhatsNewDate,
  WHATS_NEW_CATEGORIES,
  WHATS_NEW_PAGE_PATH,
} from "@/lib/whats-new.constants";

import { WhatsNewEntryMedia } from "../whats-new-entry-media";
import { WhatsNewEntryAnalytics } from "../whats-new-entry-analytics";
import { WhatsNewSeenMarker } from "../whats-new-seen-marker";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface WhatsNewEntryPageProps {
  params: Promise<{ slug: string }>;
}

/**
 * One announcement, written up like a blog post. The metadata comes from a
 * module constant and the body from `content/whats-new/<slug>/<locale>.md`, so
 * the copy is edited as Markdown rather than as translation keys. An unknown
 * slug is a 404.
 */
export default async function WhatsNewEntryPage({ params }: WhatsNewEntryPageProps) {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const { slug } = await params;
  const announcement = findWhatsNewAnnouncement(slug);

  if (!announcement) {
    notFound();
  }

  const t = await getTranslations("dashboard.whatsNew");
  const format = await getFormatter();
  const locale = await getLocale();
  const bodyHtml = await getWhatsNewBodyHtml(announcement.id, locale, {
    inApp: await isNativeAppRequest(),
  });

  const category = WHATS_NEW_CATEGORIES[announcement.category];
  const title = t(announcement.titleKey);

  return (
    <div className="mx-auto max-w-2xl">
      {/* Turns the last breadcrumb of `/dashboard/whats-new/<id>` into the title. */}
      <DashboardBreadcrumbLabel label={title} />
      <WhatsNewSeenMarker announcementId={announcement.id} />

      <Button
        className="-ml-m"
        render={<Link href={WHATS_NEW_PAGE_PATH} {...nativeBackLinkProps} />}
        size="sm"
        variant="ghost"
      >
        <ArrowLeft className="size-4" />
        {t("backToList")}
      </Button>

      <article className="mt-xxl">
        <header>
          <div className="flex flex-wrap items-center gap-m">
            <Badge variant={category.badgeVariant} size="sm">
              {t(category.labelKey)}
            </Badge>
            <time className="text-muted-foreground text-body-s" dateTime={announcement.date}>
              {format.dateTime(parseWhatsNewDate(announcement.date), {
                dateStyle: "long",
                timeZone: "UTC",
              })}
            </time>
          </div>

          <h1 className="mt-xl text-body-xxl font-heavy text-balance sm:text-display-xs">
            {title}
          </h1>

          <p className="text-muted-foreground mt-l text-body-l text-pretty sm:text-body-l">
            {t(announcement.descriptionKey)}
          </p>
        </header>

        {/* Nothing stands in for a missing demo: the write-up carries the page
            on its own until the video is recorded. */}
        {announcement.media && (
          <WhatsNewEntryMedia
            className="mt-[calc(var(--space-xxl)*4/3)] corner-l edge-s"
            label={title}
            media={announcement.media}
          />
        )}

        {bodyHtml && (
          <div
            className={cn(
              "prose prose-neutral dark:prose-invert mt-[calc(var(--space-xxl)*4/3)] max-w-none",
              "prose-headings:tracking-xs prose-h2:text-body-l prose-h2:font-heavy sm:prose-h2:text-body-xl",
              "prose-p:text-pretty prose-li:text-pretty prose-li:marker:text-muted-foreground",
              // A table must scroll inside itself rather than widen the page.
              "prose-table:block prose-table:overflow-x-auto",
              // Typography wraps inline code in literal backticks; keyboard
              // shortcuts read better as plain chips.
              "prose-code:bg-muted prose-code:text-foreground prose-code:corner-s prose-code:px-s prose-code:py-xxs prose-code:font-medium prose-code:before:content-none prose-code:after:content-none",
            )}
            // Repo-authored Markdown compiled at request time — never user input.
            dangerouslySetInnerHTML={{ __html: bodyHtml }}
          />
        )}

        {announcement.href && (
          <Button
            className="mt-[calc(var(--space-xxl)*4/3)]"
            render={<Link href={announcement.href} />}
          >
            {t("tryIt")}
            <ArrowRight className="size-4" />
          </Button>
        )}

        <WhatsNewEntryAnalytics
          announcementId={announcement.id}
          category={announcement.category}
          hasCta={announcement.href !== undefined}
          hasMedia={announcement.media !== undefined}
          releaseDate={announcement.date}
        />

        <footer className="mt-[calc(var(--space-xxl)*5/3)] edge-t-s pt-xxl">
          <Button
            render={<Link href={WHATS_NEW_PAGE_PATH} {...nativeBackLinkProps} />}
            size="sm"
            variant="outline"
          >
            <ArrowLeft className="size-4" />
            {t("backToList")}
          </Button>
        </footer>
      </article>
    </div>
  );
}
