"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";

import Link from "next/link";

import { AlertTriangle, ArrowLeft, ArrowRight, CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, AlertTitle, Badge, Button, MediaLightbox } from "@louez/ui";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderBack,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import type { ConditionRating } from "@louez/types";
import { cn } from "@louez/utils";

import { nativeBackLinkProps } from "@/components/native/util.native-back";
import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";

interface InspectionPhoto {
  id: string;
  url: string;
  thumbnailUrl: string | null;
  caption: string | null;
}

interface InspectionItem {
  id: string;
  productName: string;
  unitIdentifier: string | null;
  condition: ConditionRating;
  notes: string | null;
  photos: InspectionPhoto[];
}

interface InspectionData {
  id: string;
  type: "departure" | "return";
  status: "draft" | "completed" | "signed";
  hasDamage: boolean;
  notes: string | null;
  createdAt: Date;
  signedAt: Date | null;
  hasSignature: boolean;
  items: InspectionItem[];
}

interface ComparisonViewProps {
  reservationId: string;
  reservationNumber: string;
  customerName: string;
  departure: InspectionData | null;
  return_: InspectionData | null;
  /** A demo (landing page): nothing links out. */
  readOnly?: boolean;
  /** Beside the title (development: the page's dev states). */
  actions?: ReactNode;
}

type Side = "departure" | "return";

const DEFAULT_PHOTO_ASPECT_RATIO = 4 / 3;

const CONDITION_VARIANTS: Record<ConditionRating, "success" | "progress" | "review" | "failed"> = {
  excellent: "success",
  good: "progress",
  fair: "review",
  damaged: "failed",
};

const itemsMatch = (a: InspectionItem, b: InspectionItem) =>
  a.productName === b.productName &&
  (a.unitIdentifier === null && b.unitIdentifier === null
    ? true
    : a.unitIdentifier === b.unitIdentifier);

/** One item across the two inspections (a side is missing when it was not inspected there). */
interface Row {
  key: string;
  departure?: InspectionItem;
  return?: InspectionItem;
}

/**
 * The departure and return inspections of a reservation, compared item by
 * item. Under the title, each side's date and state (or the way to do it).
 * Then a list of the items, a dot on each (red: its condition changed or it
 * came back damaged; green: as it left), and the item chosen shown large
 * beside it: its condition, the photos of the departure and the return side
 * by side, or one side alone to look closer. It opens on the first item that
 * needs a look. Flat on the page, no card.
 */
