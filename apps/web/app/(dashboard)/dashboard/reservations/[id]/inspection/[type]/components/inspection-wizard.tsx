"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Camera, FileCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import type { RepairDowntimeSuggestion } from "@louez/api/contracts/inspections";
import type { ConditionRating, InspectionType } from "@louez/types";
import { Badge, Button, Textarea, toastManager } from "@louez/ui";
import { Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { Kbd } from "@louez/ui/components/kbd";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { cn } from "@louez/utils";

import { SigningLinkDialog } from "@/components/dashboard/signing-link-dialog";
import { invalidateReservationDetail } from "@/lib/orpc/invalidation";
import { inspectionsMutations } from "@/lib/queries/inspections.queries";
import { ProductImage } from "@/components/product/product-image";
import { useBackTo } from "@/hooks/use-back-to";
import { useLeaveGuard } from "@/hooks/use-leave-guard";

import { ReadingSection } from "../../../reservation-reading-sections";
import { QuickConditionSelector, quickToFullCondition } from "./condition-selector";
import { type CapturedPhoto, PhotoCapture } from "./photo-capture";
import { RepairDowntimeSuggestionDialog } from "./repair-downtime-suggestion-dialog";
import { reservationLinesByUnit } from "./util.repair-downtime";
import { InspectionView } from "./inspection-view";

interface ReservationItem {
  id: string;
  reservationItemId: string;
  quantity: number;
  productUnitId: string | null;
  unitIdentifier: string | null;
  product: {
    id: string;
    name: string;
    images: string[];
  };
}

interface InspectionWizardProps {
  reservationId: string;
  reservationNumber: string;
  customerName: string;
  type: InspectionType;
  items: ReservationItem[];
  requireSignature: boolean;
  maxPhotosPerItem: number;
  onComplete?: () => void;
  /** Local preview: no uploads, persistence, cleanup requests or navigation. */
  readOnly?: boolean;
  initialInspections?: Record<string, Pick<ItemInspection, "condition" | "notes" | "photos">>;
}

type QuickCondition = "ok" | "wear" | "damage";

interface ItemInspection {
  reservationItemId: string;
  productUnitId: string | null;
  condition: QuickCondition;
  notes: string;
  photos: CapturedPhoto[];
}

// ============================================================================
// One item's row
// ============================================================================

interface ItemRowProps {
  index: number;
  item: ReservationItem;
  inspection: ItemInspection;
  maxPhotos: number;
  readOnly: boolean;
  onChange: (data: Partial<ItemInspection>) => void;
}

/**
 * The item, its state on the right (OK until said otherwise), and the camera
 * beside it. Photos and the note open under the item: by themselves when it is
 * worn or damaged, on the camera otherwise.
 */
function ItemRow({ index, item, inspection, maxPhotos, readOnly, onChange }: ItemRowProps) {
  const t = useTranslations("dashboard.settings.inspection");
  const [opened, setOpened] = useState(false);
  // The camera's click while the row is closed: the picker opens once it shows.
  const [pickOnOpen, setPickOnOpen] = useState(false);
  const pickerRef = useRef<(() => void) | null>(null);
  const hasIssue = inspection.condition !== "ok";
  const expanded =
    opened || hasIssue || inspection.photos.length > 0 || inspection.notes.trim() !== "";
  // The camera takes a photo: the row opens if it was closed, and the picker opens
  // either way (it no longer only folds the row).
  const takePhoto = () => {
    if (expanded && pickerRef.current) {
      pickerRef.current();
      return;
    }
    setOpened(true);
    setPickOnOpen(true);
  };

  return (
    <li
      data-demo-target={`inspection-row-${index}`}
      className="py-l edge-t-s first:edge-t-none first:pt-zero"
    >
      <div className="flex flex-wrap items-center gap-x-l gap-y-m">
        <div className="flex min-w-[min(100%,14rem)] flex-1 items-center gap-l">
          <ProductImage
            src={item.product.images[0]}
            alt=""
            sizes="54px"
            containerClassName="h-10 shrink-0 rounded-md"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-m font-medium">{item.product.name}</p>
            <p className="text-muted-foreground text-body-s">
              {item.unitIdentifier ? (
                <span className="font-data">{item.unitIdentifier}</span>
              ) : (
                `${t("wizard.quantity")} : ${item.quantity}`
              )}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-s">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size={inspection.photos.length > 0 ? "sm" : "icon-sm"}
                  aria-label={t("wizard.addPhoto")}
                  aria-expanded={expanded}
                  disabled={!readOnly && inspection.photos.length >= maxPhotos}
                  onClick={takePhoto}
                />
              }
            >
              <Camera data-slot="icon" />
              {inspection.photos.length > 0 ? inspection.photos.length : null}
            </TooltipTrigger>
            <TooltipContent>{t("wizard.addPhoto")}</TooltipContent>
          </Tooltip>
          <QuickConditionSelector
            value={inspection.condition}
            onChange={(condition) => onChange({ condition })}
          />
        </div>
      </div>

      {expanded ? (
        <div className="mt-l space-y-m sm:ps-[calc(2.5rem*4/3+var(--space-l))]">
          <PhotoCapture
            compact
            pickerRef={pickerRef}
            openOnMount={pickOnOpen}
            photos={inspection.photos}
            onPhotosChange={(photos) => onChange({ photos })}
            maxPhotos={maxPhotos}
            readOnly={readOnly}
          />
          <Textarea
            data-demo-target={index === 0 ? "inspection-item-notes" : undefined}
            aria-label={t("wizard.notes")}
            value={inspection.notes}
            onChange={(event) => onChange({ notes: event.target.value })}
            placeholder={t("wizard.notesPlaceholder")}
            rows={2}
          />
        </div>
      ) : null}
    </li>
  );
}

