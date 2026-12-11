"use client";

import { useLayoutEffect, useState } from "react";

import { CheckCircle2Icon, ClockIcon, FileTextIcon, PackageIcon, XCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";

import { Badge } from "@louez/ui";
import { IconTile, type IconTileProps } from "@louez/ui/components/icon-tile";
import { cn } from "@louez/utils";

import {
  STATUS_CLASSES,
  STATUS_CONFIG,
} from "@/app/(dashboard)/dashboard/reservations/reservations-utils";
import {
  RESERVATION_STATUS_KEYS,
  STATUS_PALETTE_ATTRIBUTE,
  STATUS_PALETTE_PROPOSALS,
  STATUS_PALETTE_QUERY,
  STATUS_PALETTES,
  type ReservationStatusKey,
  type StatusDotKey,
  type StatusPalette,
  statusSchemeStyle,
} from "@/components/dev/status-palettes";
import { getStatusDotClass } from "@/components/dashboard/reservations-timeline/timeline-reservation-bar";
import { CIEL_SKY_CLASS } from "@/components/shared/ciel";
import { RESERVATION_STATUS_BADGE_VARIANT } from "@/components/storefront/account/reservation-status.constants";

import { ContrastValue } from "./contrast-value";
import { DesignSystemGroup } from "./design-system-group";
import { useThemeRevision } from "./use-theme-revision";

type BadgeVariant = (typeof STATUS_CONFIG)[ReservationStatusKey]["badgeVariant"];

/** The dot a back-office status badge draws (badge.tsx, BADGE_STATUS). */
const BADGE_DOT: Record<BadgeVariant, StatusDotKey> = {
  pending: "pending",
  submitted: "quote",
  success: "confirmed",
  progress: "ongoing",
  expired: "done",
  failed: "cancelled",
};

type StorefrontVariant = (typeof RESERVATION_STATUS_BADGE_VARIANT)[ReservationStatusKey];

/**
 * The storefront account's status circle (reservation-status-card.tsx, TILE_TONE), and the
 * reservation tokens its IconTile tone reads (icon-tile.tsx); `muted` reads none.
 */
const STOREFRONT_TILE: Record<
  StorefrontVariant,
  { tone: IconTileProps["tone"]; tokens: ReservationStatusKey | null }
> = {
  pending: { tone: "pending", tokens: "pending" },
  success: { tone: "success", tokens: "confirmed" },
  progress: { tone: "progress", tokens: "ongoing" },
  submitted: { tone: "submitted", tokens: "quote" },
  failed: { tone: "error", tokens: "rejected" },
  tertiary: { tone: "muted", tokens: null },
  expired: { tone: "muted", tokens: null },
};

const STATUS_ICON: Record<ReservationStatusKey, typeof ClockIcon> = {
  pending: ClockIcon,
  quote: FileTextIcon,
  confirmed: CheckCircle2Icon,
  ongoing: PackageIcon,
  completed: CheckCircle2Icon,
  cancelled: XCircleIcon,
  rejected: XCircleIcon,
  declined: XCircleIcon,
};

const PAGES = [
  { label: "Réservations", href: "/dashboard/reservations" },
  { label: "Planning", href: "/dashboard/reservations/calendar" },
  { label: "Accueil", href: "/dashboard" },
] as const;

const linkFor = (id: StatusPalette["id"], path = "") =>
  `${path}?${STATUS_PALETTE_QUERY}=${id}${path ? "" : "#statuts-palettes"}`;

const LINK_CLASS = "text-foreground underline underline-offset-2 hover:no-underline";

/** The palette the dev switcher has on, read off <html>. */
const useActivePalette = () => {
  const revision = useThemeRevision();
  const [active, setActive] = useState<string | null>(null);
  useLayoutEffect(() => {
    // Syncing with the DOM: the switcher sets the attribute after hydration.
    setActive(document.documentElement.getAttribute(STATUS_PALETTE_ATTRIBUTE));
  }, [revision]);
  return active;
};

const PaletteCell = ({
  palette,
  status,
  mode,
  label,
}: {
  palette: StatusPalette;
  status: ReservationStatusKey;
  mode: "light" | "dark";
  label: string;
}) => {
  const badgeVariant = STATUS_CONFIG[status].badgeVariant;
  const dot = BADGE_DOT[badgeVariant];
  const tile = STOREFRONT_TILE[RESERVATION_STATUS_BADGE_VARIANT[status]];
  const Icon = STATUS_ICON[status];
  const watch = `${palette.id}:${mode}`;

  return (
    // The palette is inline: it outweighs the dev stylesheet and whatever the switcher has on.
    <div className="min-w-0 space-y-s" style={statusSchemeStyle(palette.backOffice[mode])}>
      <span
        aria-hidden
        className={cn(
          "sky relative block h-6 overflow-hidden corner-s",
          CIEL_SKY_CLASS[palette.covers[status]],
        )}
      />
      <div
        className={cn(
          "flex h-7 items-center corner-s px-m text-body-s font-medium",
          "shadow-[0_0_0.5px_0.5px_currentColor] dark:shadow-[0_0_1px_0px_currentColor]",
          STATUS_CLASSES[status].background,
          STATUS_CLASSES[status].text,
        )}
      >
        <span className="truncate">Maëlle · 135 €</span>
      </div>
      <div className="flex flex-wrap items-center gap-s">
        <Badge variant={badgeVariant}>{label}</Badge>
        <span className={cn("size-2 shrink-0 corner-full", getStatusDotClass(status))} />
      </div>
      <p className="text-muted-foreground flex flex-wrap gap-x-m gap-y-xxs font-data text-body-xxs">
        <ContrastValue
          label="mots"
          color={`var(--reservation-${status}-text)`}
          ground={["var(--card)", `var(--reservation-${status}-soft)`]}
          minimum={4.5}
          watch={watch}
        />
        <ContrastValue
          label="fond"
          color={`var(--reservation-${status})`}
          ground={["var(--card)"]}
          minimum={3}
          watch={watch}
        />
        <ContrastValue
          label={`point ${dot}`}
          color={`var(--status-dot-${dot})`}
          ground={["var(--muted)"]}
          minimum={3}
          watch={watch}
        />
      </p>
      {/* The storefront's own scope (`.light`, `.dark`), its palette inline on the same element. */}
      <div
        className={cn(
          "bg-card text-foreground flex items-center gap-s corner-m p-xs",
          mode === "dark" ? "light dark" : "light",
        )}
        style={statusSchemeStyle(palette.storefront[mode])}
      >
        <IconTile size="lg" shape="round" tone={tile.tone}>
          <Icon />
        </IconTile>
        <span className="text-muted-foreground min-w-0 font-data text-body-xxs">
          {tile.tokens ? (
            <ContrastValue
              label="boutique"
              color={`var(--reservation-${tile.tokens}-text)`}
              ground={["var(--card)", `var(--reservation-${tile.tokens}-soft)`]}
              minimum={4.5}
              watch={watch}
            />
          ) : (
            "boutique : neutre"
          )}
        </span>
      </div>
    </div>
  );
};

/**
 * Today's reservation status palette and the three proposals side by side, on the real pieces:
 * the status cover's ciel, the planning bar, the back-office badge and the legend dot, the
 * storefront's status circle. Each column wears its palette inline, in the page's mode.
 */
export const StatusPalettesBoard = () => {
  const t = useTranslations("dashboard.reservations");
  const { resolvedTheme } = useTheme();
  const mode = resolvedTheme === "dark" ? "dark" : "light";
  const active = useActivePalette();
  const activeLabel =
    STATUS_PALETTE_PROPOSALS.find((palette) => palette.id === active)?.label ?? "Actuel";

  return (
    <DesignSystemGroup
      id="statuts-palettes"
      title="Palettes de statuts"
      note={
        <>
          Développement seulement : <span className="font-data">?statuts=&lt;id&gt;</span> sur
          n'importe quelle page pose la palette sur toute l'app (liste, planning, fiche, badges,
          points, couvertures, compte client), gardée dans ce navigateur et par domaine (la boutique
          demande son propre ?statuts) jusqu'à{" "}
          <a className={LINK_CLASS} href={linkFor("actuel")}>
            ?statuts=actuel
          </a>
          . Active ici : {activeLabel}. Ratios WCAG mesurés en direct dans le mode de la page : mots
          sur leur lavis (4,5), fond sur la carte et point sur la pierre du badge (3).
        </>
      }
    >
      <ul className="bg-card shadow-card divide-y divide-border corner-l">
        {STATUS_PALETTE_PROPOSALS.map((palette) => (
          <li
            key={palette.id}
            className="flex flex-wrap items-baseline gap-x-l gap-y-xs px-xl py-m"
          >
            <span className="text-body-m w-24 font-medium">{palette.label}</span>
            <span className="text-muted-foreground flex flex-wrap gap-x-m text-body-s">
              <a className={LINK_CLASS} href={linkFor(palette.id)}>
                Ce tableau
              </a>
              {PAGES.map((page) => (
                <a key={page.href} className={LINK_CLASS} href={linkFor(palette.id, page.href)}>
                  {page.label}
                </a>
              ))}
            </span>
          </li>
        ))}
      </ul>

      <div className="bg-card shadow-card overflow-x-auto corner-l">
        <div className="grid min-w-[60rem] grid-cols-[7rem_repeat(4,minmax(0,1fr))] gap-x-l gap-y-xl p-xl">
          <span />
          {STATUS_PALETTES.map((palette) => (
            <div key={palette.id} className="min-w-0 space-y-xs">
              <p className="text-body-m font-medium">
                {palette.label}
                {(active ?? "actuel") === palette.id && (
                  <span className="text-muted-foreground font-regular"> · active</span>
                )}
              </p>
              <p className="text-muted-foreground text-body-xs text-pretty">{palette.idea}</p>
            </div>
          ))}
          {RESERVATION_STATUS_KEYS.map((status) => (
            <div key={status} className="contents">
              <p className="pt-xs font-data text-body-s">{status}</p>
              {STATUS_PALETTES.map((palette) => (
                <PaletteCell
                  key={palette.id}
                  palette={palette}
                  status={status}
                  mode={mode}
                  label={t(`status.${status}`)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      <p className="text-muted-foreground text-body-s text-pretty">
        Écart minimal entre les six points de badge, par jour (ΔE OKLab × 100, mesuré le 10 déc.
        2026 ; sous 3, deux points se confondent) : actuel 2,7 en deutéranopie (devis et en cours),
        ciels 3,2 (confirmée et terminée), graphical 0,9 (attente et annulée : warning et error
        virent au brun), contraste 5,1. Les couvertures de chaque proposition passent aussi sur la
        carte d'état de la fiche (data-status-cover).
      </p>
    </DesignSystemGroup>
  );
};
