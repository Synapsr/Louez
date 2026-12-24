import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getFormatter, getTranslations } from "next-intl/server";

import { partnerMonthSchema } from "@louez/api/contracts/partners";
import { getPartnerSpace } from "@louez/api/services/partner-space";
import { Badge, Card, CardPanel, Logo } from "@louez/ui";
import { Chip } from "@louez/ui/components/chip";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { Stat, StatDescription, StatLabel, StatValue } from "@louez/ui/components/stat";
import { cn, formatCurrency } from "@louez/utils";

import { PartnerSpaceHeader } from "@/components/partners/partner-space-header";
import { PartnerSpaceLink } from "@/components/partners/partner-space-link";
import { PartnerSpaceQuickActions } from "@/components/partners/partner-space-quick-actions";
import { PartnerSpaceNotifications } from "@/components/partners/partner-space-notifications";
import { PartnerSpaceSection } from "@/components/partners/partner-space-section";
import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";
import { partnerLinkUrl } from "@/lib/partners/util.partner-link";
import { getStorefrontUrl } from "@/lib/storefront-url";
import {
  DEFAULT_STORE_THEME,
  buildStoreThemeStyle,
  getStoreThemeClassName,
} from "@/lib/theme/util.store-theme";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("partnerSpace");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

const STATE_BADGE = { upcoming: "pending", due: "success", cancelled: "tertiary" } as const;

/**
 * A partner's own space, without an account (Liens partenaires): where it
 * stands with the store (to receive, coming, received), its recent activity,
 * its link and poster, a month's detail, and the e-mails it wants. Found by
 * the secret the store sends; nothing on it names a customer.
 */
