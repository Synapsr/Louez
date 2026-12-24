"use client";

import { useTranslations } from "next-intl";
import {
  ArrowLeft,
  Download,
  Camera,
  CheckCircle2,
  AlertCircle,
  PenLine,
  Clock,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { cn } from "@louez/utils";
import { Button, MediaLightbox } from "@louez/ui";
import { Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { Kbd } from "@louez/ui/components/kbd";
import { Badge } from "@louez/ui";
import { Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import { formatStoreDate } from "@/lib/utils/store-date";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useStoreTimezone } from "@/contexts/store-context";
import type { ConditionRating, InspectionStatus, InspectionType } from "@louez/types";
import { useBackTo } from "@/hooks/use-back-to";
import { SigningLinkDialog } from "@/components/dashboard/signing-link-dialog";
import { InspectionDraftFinish } from "./inspection-draft-finish";
import { InspectionReopen } from "./inspection-reopen";

interface InspectionPhoto {
  id: string;
  url: string;
  thumbnailUrl: string | null;
  caption: string | null;
}

interface InspectionItem {
  id: string;
  productName: string;
  condition: ConditionRating;
  notes: string | null;
  photos: InspectionPhoto[];
}

interface InspectionViewProps {
  inspection: {
    id: string;
    type: InspectionType;
    status: InspectionStatus;
    hasDamage: boolean;
    notes: string | null;
    performedByName: string | null;
    createdAt: Date;
    signedAt: Date | null;
    customerSignature: string | null;
    items: InspectionItem[];
  };
  reservationId: string;
  reservationNumber: string;
  customerName: string;
  /** The store requires the customer's signature: a finished draft goes to it. */
  requireSignature: boolean;
  readOnly?: boolean;
}

const DEFAULT_PHOTO_ASPECT_RATIO = 4 / 3;

const CONDITION_VARIANTS: Record<ConditionRating, "success" | "progress" | "review" | "failed"> = {
  excellent: "success",
  good: "progress",
  fair: "review",
  damaged: "failed",
};

const STATUS_ICONS: Record<InspectionStatus, typeof CheckCircle2> = {
  draft: Clock,
  completed: CheckCircle2,
  signed: PenLine,
};

const STATUS_ICON_CLASSES: Record<InspectionStatus, string> = {
  draft: "text-warning-ink",
  completed: "text-success",
  signed: "text-success",
};

export function InspectionView({
  inspection,
  reservationId,
  reservationNumber,
  customerName,
  requireSignature,
  readOnly = false,
}: InspectionViewProps) {
  // Back through the history when the reservation is where the user came from.
  const goBack = useBackTo(`/dashboard/reservations/${reservationId}`);
  const router = useRouter();
  const t = useTranslations("dashboard.settings.inspection");
  const tCommon = useTranslations("common");
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
  // `viewer` outlives `isViewerOpen`: the closing animation flies back to the
  // thumbnail of the photo on screen.
  const [viewer, setViewer] = useState<{ photos: InspectionPhoto[]; index: number } | null>(null);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [aspectRatios, setAspectRatios] = useState<Record<string, number>>({});
  const thumbnailsRef = useRef(new Map<string, HTMLElement>());
  // The finished report, handed to the customer to sign.
  const [signingOpen, setSigningOpen] = useState(false);

  const resolveViewerSource = useCallback(
    (_index: number, photo: InspectionPhoto) => thumbnailsRef.current.get(photo.id) ?? null,
    [],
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

  const StatusIcon = STATUS_ICONS[inspection.status];
  const totalPhotos = inspection.items.reduce((sum, item) => sum + item.photos.length, 0);
  const damagedItems = inspection.items.filter((item) => item.condition === "damaged");

  return (
    <div className="@container/detail mx-auto w-full max-w-3xl">
      {/* Header: the reservation page's own. */}
      <header className="flex items-center gap-m">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("wizard.back")}
                className="-ms-m shrink-0"
                disabled={readOnly}
                onClick={goBack}
              />
            }
          >
            <ArrowLeft />
          </TooltipTrigger>
          <TooltipContent>{t("wizard.back")}</TooltipContent>
        </Tooltip>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-l gap-y-xs">
          <h1 className="min-w-0 font-display text-body-xl font-medium wrap-anywhere @min-[40rem]/detail:text-display-xs">
            {t(`wizard.${inspection.type}Inspection`)}
          </h1>
          <Kbd className="h-6 px-s font-data text-body-s tabular-nums">#{reservationNumber}</Kbd>
          <span className="min-w-0 truncate text-body-m text-muted-foreground">{customerName}</span>
        </div>
        {inspection.status !== "draft" && !readOnly && (
          <InspectionReopen
            reservationId={reservationId}
            type={inspection.type}
            signed={inspection.status === "signed"}
          />
        )}
        {inspection.status === "completed" && !readOnly && (
          <Button className="shrink-0" onClick={() => setSigningOpen(true)}>
            <PenLine data-slot="icon" />
            {t("card.sign")}
          </Button>
        )}
        <Button
          variant="outline"
          className="shrink-0"
          disabled={readOnly}
          render={
            readOnly ? undefined : <a href={`/api/inspections/${inspection.id}/report`} download />
          }
        >
          <Download data-slot="icon" />
          {t("card.downloadPdf")}
        </Button>
      </header>

      {!readOnly && (
        <SigningLinkDialog
          open={signingOpen}
          onOpenChange={setSigningOpen}
          reservationId={reservationId}
          documentType={
            inspection.type === "departure" ? "departure_inspection" : "return_inspection"
          }
          onSigned={() => router.refresh()}
        />
      )}

      <div className="mt-xl space-y-xxl">
        {/* Status Card */}
        <Card data-demo-target="inspection-result">
          <CardContent className="p-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-l">
                <div
                  className={cn(
                    "flex h-10 w-10 items-center justify-center corner-full",
                    inspection.hasDamage ? "bg-destructive/10" : "bg-success/12",
                  )}
                >
                  {inspection.hasDamage ? (
                    <AlertCircle className="h-5 w-5 text-destructive" />
                  ) : (
                    <StatusIcon className={cn("h-5 w-5", STATUS_ICON_CLASSES[inspection.status])} />
                  )}
                </div>
                <div>
                  <p className="font-medium">
                    {inspection.hasDamage
                      ? t("wizard.damageDetected")
                      : t(`status.${inspection.status}`)}
                  </p>
                  <p className="text-body-m text-muted-foreground">
                    {formatStoreDate(
                      new Date(inspection.createdAt),
                      timezone,
                      "DATE_AT_TIME",
                      formatLocale,
                    )}
                  </p>
                </div>
              </div>
              <Badge variant={inspection.hasDamage ? "failed" : "progress"} className="ml-auto">
                {t(`status.${inspection.status}`)}
              </Badge>
            </div>
          </CardContent>
        </Card>

        {inspection.status === "draft" && !readOnly && (
          <InspectionDraftFinish
            inspectionId={inspection.id}
            reservationId={reservationId}
            notes={inspection.notes}
            hasDamage={inspection.hasDamage || damagedItems.length > 0}
            damageDescription={
              damagedItems
                .map((item) => item.notes)
                .filter(Boolean)
                .join("; ") || null
            }
            onCompleted={() => requireSignature && setSigningOpen(true)}
          />
        )}

        {/* Summary Stats */}
        <div className="grid grid-cols-3 gap-l">
          <div className="corner-l edge-s p-l text-center">
            <p className="text-body-xxl font-heavy text-primary">{inspection.items.length}</p>
            <p className="text-body-s text-muted-foreground">{t("summary.totalItems")}</p>
          </div>
          <div className="corner-l edge-s p-l text-center">
            <p className="text-body-xxl font-heavy text-primary">{totalPhotos}</p>
            <p className="text-body-s text-muted-foreground">{t("summary.photos")}</p>
          </div>
          <div
            className={cn(
              "corner-l edge-s p-l text-center",
              inspection.hasDamage && "border-destructive/30 bg-destructive/10",
            )}
          >
            <p
              className={cn(
                "text-body-xxl font-heavy",
                inspection.hasDamage ? "text-destructive" : "text-success",
              )}
            >
              {inspection.hasDamage ? "!" : "✓"}
            </p>
            <p
              className={cn(
                "text-body-s",
                inspection.hasDamage ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {inspection.hasDamage ? t("summary.damageDetected") : t("summary.noDamage")}
            </p>
          </div>
        </div>

        {/* Details */}
        <Card>
          <CardHeader className="pb-l">
            <CardTitle className="text-body-l">{t("sections.inspectionDetails")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-l">
            <div className="grid grid-cols-2 gap-xl text-body-m">
              <div>
                <p className="text-muted-foreground">{t("parties.customer")}</p>
                <p className="font-medium">{customerName}</p>
              </div>
              {inspection.performedByName && (
                <div>
                  <p className="text-muted-foreground">{t("period.performedBy")}</p>
                  <p className="font-medium">{inspection.performedByName}</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Items */}
        <div className="space-y-l">
          <h3 className="font-heavy">{t("sections.equipment")}</h3>
          {inspection.items.map((item) => (
            <Card key={item.id}>
              <CardContent className="p-xl">
                <div className="flex items-center justify-between mb-l">
                  <span className="font-medium">{item.productName}</span>
                  <Badge variant={CONDITION_VARIANTS[item.condition]}>
                    {t(`conditions.${item.condition}`)}
                  </Badge>
                </div>

                {item.notes && (
                  <p className="text-body-m text-muted-foreground mb-l">{item.notes}</p>
                )}

                {item.photos.length > 0 && (
                  <div className="grid grid-cols-4 gap-m">
                    {item.photos.map((photo, photoIndex) => (
                      <button
                        key={photo.id}
                        type="button"
                        ref={(node) => {
                          if (node) thumbnailsRef.current.set(photo.id, node);
                          else thumbnailsRef.current.delete(photo.id);
                        }}
                        onClick={() => {
                          setViewer({ photos: item.photos, index: photoIndex });
                          setIsViewerOpen(true);
                        }}
                        className="aspect-square corner-m overflow-hidden edge-s hover:ring-2 hover:ring-primary transition-all"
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
                    ))}
                  </div>
                )}

                {item.photos.length === 0 && (
                  <div className="flex items-center gap-xs text-body-s text-muted-foreground">
                    <Camera className="h-3 w-3" />
                    {t("comparison.noPhotos")}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Global Notes */}
        {inspection.notes && (
          <Card>
            <CardHeader className="pb-l">
              <CardTitle className="text-body-l">{t("sections.notes")}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-body-m">{inspection.notes}</p>
            </CardContent>
          </Card>
        )}

        {/* Signature */}
        {inspection.customerSignature && (
          <Card>
            <CardHeader className="pb-l">
              <CardTitle className="text-body-l">{t("sections.signature")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-l">
              <div className="corner-m edge-s bg-white p-xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={inspection.customerSignature}
                  alt="Signature"
                  className="max-h-24 mx-auto"
                />
              </div>
              {inspection.signedAt && (
                <p className="text-body-s text-muted-foreground text-center">
                  {t("signature.signedAt", {
                    date: formatStoreDate(
                      new Date(inspection.signedAt),
                      timezone,
                      "DATE_AT_TIME",
                      formatLocale,
                    ),
                  })}
                </p>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Photo viewer */}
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