// ============================================================================
// The inspection
// ============================================================================

/**
 * The whole inspection on one page: every item with its state, photos and
 * note, then the general notes. Nothing hides behind a step, and anything can
 * still be changed until it is completed. When the store asks for the
 * customer's signature, the finished report is then handed to them through a
 * signing link.
 */
export function InspectionWizard({
  reservationId,
  reservationNumber,
  customerName,
  type,
  items,
  requireSignature,
  maxPhotosPerItem,
  onComplete,
  readOnly = false,
  initialInspections,
}: InspectionWizardProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { mutateAsync: createInspection } = useMutation(inspectionsMutations.create());
  const { mutateAsync: completeInspection } = useMutation(inspectionsMutations.complete());
  const t = useTranslations("dashboard.settings.inspection");
  const tReservations = useTranslations("dashboard.reservations");

  const [inspections, setInspections] = useState<Map<string, ItemInspection>>(() => {
    const map = new Map<string, ItemInspection>();
    items.forEach((item) => {
      map.set(item.id, {
        reservationItemId: item.reservationItemId,
        productUnitId: item.productUnitId,
        condition: "ok",
        notes: "",
        photos: [],
        ...initialInspections?.[item.id],
      });
    });
    return map;
  });
  const [globalNotes, setGlobalNotes] = useState("");
  // The finished report handed to the customer to sign, then what follows it.
  const [signing, setSigning] = useState<{
    open: boolean;
    suggestion: RepairDowntimeSuggestion | null;
  }>({ open: false, suggestion: null });
  const [completedAt, setCompletedAt] = useState<Date | null>(null);
  // Saved on the server: nothing is at stake any more (the repair dialog's links leave freely).
  const [saved, setSaved] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [repairDowntimeSuggestion, setRepairDowntimeSuggestion] =
    useState<RepairDowntimeSuggestion | null>(null);

  const { copy: copyNumber } = useCopyToClipboard({
    onCopy: () => toastManager.add({ title: tReservations("numberCopied"), type: "success" }),
    onError: () => toastManager.add({ title: tReservations("numberCopyError"), type: "error" }),
  });

  // A photo taken, a state other than OK or a note: leaving the inspection
  // before it is saved asks first. Saved, nothing is at stake.
  const hasEnteredSomething =
    !readOnly &&
    completedAt === null &&
    !saved &&
    (globalNotes.trim() !== "" ||
      Array.from(inspections.values()).some(
        (inspection) =>
          inspection.photos.length > 0 ||
          inspection.condition !== "ok" ||
          inspection.notes.trim() !== "",
      ));
  const { guard, dialog: leaveGuardDialog } = useLeaveGuard(hasEnteredSomething);
  // Photos not saved yet are never deleted on unmount: with Cache Components,
  // leaving the page hides it in an <Activity> boundary, which runs effect
  // cleanups but keeps this state, so the inspection would later save keys of
  // deleted files (Gleap #847). An abandoned inspection leaves orphans.

  const tally = useMemo(() => {
    const counts = { ok: 0, wear: 0, damage: 0 };
    inspections.forEach((inspection) => {
      counts[inspection.condition]++;
    });
    return counts;
  }, [inspections]);

  // The summary before completing: the items found worn or damaged, and the photos taken.
  const issues = items.flatMap((item) => {
    const inspection = inspections.get(item.id);
    return inspection && inspection.condition !== "ok" ? [{ item, inspection }] : [];
  });
  const photoTotal = Array.from(inspections.values()).reduce(
    (sum, inspection) => sum + inspection.photos.length,
    0,
  );

  const handleInspectionChange = useCallback(
    (itemId: string, data: Partial<ItemInspection>) => {
      setInspections((prev) => {
        const updated = new Map(prev);
        const item = items.find((candidate) => candidate.id === itemId);
        const current = updated.get(itemId) || {
          reservationItemId: item?.reservationItemId ?? itemId,
          productUnitId: item?.productUnitId ?? null,
          condition: "ok" as const,
          notes: "",
          photos: [],
        };
        updated.set(itemId, { ...current, ...data });
        return updated;
      });
    },
    [items],
  );

  // The back arrow returns through the history when the reservation is where
  // the user came from: restored from the client cache, not rendered again.
  const goBack = useBackTo(`/dashboard/reservations/${reservationId}`);
  const backToReservation = useCallback(() => {
    router.push(`/dashboard/reservations/${reservationId}`);
  }, [reservationId, router]);

  const finishInspectionFlow = useCallback(() => {
    setRepairDowntimeSuggestion(null);
    onComplete?.();
    if (!readOnly) backToReservation();
  }, [onComplete, backToReservation, readOnly]);

  // After the report: the units to take out of service, if any, then the reservation.
  const continueAfterReport = useCallback(
    (suggestion: RepairDowntimeSuggestion | null) => {
      if (suggestion) setRepairDowntimeSuggestion(suggestion);
      else finishInspectionFlow();
    },
    [finishInspectionFlow],
  );

  const handleSubmit = useCallback(async () => {
    if (readOnly) {
      setCompletedAt(new Date());
      onComplete?.();
      return;
    }
    setIsSubmitting(true);
    let drafted = false;

    try {
      const itemsData = Array.from(inspections.values()).map((inspection) => ({
        reservationItemId: inspection.reservationItemId,
        productUnitId: inspection.productUnitId,
        overallCondition: quickToFullCondition(inspection.condition) as ConditionRating,
        notes: inspection.notes || null,
        fieldValues: [],
        photos: inspection.photos.map((photo) => ({
          key: photo.key,
          caption: photo.caption || null,
        })),
      }));

      const hasDamage = Array.from(inspections.values()).some((i) => i.condition === "damage");

      const { inspectionId } = await createInspection({
        reservationId,
        type,
        notes: globalNotes || null,
        items: itemsData,
      });
      drafted = true;

      const { repairDowntimeSuggestion: suggestion } = await completeInspection({
        inspectionId,
        notes: globalNotes || null,
        hasDamage,
        damageDescription: hasDamage
          ? Array.from(inspections.values())
              .filter((i) => i.condition === "damage")
              .map((i) => i.notes)
              .filter(Boolean)
              .join("; ") || null
          : null,
        estimatedDamageCost: null,
      });

      setSaved(true);
      toastManager.add({
        title: t("wizard.inspectionComplete"),
        type: "success",
      });
      await invalidateReservationDetail(queryClient, reservationId);

      if (requireSignature) {
        setSigning({ open: true, suggestion: suggestion ?? null });
        return;
      }
      continueAfterReport(suggestion ?? null);
    } catch (error) {
      console.error("Inspection error:", error);
      toastManager.add({ title: t("wizard.inspectionError"), type: "error" });
      // The draft exists: the page then offers to finish it, as a second try would be refused.
      if (drafted) router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  }, [
    inspections,
    reservationId,
    type,
    globalNotes,
    requireSignature,
    t,
    queryClient,
    continueAfterReport,
    readOnly,
    onComplete,
    router,
    createInspection,
    completeInspection,
  ]);

  const reservationLinesOfUnit = useMemo(() => reservationLinesByUnit(items), [items]);

  if (completedAt) {
    return (
      <InspectionView
        readOnly
        reservationId={reservationId}
        reservationNumber={reservationNumber}
        customerName={customerName}
        requireSignature={requireSignature}
        inspection={{
          id: `preview-${reservationId}-${type}`,
          type,
          status: "completed",
          hasDamage: tally.damage > 0,
          notes: globalNotes || null,
          performedByName: null,
          createdAt: completedAt,
          signedAt: null,
          customerSignature: null,
          items: items.map((item) => {
            const inspection = inspections.get(item.id);
            return {
              id: item.id,
              productName: item.product.name,
              condition: quickToFullCondition(inspection?.condition ?? "ok"),
              notes: inspection?.notes || null,
              photos: (inspection?.photos ?? []).map((photo) => ({
                id: photo.id,
                url: photo.url,
                thumbnailUrl: photo.thumbnailUrl ?? null,
                caption: photo.caption ?? null,
              })),
            };
          }),
        }}
      />
    );
  }

  const completeButton = (demoTarget?: string) => (
    <Button data-demo-target={demoTarget} onClick={handleSubmit} isPending={isSubmitting}>
      <FileCheck data-slot="icon" />
      {t("wizard.complete")}
    </Button>
  );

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
                onClick={() => guard(goBack)}
              />
            }
          >
            <ArrowLeft />
          </TooltipTrigger>
          <TooltipContent>{t("wizard.back")}</TooltipContent>
        </Tooltip>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-l gap-y-xs">
          <h1 className="min-w-0 font-display text-body-xl font-medium wrap-anywhere @min-[40rem]/detail:text-display-xs">
            {t(`wizard.${type}Inspection`)}
          </h1>
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  className="shrink-0 cursor-copy corner-s outline-none focus-visible:ring-1 focus-visible:ring-ring/50 [&:hover>kbd]:bg-accent"
                  onClick={() => void copyNumber(reservationNumber)}
                />
              }
            >
              <Kbd className="h-6 px-s font-data text-body-s tabular-nums transition-colors">
                #{reservationNumber}
              </Kbd>
            </TooltipTrigger>
            <TooltipContent>{tReservations("copyNumber")}</TooltipContent>
          </Tooltip>
          <span className="text-muted-foreground min-w-0 truncate text-body-m">{customerName}</span>
        </div>
        <div className="hidden shrink-0 @min-[40rem]/detail:block">{completeButton()}</div>
      </header>

      <div className="mt-xl flex flex-col gap-xxl">
        <ReadingSection title={t("wizard.items")}>
          <p className="text-muted-foreground -mt-s mb-m text-body-s">
            {t("wizard.defaultOkHint")}
          </p>
          <ul>
            {items.map((item, index) => (
              <ItemRow
                key={item.id}
                index={index}
                item={item}
                inspection={
                  inspections.get(item.id) ?? {
                    reservationItemId: item.reservationItemId,
                    productUnitId: item.productUnitId,
                    condition: "ok",
                    notes: "",
                    photos: [],
                  }
                }
                maxPhotos={maxPhotosPerItem}
                readOnly={readOnly}
                onChange={(data) => handleInspectionChange(item.id, data)}
              />
            ))}
          </ul>
        </ReadingSection>

        <ReadingSection title={t("wizard.globalNotes")}>
          <Textarea
            aria-label={t("wizard.globalNotes")}
            value={globalNotes}
            onChange={(event) => setGlobalNotes(event.target.value)}
            placeholder={t("wizard.globalNotesPlaceholder")}
            rows={3}
          />
        </ReadingSection>

        {/* Before signing: what was found, item by item (prod's summary step). */}
        <ReadingSection title={t("wizard.summary")}>
          <div data-demo-target="inspection-summary" className="space-y-l">
            <p className="flex flex-wrap items-center gap-x-m gap-y-xs text-body-m">
              <span className={cn("font-medium", tally.damage > 0 && "text-destructive")}>
                {tally.damage > 0 ? t("wizard.damageDetected") : t("wizard.allGood")}
              </span>
              <span className="text-muted-foreground">
                {t("wizard.summaryItems", { count: items.length })}
                {photoTotal > 0 ? ` · ${t("wizard.photos")} : ${photoTotal}` : ""}
              </span>
            </p>
            {issues.length > 0 ? (
              <div className="space-y-s">
                <h3 className="text-body-s text-muted-foreground">{t("wizard.itemsWithIssues")}</h3>
                <ul className="space-y-xs">
                  {issues.map(({ item, inspection }) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-l text-body-m"
                    >
                      <span className="min-w-0 truncate">
                        {item.product.name}
                        {item.unitIdentifier ? (
                          <span className="text-muted-foreground font-data">
                            {" "}
                            {item.unitIdentifier}
                          </span>
                        ) : null}
                      </span>
                      <span className="flex shrink-0 items-center gap-m">
                        {inspection.photos.length > 0 ? (
                          <span
                            className="text-muted-foreground inline-flex items-center gap-xs text-body-s tabular-nums"
                            aria-label={`${t("wizard.photos")} : ${inspection.photos.length}`}
                          >
                            <Camera aria-hidden className="size-3.5" />
                            {inspection.photos.length}
                          </span>
                        ) : null}
                        <Badge
                          size="sm"
                          variant={inspection.condition === "damage" ? "failed" : "expired"}
                        >
                          {t(`conditions.${inspection.condition}`)}
                        </Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </ReadingSection>

        {/* The end of the page: what was found, and the button that saves it. */}
        <div className="flex flex-wrap items-center justify-between gap-l edge-t-s border-border pt-xl">
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-m text-body-s">
            <span className="text-success-ink">
              {tally.ok} {t("conditions.ok")}
            </span>
            <span aria-hidden>·</span>
            <span className={cn(tally.wear > 0 && "text-warning-ink")}>
              {tally.wear} {t("conditions.wear")}
            </span>
            <span aria-hidden>·</span>
            <span className={cn(tally.damage > 0 && "text-destructive")}>
              {tally.damage} {t("conditions.damage")}
            </span>
          </p>
          {completeButton("inspection-complete")}
        </div>
      </div>

      {!readOnly && requireSignature && (
        <SigningLinkDialog
          open={signing.open}
          onOpenChange={(open) => {
            if (open) return;
            setSigning((current) => ({ ...current, open: false }));
            continueAfterReport(signing.suggestion);
          }}
          reservationId={reservationId}
          documentType={type === "departure" ? "departure_inspection" : "return_inspection"}
        />
      )}

      {!readOnly && (
        <RepairDowntimeSuggestionDialog
          open={repairDowntimeSuggestion !== null}
          units={repairDowntimeSuggestion?.units ?? []}
          reservationNumber={reservationNumber}
          reservationLinesOfUnit={reservationLinesOfUnit}
          onDone={finishInspectionFlow}
        />
      )}

      {leaveGuardDialog}
    </div>
  );
}
