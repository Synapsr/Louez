"use client";

import { useCallback, useMemo, useState } from "react";

import { useRouter } from "next/navigation";

import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileCheck,
  Package,
  PenLine,
} from "lucide-react";
import { useTranslations } from "next-intl";

import type { ConditionRating, InspectionType } from "@louez/types";
import { toastManager } from "@louez/ui";
import { Button } from "@louez/ui";
import { Textarea } from "@louez/ui";
import { Label } from "@louez/ui";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@louez/ui";
import { Badge } from "@louez/ui";
import { Progress } from "@louez/ui";
import { ActionBar, ActionBarStatus } from "@louez/ui/components/action-bar";
import { IconTile } from "@louez/ui/components/icon-tile";
import {
  DetailHeader,
  DetailHeaderActions,
  DetailHeaderContent,
  DetailHeaderLeading,
  DetailHeaderMeta,
  DetailHeaderTitle,
} from "@louez/ui/components/page-header";
import { cn } from "@louez/utils";

import { invalidateReservationDetail } from "@/lib/orpc/invalidation";
import { useImageUpload } from "@/hooks/use-image-upload";
import { useLeaveGuard } from "@/hooks/use-leave-guard";

import { QuickConditionSelector, quickToFullCondition } from "./condition-selector";
import { type CapturedPhoto, PhotoCapture } from "./photo-capture";
import { RepairDowntimeSuggestionDialog } from "./repair-downtime-suggestion-dialog";
import { SignaturePad } from "./signature-pad";
import { reservationLinesByUnit } from "./util.repair-downtime";
import { InspectionView } from "./inspection-view";

// ============================================================================
// Types
// ============================================================================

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
  initialStep?: WizardStep;
  initialInspections?: Record<string, Pick<ItemInspection, "condition" | "notes" | "photos">>;
}

interface ItemInspection {
  reservationItemId: string;
  productUnitId: string | null;
  condition: "ok" | "wear" | "damage";
  notes: string;
  photos: CapturedPhoto[];
}

interface RepairDowntimeSuggestionState {
  units: Array<{
    id: string;
    identifier: string;
    productName: string;
    productId: string;
  }>;
}

type WizardStep = "overview" | "items" | "summary" | "signature";

// ============================================================================
// Step Components
// ============================================================================

interface StepOverviewProps {
  type: InspectionType;
  reservationNumber: string;
  customerName: string;
  itemCount: number;
  onAllOk: () => void;
}

function StepOverview({
  type,
  reservationNumber,
  customerName,
  itemCount,
  onAllOk,
}: StepOverviewProps) {
  const t = useTranslations("dashboard.settings.inspection");

  return (
    <div className="space-y-xxl">
      {/* Header info */}
      <div className="corner-xl bg-muted p-xxl">
        <div className="flex items-start gap-xl">
          <div className="bg-background flex h-12 w-12 items-center justify-center corner-full">
            <ClipboardCheck className="text-foreground h-6 w-6" />
          </div>
          <div className="flex-1 space-y-xs">
            <h3 className="font-heavy">{t(`wizard.${type}Inspection`)}</h3>
            <p className="text-muted-foreground text-body-m">
              {t("wizard.reservation")} #{reservationNumber}
            </p>
            <p className="text-muted-foreground text-body-m">{customerName}</p>
          </div>
        </div>
      </div>

      {/* Quick summary */}
      <div className="grid gap-xl sm:grid-cols-2">
        <Card>
          <CardContent className="flex items-center gap-xl p-xl">
            <IconTile size="lg" shape="round" tone="neutral">
              <Package className="text-muted-foreground" />
            </IconTile>
            <div>
              <p className="text-body-xxl font-heavy">{itemCount}</p>
              <p className="text-muted-foreground text-body-m">
                {t("wizard.itemsToInspect", { count: itemCount })}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Instructions */}
      <div className="space-y-l">
        <h4 className="text-muted-foreground text-body-m font-medium">{t("wizard.instructions")}</h4>
        <ul className="space-y-m text-body-m">
          <li className="flex items-start gap-m">
            <Check className="text-primary mt-xxs h-4 w-4 shrink-0" />
            <span>{t(`wizard.instruction1_${type}`)}</span>
          </li>
          <li className="flex items-start gap-m">
            <Check className="text-primary mt-xxs h-4 w-4 shrink-0" />
            <span>{t("wizard.instruction2")}</span>
          </li>
          <li className="flex items-start gap-m">
            <Check className="text-primary mt-xxs h-4 w-4 shrink-0" />
            <span>{t("wizard.instruction3")}</span>
          </li>
        </ul>
      </div>

      {/* Quick action */}
      <Button variant="outline" className="w-full" onClick={onAllOk}>
        <CheckCircle2 className="mr-m h-4 w-4" />
        {t("wizard.allItemsOk")}
      </Button>
    </div>
  );
}