export function ComparisonView({
  reservationId,
  reservationNumber,
  customerName,
  departure,
  return_,
  readOnly = false,
  actions,
}: ComparisonViewProps) {
  const t = useTranslations("dashboard.settings.inspection");
  const tCommon = useTranslations("common");
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
  // `viewer` outlives `isViewerOpen`: the closing animation flies back to the
  // thumbnail of the photo on screen.
  const [viewer, setViewer] = useState<{
    photos: InspectionPhoto[];
    index: number;
    side: Side;
  } | null>(null);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [aspectRatios, setAspectRatios] = useState<Record<string, number>>({});
  // The same demo photo id can sit on both sides: the key carries the side.
  const thumbnailsRef = useRef(new Map<string, HTMLElement>());

  const resolveViewerSource = useCallback(
    (_index: number, photo: InspectionPhoto) =>
      viewer ? (thumbnailsRef.current.get(`${viewer.side}:${photo.id}`) ?? null) : null,
    [viewer],
  );
  const getViewerAspectRatio = useCallback(
    (photo: InspectionPhoto) => aspectRatios[photo.url] ?? DEFAULT_PHOTO_ASPECT_RATIO,
    [aspectRatios],
  );
  const rememberAspectRatio = (url: string, node: HTMLImageElement) => {
    if (!node.naturalWidth || !node.naturalHeight) return;
    setAspectRatios((current) =>
      current[url] ? current : { ...current, [url]: node.naturalWidth / node.naturalHeight },
    );
  };

  // One row per item: the return's items matched to the departure's, then
  // what only one side holds.
  const rows: Row[] = [];
  for (const item of departure?.items ?? []) rows.push({ key: item.id, departure: item });
  for (const item of return_?.items ?? []) {
    const row = rows.find(
      (candidate) =>
        candidate.departure && !candidate.return && itemsMatch(candidate.departure, item),
    );
    if (row) row.return = item;
    else rows.push({ key: item.id, return: item });
  }
  const bothDone = Boolean(departure && return_);
  /** Its condition moved between the two, or it came back damaged. */
  const needsALook = (row: Row) =>
    Boolean(
      row.return &&
      (row.return.condition === "damaged" ||
        (row.departure && row.departure.condition !== row.return.condition)),
    );
  // The item on show: the first one that needs a look, else the first one.
  const [selectedKey, setSelectedKey] = useState(
    () => (rows.find(needsALook) ?? rows[0])?.key ?? null,
  );
  const selected = rows.find((row) => row.key === selectedKey) ?? rows[0] ?? null;
  // Both sides at once while both exist; one at a time to look closer.
  const [mode, setMode] = useState<"both" | Side>("both");
  const shownSides: Side[] = !bothDone
    ? [departure ? "departure" : "return"]
    : mode === "both"
      ? ["departure", "return"]
      : [mode];

  const nameOf = (item: InspectionItem) => item.productName;
  const dateOf = (date: Date) =>
    formatStoreDate(new Date(date), timezone, "DATE_AT_TIME", formatLocale);
  const conditionOf = (item: InspectionItem) => t(`conditions.${item.condition}`);

  const openPhoto = (photos: InspectionPhoto[], index: number, side: Side) => {
    setViewer({ photos, index, side });
    setIsViewerOpen(true);
  };

  /** A photo that opens the viewer; the thumbnail the viewer flies back to. */
  const photoButton = (
    photo: InspectionPhoto,
    photos: InspectionPhoto[],
    index: number,
    side: Side,
    className: string,
  ) => (
    <button
      key={photo.id}
      data-demo-photo={`${side}-${photo.id}`}
      type="button"
      aria-label={t("wizard.photoPreview")}
      ref={(node) => {
        const key = `${side}:${photo.id}`;
        if (node) thumbnailsRef.current.set(key, node);
        else thumbnailsRef.current.delete(key);
      }}
      onClick={() => openPhoto(photos, index, side)}
      className={cn(
        "bg-muted shrink-0 overflow-hidden edge-s transition-shadow hover:ring-2 hover:ring-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photo.thumbnailUrl || photo.url}
        alt=""
        onLoad={
          photo.thumbnailUrl
            ? undefined
            : (event) => rememberAspectRatio(photo.url, event.currentTarget)
        }
        className="h-full w-full object-cover"
      />
    </button>
  );

  /** Under the title: a side's date and state, or the way to do it. */
  const sideMeta = (inspection: InspectionData | null, side: Side) => {
    const label = side === "departure" ? t("comparison.departure") : t("comparison.return");
    if (!inspection) {
      return (
        <div className="flex flex-wrap items-center gap-m">
          <span className="text-muted-foreground text-body-m">
            {side === "departure"
              ? t("comparison.noDepartureInspection")
              : t("comparison.noReturnInspection")}
          </span>
          {!readOnly && (
            <Button
              size="sm"
              variant="outline"
              render={<Link href={`/dashboard/reservations/${reservationId}/inspection/${side}`} />}
            >
              {side === "departure" ? t("comparison.startDeparture") : t("comparison.startReturn")}
              <ArrowRight />
            </Button>
          )}
        </div>
      );
    }
    return (
      <div className="flex flex-wrap items-center gap-s text-body-m">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">{dateOf(inspection.createdAt)}</span>
        <Badge
          size="sm"
          variant={
            inspection.hasDamage ? "failed" : inspection.status === "signed" ? "success" : "expired"
          }
        >
          {inspection.hasDamage ? t("wizard.damageDetected") : t(`status.${inspection.status}`)}
        </Badge>
      </div>
    );
  };

  /** One side of an item that needs a look: its condition, its photos large, its note. */
  const reviewSide = (item: InspectionItem | undefined, side: Side) => {
    const label = side === "departure" ? t("comparison.departure") : t("comparison.return");
    if (!item) return <div className="text-muted-foreground text-body-m">{label} · —</div>;
    const [first, ...rest] = item.photos;
    return (
      <div className="min-w-0 space-y-s">
        <p className="text-muted-foreground text-body-s">
          {label} · {conditionOf(item)}
        </p>
        {first ? (
          <>
            {photoButton(
              first,
              item.photos,
              0,
              side,
              cn(
                "block aspect-[4/3] w-full corner-l",
                side === "return" && item.condition === "damaged" && "ring-destructive/60 ring-2",
              ),
            )}
            {rest.length > 0 && (
              <div className="flex flex-wrap gap-xs">
                {rest.map((photo, index) =>
                  photoButton(photo, item.photos, index + 1, side, "size-12 corner-s"),
                )}
              </div>
            )}
          </>
        ) : (
          <div className="bg-muted text-muted-foreground flex aspect-[4/3] items-center justify-center corner-l text-body-s">
            {t("comparison.noPhotos")}
          </div>
        )}
        {item.notes && <p className="text-body-m text-pretty">{item.notes}</p>}
      </div>
    );
  };

  const notes = [
    { side: "departure" as const, note: departure?.notes },
    { side: "return" as const, note: return_?.notes },
  ].filter((entry): entry is { side: Side; note: string } => Boolean(entry.note));
  const signed = [departure, return_].filter((inspection): inspection is InspectionData =>
    Boolean(inspection?.hasSignature),
  );

  // Everything that needs a look, listed at once (prod's summary): each opens its item.
  const flaggedRows = bothDone ? rows.filter(needsALook) : [];
  const showsChanges = flaggedRows.length > 0 || Boolean(return_?.hasDamage);
  const reservationHref = `/dashboard/reservations/${reservationId}`;

  return (
    <div className="space-y-xxl">
      {/* The way back to the reservation, above the title (prod's arrow). */}
      {!readOnly && (
        <PageHeaderBack
          data-attr="inspection-compare.back"
          className="-mb-l"
          render={<Link href={reservationHref} {...nativeBackLinkProps} />}
        >
          <ArrowLeft aria-hidden className="size-4" />
          {t("wizard.reservation")} #{reservationNumber}
        </PageHeaderBack>
      )}
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderTitle>{t("comparison.title")}</PageHeaderTitle>
          <PageHeaderDescription>
            {t("wizard.reservation")} #{reservationNumber} · {customerName}
          </PageHeaderDescription>
        </PageHeaderContent>
        {actions && <PageHeaderActions>{actions}</PageHeaderActions>}
      </PageHeader>

      <div className="space-y-s">
        {sideMeta(departure, "departure")}
        {sideMeta(return_, "return")}
      </div>

      {showsChanges && (
        <Alert variant="warning" data-attr="inspection-compare.changes">
          <AlertTriangle />
          <AlertTitle>{t("comparison.changes")}</AlertTitle>
          <AlertDescription>
            {flaggedRows.length > 0 && (
              <ul className="space-y-xxs">
                {flaggedRows.map((row) => {
                  const item = row.return!;
                  return (
                    <li key={row.key}>
                      <button
                        type="button"
                        onClick={() => setSelectedKey(row.key)}
                        className="text-start underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none"
                      >
                        {nameOf(item)}
                        {item.unitIdentifier ? ` ${item.unitIdentifier}` : ""}
                        {" · "}
                        {row.departure && row.departure.condition !== item.condition
                          ? `${conditionOf(row.departure)} → ${conditionOf(item)}`
                          : conditionOf(item)}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {return_?.hasDamage && flaggedRows.length === 0 && <p>{t("wizard.damageDetected")}</p>}
          </AlertDescription>
        </Alert>
      )}

      <div
        data-demo-target="inspection-comparison-desktop"
        className="grid gap-xl md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:gap-xxl"
      >
        {/* The items: a dot for each (red: changed or damaged, green: as it left). */}
        {/* On a phone, a row that scrolls sideways, so the photos stay in view. */}
        <ul
          aria-label={t("comparison.items")}
          className="-mx-l flex gap-xs overflow-x-auto px-l md:mx-zero md:block md:space-y-xxs md:overflow-visible md:px-zero"
        >
          {rows.map((row) => {
            const item = row.return ?? row.departure!;
            const flagged = bothDone && needsALook(row);
            const isSelected = row.key === selected?.key;
            return (
              <li key={row.key} className="shrink-0 md:shrink">
                <button
                  type="button"
                  aria-current={isSelected || undefined}
                  onClick={() => setSelectedKey(row.key)}
                  className={cn(
                    "hover:bg-accent/50 focus-visible:bg-accent/50 flex w-full items-center gap-m corner-m px-m py-s text-start transition-colors outline-none",
                    isSelected && "bg-accent hover:bg-accent",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "size-2 shrink-0 corner-full",
                      !bothDone
                        ? "bg-muted-foreground/40"
                        : flagged
                          ? "bg-destructive"
                          : "bg-success",
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-body-m", isSelected && "font-medium")}>
                      {nameOf(item)}
                    </span>
                    {item.unitIdentifier && (
                      <span className="text-muted-foreground block truncate text-body-s">
                        {item.unitIdentifier}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {/* The item on show, large: its condition, then the photos of each side. */}
        {selected && (
          <section className="min-w-0 space-y-l">
            <div className="flex flex-wrap items-center justify-between gap-m">
              <div className="flex flex-wrap items-center gap-s">
                <h2 className="text-body-l font-medium">
                  {nameOf(selected.return ?? selected.departure!)}
                  {(selected.return ?? selected.departure!).unitIdentifier && (
                    <span className="text-muted-foreground">
                      {" "}
                      {(selected.return ?? selected.departure!).unitIdentifier}
                    </span>
                  )}
                </h2>
                {(() => {
                  const item = selected.return ?? selected.departure!;
                  return (
                    <Badge variant={CONDITION_VARIANTS[item.condition]}>
                      {selected.departure &&
                      selected.return &&
                      selected.departure.condition !== selected.return.condition
                        ? `${conditionOf(selected.departure)} → ${conditionOf(selected.return)}`
                        : conditionOf(item)}
                    </Badge>
                  );
                })()}
              </div>
              {bothDone && (
                <SegmentedControl
                  size="sm"
                  aria-label={t("comparison.title")}
                  value={mode}
                  onValueChange={(value) => setMode(value as typeof mode)}
                >
                  <SegmentedControlItem value="departure">
                    {t("comparison.departure")}
                  </SegmentedControlItem>
                  <SegmentedControlItem value="return">
                    {t("comparison.return")}
                  </SegmentedControlItem>
                  <SegmentedControlItem value="both">
                    {t("comparison.sideBySide")}
                  </SegmentedControlItem>
                </SegmentedControl>
              )}
            </div>
            <div className={cn("grid gap-l md:gap-xl", shownSides.length === 2 && "grid-cols-2")}>
              {shownSides.map((side) => (
                <div key={side} className={cn(shownSides.length === 1 && "max-w-2xl")}>
                  {reviewSide(side === "departure" ? selected.departure : selected.return, side)}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {(notes.length > 0 || signed.length > 0) && (
        <div className="space-y-s edge-t-s border-border/70 pt-l text-body-m">
          {notes.map(({ side, note }) => (
            <p key={side} className="text-pretty">
              <span className="text-muted-foreground">
                {t("wizard.globalNotes")} ·{" "}
                {side === "departure" ? t("comparison.departure") : t("comparison.return")}
              </span>{" "}
              {note}
            </p>
          ))}
          {signed.length > 0 && (
            <p className="text-muted-foreground flex items-center gap-xs">
              {t("wizard.signatureComplete")}
              <CircleCheck aria-hidden className="text-success-ink size-4" />
            </p>
          )}
        </div>
      )}

      {viewer && (
        <MediaLightbox
          items={viewer.photos}
          initialIndex={viewer.index}
          open={isViewerOpen}
          getItemKey={(photo) => photo.id}
          getAspectRatio={getViewerAspectRatio}
          resolveSource={resolveViewerSource}
          onOpenChange={(next) => {
            if (!next) setIsViewerOpen(false);
          }}
          onClosed={() => setViewer(null)}
          labels={{
            dialog: t("wizard.photoPreview"),
            close: tCommon("close"),
            previous: tCommon("previous"),
            next: tCommon("next"),
          }}
          renderItem={({ item }) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.url}
              alt=""
              draggable={false}
              onLoad={(event) => rememberAspectRatio(item.url, event.currentTarget)}
              className="h-full w-full object-contain"
            />
          )}
          renderToolbar={({ item }) =>
            item.caption ? (
              <p className="corner-m bg-background px-xl py-m text-body-m text-muted-foreground">
                {item.caption}
              </p>
            ) : null
          }
        />
      )}
    </div>
  );
}