export default async function PartnerSpacePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { token } = await params;
  const query = await searchParams;
  const month = partnerMonthSchema.safeParse(query.month);
  const space = await getPartnerSpace(token, month.success ? month.data : undefined);
  if (!space) notFound();

  const t = await getTranslations("partnerSpace");
  const format = await getFormatter();
  const { intl: formatLocale } = await getRequestFormatLocale();
  const money = (amount: number) => formatCurrency(amount, space.currency, formatLocale);
  const monthLabel = (value: string) => {
    const [year, index] = value.split("-").map(Number);
    return format.dateTime(new Date(Date.UTC(year, index - 1, 1)), {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  };
  const day = (date: Date) =>
    format.dateTime(date, { day: "numeric", month: "long", timeZone: space.store.timezone });
  const rule =
    space.partner.rule.type === "percent"
      ? t("rule.percent", { value: String(space.partner.rule.value) })
      : t("rule.fixed", { value: money(space.partner.rule.value) });
  const storeUrl = getStorefrontUrl(space.store.slug, "/");
  const link = partnerLinkUrl(storeUrl, space.partner.code);
  // The store's own look, as on its storefront: its colour, light or dark.
  const theme = {
    mode: space.store.theme.mode,
    primaryColor: space.store.theme.primaryColor ?? DEFAULT_STORE_THEME.primaryColor,
  };
  const themeStyle = buildStoreThemeStyle(theme);
  const logoUrl =
    theme.mode === "dark" && space.store.darkLogoUrl
      ? space.store.darkLogoUrl
      : space.store.logoUrl;
  // The partner's link and poster, in the banner and in their own section.
  const poster = {
    storeName: space.store.name,
    link,
    code: space.partner.code,
    partnerName: space.partner.name,
    accentColor: theme.primaryColor,
    logoUrl: space.store.logoUrl,
  };
  const tiles = [
    { key: "toReceive", amount: space.overview.toReceive, strong: true },
    { key: "upcoming", amount: space.overview.upcoming, strong: false },
    { key: "received", amount: space.overview.received, strong: false },
  ] as const;

  return (
    <div
      className={cn(
        "bg-background text-foreground min-h-screen",
        getStoreThemeClassName(theme.mode),
      )}
    >
      {themeStyle ? <style>{themeStyle}</style> : null}
      {/* As on the storefront: the store's mode on <html> too, so what opens
          above the page (the poster dialog, the toasts) wears it as well. */}
      <script>{`document.documentElement.classList.toggle("dark",${theme.mode === "dark"})`}</script>
      <PartnerSpaceHeader
        storeName={space.store.name}
        storeUrl={storeUrl}
        logoUrl={logoUrl}
        heroImage={space.store.heroImage}
        eyebrow={t("eyebrow", { store: space.store.name })}
        title={t("title", { partner: space.partner.name })}
        intro={`${t("howItWorks", { rule, days: space.attributionDays })}${
          space.partner.perkCode ? ` ${t("perk", { code: space.partner.perkCode })}` : ""
        }`}
        visitStore={t("visitStore")}
        actions={space.partner.archived ? undefined : <PartnerSpaceQuickActions {...poster} />}
      />

      <main className="mx-auto max-w-2xl space-y-[calc(var(--space-xxl)*4/3)] px-xl pt-[calc(var(--space-xxl)*4/3)] pb-[calc(var(--space-xxl)*2)]">
        {space.partner.archived && (
          <Card>
            <CardPanel className="p-xl text-body-m">{t("archived")}</CardPanel>
          </Card>
        )}

        <div className="grid grid-cols-3 gap-l">
          {tiles.map((tile) => (
            <Card
              key={tile.key}
              className={cn(
                "shadow-card",
                tile.strong && "bg-primary text-primary-foreground border-primary",
              )}
            >
              <CardPanel className="p-l sm:p-xl">
                <Stat className="gap-xs" density={tile.strong ? "default" : "compact"}>
                  {/* On the store's colour the label keeps the full foreground: at 85 % it fell
                      under 4.5:1 (4.25:1 on #0F766E, 3.75:1 on the default blue). */}
                  <StatLabel
                    className={cn("font-regular sm:text-body-s", tile.strong && "text-current")}
                  >
                    {t(`overview.${tile.key}.label`)}
                  </StatLabel>
                  <StatValue>{money(tile.amount)}</StatValue>
                  <StatDescription
                    className={cn(
                      "hidden whitespace-normal sm:block",
                      tile.strong && "text-current",
                    )}
                  >
                    {t(`overview.${tile.key}.hint`)}
                  </StatDescription>
                </Stat>
              </CardPanel>
            </Card>
          ))}
        </div>

        <PartnerSpaceSection title={t("activity.title")}>
          {space.activity.length === 0 ? (
            <p className="text-muted-foreground text-body-m">{t("activity.empty")}</p>
          ) : (
            <ul className="divide-y">
              {space.activity.map((entry, index) => (
                <li
                  key={`${entry.kind}-${entry.at.getTime()}-${index}`}
                  className={cn(
                    "flex items-center justify-between gap-l",
                    "py-l",
                    "text-body-m",
                    "first:pt-zero last:pb-zero",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {entry.kind === "booking"
                        ? t("activity.booking")
                        : t("activity.payout", { month: monthLabel(entry.month) })}
                    </span>
                    <span className="text-muted-foreground block">
                      {entry.kind === "booking"
                        ? t("activity.bookingWhen", {
                            date: day(entry.at),
                            end: day(entry.endDate),
                          })
                        : t("activity.payoutWhen", { date: day(entry.at) })}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-m">
                    <span
                      className={cn(
                        "font-medium tabular-nums",
                        entry.kind === "booking" &&
                          entry.state === "cancelled" &&
                          "text-muted-foreground line-through",
                      )}
                    >
                      {entry.kind === "booking" ? money(entry.commission) : money(entry.amount)}
                    </span>
                    {entry.kind === "booking" ? (
                      <Badge variant={STATE_BADGE[entry.state]}>{t(`states.${entry.state}`)}</Badge>
                    ) : (
                      <Badge variant="success">{t("states.paid")}</Badge>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </PartnerSpaceSection>

        {!space.partner.archived && (
          <PartnerSpaceSection title={t("link.title")} description={t("link.description")}>
            <PartnerSpaceLink {...poster} />
          </PartnerSpaceSection>
        )}

        <PartnerSpaceSection title={t("months.title")}>
          <div className="space-y-xl">
            <nav
              className="-mx-xs flex gap-xs overflow-x-auto pb-xs"
              aria-label={t("months.title")}
            >
              {space.months.map((value) => (
                <Chip
                  key={value}
                  render={<Link href={`?month=${value}`} scroll={false} />}
                  size="sm"
                  selected={value === space.month}
                  className="shrink-0"
                  aria-current={value === space.month ? "page" : undefined}
                >
                  {/* A flex item: the chip itself is a flex box, where ::first-letter does not apply. */}
                  <span className="first-letter:uppercase">{monthLabel(value)}</span>
                </Chip>
              ))}
            </nav>
            <DescriptionList layout="grid" className="grid-cols-3 gap-l sm:grid-cols-3">
              {(["due", "paid", "remaining"] as const).map((key) => (
                <DescriptionItem key={key} className="gap-zero">
                  <DescriptionTerm className="text-body-s">{t(`months.${key}`)}</DescriptionTerm>
                  <DescriptionDetails className="text-body-l font-heavy tabular-nums">
                    {money(space.totals[key])}
                  </DescriptionDetails>
                </DescriptionItem>
              ))}
            </DescriptionList>
            {space.totals.upcoming > 0 && (
              <p className="text-muted-foreground text-body-m">
                {t("months.upcoming", { amount: money(space.totals.upcoming) })}
              </p>
            )}
            {space.bookings.length === 0 ? (
              <p className="text-muted-foreground text-body-m">{t("months.empty")}</p>
            ) : (
              <ul className="divide-y edge-t-s">
                {space.bookings.map((booking, index) => (
                  // No id here on purpose: nothing on this page names a reservation.
                  <li
                    key={`${booking.endDate.getTime()}-${index}`}
                    className="flex items-center justify-between gap-l py-l text-body-m"
                  >
                    <span>{t("months.rentalEnds", { date: day(booking.endDate) })}</span>
                    <span className="flex items-center gap-m">
                      <span
                        className={cn(
                          "font-medium tabular-nums",
                          booking.state === "cancelled" && "text-muted-foreground line-through",
                        )}
                      >
                        {money(booking.commission)}
                      </span>
                      <Badge variant={STATE_BADGE[booking.state]}>
                        {t(`states.${booking.state}`)}
                      </Badge>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </PartnerSpaceSection>

        <PartnerSpaceSection
          title={t("notifications.title")}
          description={t("notifications.description")}
        >
          <PartnerSpaceNotifications token={token} initial={space.notifications} />
        </PartnerSpaceSection>

        <footer className="text-muted-foreground space-y-xl text-body-s">
          <div className="space-y-xs">
            <p>{t("rules")}</p>
            <p>{t("paidBy", { store: space.store.name })}</p>
          </div>
          <p className="text-foreground">
            <a
              href={storeUrl}
              target="_blank"
              rel="noopener"
              className="font-medium hover:underline"
            >
              {space.store.name}
            </a>
            {space.store.address && ` · ${space.store.address}`}
          </p>
          <p className="flex items-center gap-s">
            {t("poweredBy")}
            <Logo className="h-3.5 w-auto" />
          </p>
        </footer>
      </main>
    </div>
  );
}