interface StepItemsProps {
  items: ReservationItem[];
  inspections: Map<string, ItemInspection>;
  currentItemIndex: number;
  maxPhotos: number;
  readOnly: boolean;
  onInspectionChange: (itemId: string, data: Partial<ItemInspection>) => void;
  onItemIndexChange: (index: number) => void;
}

function StepItems({
  items,
  inspections,
  currentItemIndex,
  maxPhotos,
  readOnly,
  onInspectionChange,
  onItemIndexChange,
}: StepItemsProps) {
  const t = useTranslations("dashboard.settings.inspection");

  const currentItem = items[currentItemIndex];
  const currentInspection = inspections.get(currentItem.id) || {
    reservationItemId: currentItem.reservationItemId,
    productUnitId: currentItem.productUnitId,
    condition: "ok" as const,
    notes: "",
    photos: [],
  };

  const handleConditionChange = (condition: "ok" | "wear" | "damage") => {
    onInspectionChange(currentItem.id, { condition });
  };

  const handleNotesChange = (notes: string) => {
    onInspectionChange(currentItem.id, { notes });
  };

  const handlePhotosChange = (photos: CapturedPhoto[]) => {
    onInspectionChange(currentItem.id, { photos });
  };

  return (
    <div className="space-y-xxl">
      {/* Item progress dots - tap to jump to any item */}
      {items.length > 1 && (
        <div className="flex justify-center gap-s">
          {items.map((item, index) => {
            const inspection = inspections.get(item.id);
            const hasIssue = inspection?.condition === "wear" || inspection?.condition === "damage";

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onItemIndexChange(index)}
                className={cn(
                  "h-2 corner-full transition-all",
                  index === currentItemIndex
                    ? "bg-primary w-6"
                    : hasIssue
                      ? "w-2 bg-warning"
                      : inspection
                        ? "w-2 bg-success"
                        : "bg-muted-foreground/30 w-2",
                )}
                aria-label={`${item.product.name} ${index + 1}`}
              />
            );
          })}
        </div>
      )}

      {/* Current item card */}
      <Card>
        <CardHeader className="pb-xl">
          <div className="flex items-start gap-xl">
            {currentItem.product.images[0] && (
              <div className="bg-muted h-16 w-16 overflow-hidden corner-m">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentItem.product.images[0]}
                  alt={currentItem.product.name}
                  className="h-full w-full object-cover"
                />
              </div>
            )}
            <div className="flex-1">
              <CardTitle className="text-body-l">{currentItem.product.name}</CardTitle>
              <CardDescription>
                {currentItem.unitIdentifier
                  ? t("wizard.unitReference", {
                      identifier: currentItem.unitIdentifier,
                    })
                  : `${t("wizard.quantity")}: ${currentItem.quantity}`}
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-xxl">
          {/* Condition selector */}
          <div className="space-y-l">
            <Label>{t("wizard.condition")}</Label>
            <QuickConditionSelector
              value={currentInspection.condition}
              onChange={handleConditionChange}
            />
          </div>

          {/* Photos */}
          <div className="space-y-l">
            <Label>{t("wizard.photos")}</Label>
            <PhotoCapture
              photos={currentInspection.photos}
              onPhotosChange={handlePhotosChange}
              maxPhotos={maxPhotos}
              readOnly={readOnly}
            />
          </div>

          {/* Notes (expanded for issues) */}
          {(currentInspection.condition === "wear" || currentInspection.condition === "damage") && (
            <div className="space-y-l">
              <Label htmlFor="item-notes">{t("wizard.notes")}</Label>
              <Textarea
                data-demo-target="inspection-item-notes"
                id="item-notes"
                value={currentInspection.notes}
                onChange={(e) => handleNotesChange(e.target.value)}
                placeholder={t("wizard.notesPlaceholder")}
                rows={3}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

interface StepSummaryProps {
  items: ReservationItem[];
  inspections: Map<string, ItemInspection>;
  globalNotes: string;
  onGlobalNotesChange: (notes: string) => void;
}

function StepSummary({ items, inspections, globalNotes, onGlobalNotesChange }: StepSummaryProps) {
  const t = useTranslations("dashboard.settings.inspection");

  const summary = useMemo(() => {
    let ok = 0;
    let wear = 0;
    let damage = 0;

    inspections.forEach((inspection) => {
      switch (inspection.condition) {
        case "ok":
          ok++;
          break;
        case "wear":
          wear++;
          break;
        case "damage":
          damage++;
          break;
      }
    });

    return { ok, wear, damage };
  }, [inspections]);

  const hasDamage = summary.damage > 0;

  return (
    <div className="space-y-xxl">
      {/* Summary header */}
      <div
        className={cn(
          "corner-xl p-xxl",
          hasDamage ? "bg-destructive/10" : "bg-success/8",
        )}
      >
        <div className="flex items-center gap-xl">
          {hasDamage ? (
            <AlertCircle className="h-10 w-10 text-destructive" />
          ) : (
            <CheckCircle2 className="h-10 w-10 text-success" />
          )}
          <div>
            <h3 className="font-heavy">
              {hasDamage ? t("wizard.damageDetected") : t("wizard.allGood")}
            </h3>
            <p className="text-muted-foreground text-body-m">
              {t("wizard.summaryItems", { count: items.length })}
            </p>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-l">
        <div className="corner-l edge-s p-l text-center">
          <p className="text-body-xxl font-heavy text-success">{summary.ok}</p>
          <p className="text-muted-foreground text-body-s">{t("conditions.ok")}</p>
        </div>
        <div className="corner-l edge-s p-l text-center">
          <p className="text-body-xxl font-heavy text-warning-ink">{summary.wear}</p>
          <p className="text-muted-foreground text-body-s">{t("conditions.wear")}</p>
        </div>
        <div className="corner-l edge-s p-l text-center">
          <p className="text-body-xxl font-heavy text-destructive">{summary.damage}</p>
          <p className="text-muted-foreground text-body-s">{t("conditions.damage")}</p>
        </div>
      </div>

      {/* Items with issues */}
      {(summary.wear > 0 || summary.damage > 0) && (
        <div className="space-y-l">
          <h4 className="text-body-m font-medium">{t("wizard.itemsWithIssues")}</h4>
          <div className="space-y-m">
            {items.map((item) => {
              const inspection = inspections.get(item.id);
              if (!inspection || inspection.condition === "ok") return null;

              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between corner-m edge-s p-l"
                >
                  <div className="flex items-center gap-l">
                    {item.product.images[0] && (
                      <div className="bg-muted h-10 w-10 overflow-hidden corner-m">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.product.images[0]}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    <span className="min-w-0">
                      <span className="block text-body-m font-medium">{item.product.name}</span>
                      {item.unitIdentifier ? (
                        <span className="text-muted-foreground block text-body-s">
                          {t("wizard.unitReference", {
                            identifier: item.unitIdentifier,
                          })}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <Badge variant={inspection.condition === "damage" ? "failed" : "expired"}>
                    {t(`conditions.${inspection.condition}`)}
                  </Badge>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Global notes */}
      <div className="space-y-l">
        <Label htmlFor="global-notes">{t("wizard.globalNotes")}</Label>
        <Textarea
          id="global-notes"
          value={globalNotes}
          onChange={(e) => onGlobalNotesChange(e.target.value)}
          placeholder={t("wizard.globalNotesPlaceholder")}
          rows={4}
        />
      </div>
    </div>
  );
}

interface StepSignatureProps {
  customerName: string;
  signature: string | null;
  onSignatureChange: (signature: string | null) => void;
}

function StepSignature({ customerName, signature, onSignatureChange }: StepSignatureProps) {
  const t = useTranslations("dashboard.settings.inspection");

  return (
    <div className="space-y-xxl">
      {/* Header */}
      <div className="corner-xl bg-muted p-xxl">
        <div className="flex items-center gap-xl">
          <div className="flex h-12 w-12 items-center justify-center corner-full bg-background">
            <PenLine className="h-6 w-6 text-foreground" />
          </div>
          <div>
            <h3 className="font-heavy">{t("wizard.signatureTitle")}</h3>
            <p className="text-muted-foreground text-body-m">{t("wizard.signatureDescription")}</p>
          </div>
        </div>
      </div>

      {/* Signature pad */}
      <SignaturePad value={signature} onChange={onSignatureChange} signerName={customerName} />
    </div>
  );
}

// ============================================================================
// Main Wizard Component
// ============================================================================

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
  initialStep = "overview",
  initialInspections,
}: InspectionWizardProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useTranslations("dashboard.settings.inspection");
  const { deleteImage } = useImageUpload("inspection");

  // Wizard state
  const [currentStep, setCurrentStep] = useState<WizardStep>(initialStep);
  const [currentItemIndex, setCurrentItemIndex] = useState(0);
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
  const [signature, setSignature] = useState<string | null>(null);
  const [completedAt, setCompletedAt] = useState<Date | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [repairDowntimeSuggestion, setRepairDowntimeSuggestion] =
    useState<RepairDowntimeSuggestionState | null>(null);

  // A photo taken, a state other than OK, a note or the signature: leaving
  // the inspection before it is saved asks first. Saved, nothing is at stake.
  const hasEnteredSomething =
    !readOnly &&
    completedAt === null &&
    (signature !== null ||
      globalNotes.trim() !== "" ||
      Array.from(inspections.values()).some(
        (inspection) =>
          inspection.photos.length > 0 ||
          inspection.condition !== "ok" ||
          inspection.notes.trim() !== "",
      ));
  const { guard, dialog: leaveGuardDialog } = useLeaveGuard(hasEnteredSomething);
  // Photos not saved yet are never deleted on unmount: with Cache Components,
  // leaving the page hides it in an <Activity> boundary, which runs effect
  // cleanups but keeps this state, so the wizard would later save keys of
  // deleted files (Gleap #847). An abandoned inspection leaves orphans.

  // Determine active steps
  const activeSteps = useMemo(() => {
    const steps: WizardStep[] = ["overview", "items", "summary"];
    if (requireSignature) {
      steps.push("signature");
    }
    return steps;
  }, [requireSignature]);

  const currentStepIndex = activeSteps.indexOf(currentStep);
  const progress = ((currentStepIndex + 1) / activeSteps.length) * 100;

  const canProceed = useMemo(() => {
    switch (currentStep) {
      case "overview":
        return true;
      case "items":
        // All items must have been viewed
        return true;
      case "summary":
        return true;
      case "signature":
        return !!signature;
      default:
        return false;
    }
  }, [currentStep, signature]);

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

  const handleAllOk = useCallback(() => {
    const photoKeys = Array.from(inspections.values()).flatMap((inspection) =>
      inspection.photos.map((photo) => photo.key),
    );
    if (!readOnly) {
      void Promise.allSettled(photoKeys.map((key) => deleteImage(key)));
    }

    // Mark all items as OK and skip to summary
    const updated = new Map<string, ItemInspection>();
    items.forEach((item) => {
      updated.set(item.id, {
        reservationItemId: item.reservationItemId,
        productUnitId: item.productUnitId,
        condition: "ok",
        notes: "",
        photos: [],
      });
    });
    setInspections(updated);
    setCurrentStep("summary");
  }, [deleteImage, inspections, items, readOnly]);

  const finishInspectionFlow = useCallback(() => {
    setRepairDowntimeSuggestion(null);
    onComplete?.();
    if (!readOnly) router.push(`/dashboard/reservations/${reservationId}`);
  }, [onComplete, reservationId, router, readOnly]);

  const handleNext = useCallback(() => {
    // When on items step, navigate through items first
    if (currentStep === "items" && currentItemIndex < items.length - 1) {
      setCurrentItemIndex(currentItemIndex + 1);
      return;
    }

    // Otherwise go to next step
    const nextIndex = currentStepIndex + 1;
    if (nextIndex < activeSteps.length) {
      setCurrentStep(activeSteps[nextIndex]);
    }
  }, [currentStep, currentStepIndex, currentItemIndex, items.length, activeSteps]);

  const handleBack = useCallback(() => {
    // When on items step, navigate through items first
    if (currentStep === "items" && currentItemIndex > 0) {
      setCurrentItemIndex(currentItemIndex - 1);
      return;
    }

    // Otherwise go to previous step
    const prevIndex = currentStepIndex - 1;
    if (prevIndex >= 0) {
      setCurrentStep(activeSteps[prevIndex]);
      // If going back to items step, go to the last item
      if (activeSteps[prevIndex] === "items") {
        setCurrentItemIndex(items.length - 1);
      }
    }
  }, [currentStep, currentStepIndex, currentItemIndex, activeSteps, items.length]);

  const handleSubmit = useCallback(async () => {
    if (readOnly) {
      setCompletedAt(new Date());
      onComplete?.();
      return;
    }
    setIsSubmitting(true);

    try {
      // Convert inspections to API format
      const itemsData = Array.from(inspections.entries()).map(([, inspection]) => ({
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

      // Import and call server action
      const { createInspection, completeInspection, signInspection } =
        await import("../../actions");

      // Create inspection
      const createResult = await createInspection({
        reservationId,
        type,
        notes: globalNotes || null,
        items: itemsData,
      });

      if (createResult.error || !createResult.inspectionId) {
        throw new Error(createResult.error || "Failed to create inspection");
      }

      // Complete inspection
      const completeResult = await completeInspection(createResult.inspectionId, {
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

      if (completeResult.error) {
        throw new Error(completeResult.error);
      }

      // Sign if required
      if (requireSignature && signature) {
        const signResult = await signInspection(createResult.inspectionId, {
          customerSignature: signature,
        });

        if (signResult.error) {
          throw new Error(signResult.error);
        }
      }

      toastManager.add({
        title: t("wizard.inspectionComplete"),
        type: "success",
      });
      await invalidateReservationDetail(queryClient, reservationId);

      if (type === "return" && completeResult.repairDowntimeSuggestion?.units.length) {
        setRepairDowntimeSuggestion(completeResult.repairDowntimeSuggestion);
        return;
      }

      finishInspectionFlow();
    } catch (error) {
      console.error("Inspection error:", error);
      toastManager.add({ title: t("wizard.inspectionError"), type: "error" });
    } finally {
      setIsSubmitting(false);
    }
  }, [
    inspections,
    reservationId,
    type,
    globalNotes,
    requireSignature,
    signature,
    t,
    queryClient,
    finishInspectionFlow,
    readOnly,
    onComplete,
  ]);

  const isLastStep = currentStepIndex === activeSteps.length - 1;
  const isOnItemsStep = currentStep === "items";
  const isLastItem = currentItemIndex === items.length - 1;
  const reservationLinesOfUnit = useMemo(() => reservationLinesByUnit(items), [items]);

  // Determine if back button should be disabled
  // Only disabled on overview step (first step, first item is N/A)
  const isBackDisabled = currentStepIndex === 0 || isSubmitting;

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
          status: signature ? "signed" : "completed",
          hasDamage: Array.from(inspections.values()).some((item) => item.condition === "damage"),
          notes: globalNotes || null,
          performedByName: null,
          createdAt: completedAt,
          signedAt: signature ? completedAt : null,
          customerSignature: signature,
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

  return (
    // Break out of dashboard padding for full-screen experience
    // Mobile: account for MobileHeader (h-14 = 3.5rem)
    // Desktop: full viewport height (sidebar is separate)
    <div className={cn(
      "flex min-h-[calc(100dvh-3.5rem)] flex-col",
      "-mx-xl -mt-xxl -mb-xxl",
      "sm:-mx-xxl lg:-mx-[calc(var(--space-xxl)*4/3)] lg:min-h-dvh",
    )}>
      {/* Header: full width, its title row and progress on the page's column. */}
      <DetailHeader sticky compact className="z-10 block py-zero">
        <div className="mx-auto max-w-2xl px-xl py-l sm:px-xxl lg:px-[calc(var(--space-xxl)*4/3)]">
          {/* Title row with close button */}
          <div className="mb-l flex items-center gap-l">
            <DetailHeaderLeading>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={readOnly}
                onClick={() => guard(() => router.push(`/dashboard/reservations/${reservationId}`))}
              >
                <ArrowLeft className="h-4 w-4" />
                <span className="sr-only">{t("wizard.back")}</span>
              </Button>
            </DetailHeaderLeading>
            <DetailHeaderContent className="space-y-zero">
              <DetailHeaderTitle>{t(`wizard.${type}Inspection`)}</DetailHeaderTitle>
              <DetailHeaderMeta className="text-body-s">
                {t("wizard.reservation")} #{reservationNumber}
              </DetailHeaderMeta>
            </DetailHeaderContent>
            <DetailHeaderActions className="text-muted-foreground text-body-s">
              {currentStepIndex + 1} / {activeSteps.length}
            </DetailHeaderActions>
          </div>

          {/* Progress bar */}
          <Progress value={progress} size="xs" />
        </div>
      </DetailHeader>

      {/* Content */}
      <div className="flex-1 overflow-auto">
        <div className="mx-auto max-w-2xl px-xl py-xxl sm:px-xxl lg:px-[calc(var(--space-xxl)*4/3)]">
          {currentStep === "overview" && (
            <StepOverview
              type={type}
              reservationNumber={reservationNumber}
              customerName={customerName}
              itemCount={items.length}
              onAllOk={handleAllOk}
            />
          )}

          {currentStep === "items" && (
            <StepItems
              items={items}
              inspections={inspections}
              currentItemIndex={currentItemIndex}
              maxPhotos={maxPhotosPerItem}
              readOnly={readOnly}
              onInspectionChange={handleInspectionChange}
              onItemIndexChange={setCurrentItemIndex}
            />
          )}

          {currentStep === "summary" && (
            <StepSummary
              items={items}
              inspections={inspections}
              globalNotes={globalNotes}
              onGlobalNotesChange={setGlobalNotes}
            />
          )}

          {currentStep === "signature" && (
            <StepSignature
              customerName={customerName}
              signature={signature}
              onSignatureChange={setSignature}
            />
          )}
        </div>
      </div>

      {/* Footer: full width, its buttons on the page's column. */}
      <ActionBar placement="sticky" className="px-zero sm:px-zero">
        <div className={cn(
          "flex w-full min-w-0 max-w-2xl items-center justify-between gap-xl",
          "mx-auto px-xl",
          "sm:px-xxl lg:px-[calc(var(--space-xxl)*4/3)]",
        )}>
          <Button variant="ghost" touch onClick={handleBack} disabled={isBackDisabled}>
            <ArrowLeft className="mr-m h-4 w-4" />
            {t("wizard.back")}
          </Button>

          {/* Item counter when on items step */}
          {isOnItemsStep && (
            <ActionBarStatus className="text-muted-foreground">
              {currentItemIndex + 1} / {items.length}
            </ActionBarStatus>
          )}

          {isLastStep ? (
            <Button
              data-demo-target="inspection-complete"
              touch
              onClick={handleSubmit}
              isPending={isSubmitting}
              disabled={!canProceed}
            >
              <FileCheck data-slot="icon" />
              {t("wizard.complete")}
            </Button>
          ) : (
            <Button
              data-demo-target="inspection-next"
              touch
              onClick={handleNext}
              disabled={!canProceed}
            >
              {isOnItemsStep && !isLastItem ? t("wizard.next") : t("wizard.continue")}
              <ArrowRight className="ml-m h-4 w-4" />
            </Button>
          )}
        </div>
      </ActionBar>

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
