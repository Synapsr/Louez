"use client";

import { useMemo, useRef, useState, type CSSProperties, type Ref } from "react";

import Link from "next/link";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  ImagePlus,
  Loader2,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  InputPrice,
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@louez/ui";
import { Input } from "@louez/ui";
import { InputQuantity } from "@louez/ui";
import { Label } from "@louez/ui";
import { Badge } from "@louez/ui";
import { Textarea } from "@louez/ui";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@louez/ui";
import {
  Combobox,
  ComboboxCollection,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxTrigger,
} from "@louez/ui";
import { Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { UnitTrackingStockIcon } from "@louez/ui/icons";
import { toastManager } from "@louez/ui";
import { PRODUCT_LIST_LIMITS } from "@louez/validations";
import {
  cn,
  canonicalizeAttributes,
  findMatchingVariant,
  getCurrencySymbol,
  hasCompleteAttributes,
  normalizeAxisKey,
  toDatePickerValue,
} from "@louez/utils";

import {
  buildVariantRegistry,
  type VariantCatalogDefinition,
  type VariantRegistryEntry,
} from "@/components/dashboard/util.variant-registry";
import { remainingListSlots } from "@/components/dashboard/util.product-list-limits";
import {
  VariantManagerDrawer,
  type WithdrawnVariant,
} from "@/components/dashboard/variant-manager";
import { ReservationDatePickerControl } from "@/components/form/form-reservation-date-picker";
import { useImageUpload } from "@/hooks/use-image-upload";
import { apiErrorKey } from "@/lib/orpc/errors";
import { invalidateVariantCatalog } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";
import { productsQueries } from "@/lib/queries/products.queries";
import { IMAGE_UPLOAD_MIME_TYPES } from "@/lib/uploads/image-upload";
import { resolveVariantPresets } from "@/lib/variant-presets";

interface ProductUnitInput {
  id?: string;
  identifier: string;
  notes?: string;
  purchasePrice?: string | null;
  purchasedAt?: string | Date | null;
  images?: string[];
  attributes?: Record<string, string>;
  hasActiveAssignment?: boolean;
}

const MAX_UNIT_IMAGES = 4;

interface BookingAttributeAxisInput {
  key: string;
  label: string;
  position: number;
}

interface EnsureDefinitionInput {
  key?: string;
  label: string;
  kind: "size" | "color" | "custom";
  isActive?: boolean;
  values: Array<{ label: string; colorHex?: string }>;
}

// One color per variant axis — chips on unit rows, dots in the axes list and popup.
const AXIS_CHIP_CLASSES = [
  "bg-blue-500/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  "bg-amber-500/10 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  "bg-violet-500/10 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
];

interface VariantItemData {
  value: string;
  label: string;
  axisKey: string;
  axisLabel: string;
  axisIndex: number;
  colorHex: string | null;
  kind?: "create";
}

interface VariantGroupData {
  value: string;
  label: string;
  colorIndex: number;
  items: VariantItemData[];
}

const getVariantSearchRank = (label: string, query: string) => {
  if (!query) return 0;

  const normalizedLabel = normalizeAxisKey(label);
  const normalizedQuery = normalizeAxisKey(query);
  if (normalizedLabel === normalizedQuery) return 0;
  if (normalizedLabel.startsWith(normalizedQuery)) return 1;
  if (normalizedLabel.includes(normalizedQuery)) return 2;
  return 3;
};

/** Real color swatch — only shown for values of a color-kind variant. */
function ColorSwatch({ colorHex }: { colorHex: string }) {
  return (
    <span
      className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/15 ring-inset"
      style={{ backgroundColor: colorHex }}
    />
  );
}

/**
 * The values a variant cell offers: catalog/preset values first (shared across
 * products), then ad-hoc values already used by this product's units, and —
 * while typing — a « Créer » entry per variant. One group per variant.
 */
function useVariantGroups(
  registry: VariantRegistryEntry[],
  existingValuesByAxis: Record<string, string[]>,
  query: string,
) {
  return useMemo<VariantGroupData[]>(() => {
    const result: VariantGroupData[] = [];
    const trimmed = query.trim();

    for (const entry of registry) {
      const seen = new Set<string>();
      const groupItems: VariantItemData[] = [];
      for (const value of entry.values) {
        if (seen.has(value.label.toLowerCase())) continue;
        seen.add(value.label.toLowerCase());
        groupItems.push({
          value: `${entry.key}::${value.label}`,
          label: value.label,
          axisKey: entry.key,
          axisLabel: entry.label,
          axisIndex: entry.colorIndex,
          colorHex: value.colorHex,
        });
      }
      for (const value of existingValuesByAxis[entry.key] || []) {
        if (seen.has(value.toLowerCase())) continue;
        seen.add(value.toLowerCase());
        groupItems.push({
          value: `${entry.key}::${value}`,
          label: value,
          axisKey: entry.key,
          axisLabel: entry.label,
          axisIndex: entry.colorIndex,
          colorHex: null,
        });
      }
      if (trimmed && !seen.has(trimmed.toLowerCase())) {
        groupItems.push({
          value: `create::${entry.key}`,
          label: trimmed,
          axisKey: entry.key,
          axisLabel: entry.label,
          axisIndex: entry.colorIndex,
          colorHex: null,
          kind: "create",
        });
      }
      if (trimmed) {
        groupItems.sort((left, right) => {
          if (left.kind === "create") return 1;
          if (right.kind === "create") return -1;
          return (
            getVariantSearchRank(left.label, trimmed) - getVariantSearchRank(right.label, trimmed)
          );
        });
      }
      if (groupItems.length > 0) {
        result.push({
          value: entry.key,
          label: entry.label,
          colorIndex: entry.colorIndex,
          items: groupItems,
        });
      }
    }
    return result;
  }, [registry, existingValuesByAxis, query]);
}

/**
 * One variant value of a unit, as a table cell: a single choice (a unit has
 * one pointure), opened on a list with its search field in view
 * (« Rechercher ou créer… »). The column's own values come first; while the
 * product has fewer than 3 variants, the other variants follow, so picking one
 * of their values adds that variant, as the row field did before.
 * `axisKey` is null in the « Variantes » column of a product with none yet.
 */
function UnitVariantCell({
  axisKey,
  registry,
  value,
  existingValuesByAxis,
  disabled,
  hasError,
  quiet = false,
  placeholder,
  ariaLabel,
  onApply,
  onPersistValue,
  triggerRef,
  onManage,
}: {
  axisKey: string | null;
  registry: VariantRegistryEntry[];
  value?: string;
  existingValuesByAxis: Record<string, string[]>;
  disabled: boolean;
  hasError: boolean;
  /** In a unit row: no frame until the row is hovered or the cell focused. */
  quiet?: boolean;
  placeholder: string;
  ariaLabel: string;
  onApply: (patch: Record<string, string>) => void;
  onPersistValue?: (axisKey: string, label: string) => void;
  triggerRef?: Ref<HTMLButtonElement>;
  onManage: () => void;
}) {
  const t = useTranslations("dashboard.products.form.unitTracking");
  const tForm = useTranslations("dashboard.products.form");
  const [query, setQuery] = useState("");
  const anchorRef = useRef<HTMLDivElement>(null);
  const groups = useVariantGroups(registry, existingValuesByAxis, query);

  const selected = useMemo(() => {
    const current = value?.trim().toLowerCase();
    if (!axisKey || !current) return null;
    for (const group of groups) {
      const match = group.items.find(
        (item) => !item.kind && item.axisKey === axisKey && item.label.toLowerCase() === current,
      );
      if (match) return match;
    }
    return null;
  }, [axisKey, groups, value]);
  // A value the lists do not hold (typed before the catalog loaded) still shows.
  const shownLabel = selected?.label ?? value?.trim() ?? "";

  return (
    <div ref={anchorRef} className="min-w-0">
      <Combobox
        items={groups}
        value={selected}
        onValueChange={(item: VariantItemData | null) => {
          if (!item) return;
          if (item.kind === "create") onPersistValue?.(item.axisKey, item.label);
          onApply({ [item.axisKey]: item.label });
          setQuery("");
        }}
        inputValue={query}
        onInputValueChange={(next) => setQuery(next)}
        onOpenChange={(open) => {
          if (!open) setQuery("");
        }}
        itemToStringLabel={(item: VariantItemData | null) => item?.label ?? ""}
        isItemEqualToValue={(a: VariantItemData | null, b: VariantItemData | null) =>
          a?.value === b?.value
        }
        disabled={disabled}
      >
        <ComboboxTrigger
          ref={triggerRef}
          aria-label={shownLabel ? `${ariaLabel} : ${shownLabel}` : ariaLabel}
          aria-invalid={hasError || undefined}
          className={cn(
            "flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-lg border px-2.5 text-left text-base outline-none transition-colors sm:text-sm",
            "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24 data-[popup-open]:border-ring disabled:opacity-64",
            quiet
              ? "border-transparent group-hover/row:border-input group-hover/row:bg-background"
              : "border-input bg-background",
            hasError && "border-destructive/60 group-hover/row:border-destructive/60",
          )}
        >
          {shownLabel ? (
            <span className="flex min-w-0 items-center gap-1.5 font-medium">
              {selected?.colorHex && <ColorSwatch colorHex={selected.colorHex} />}
              <span className="truncate">{shownLabel}</span>
            </span>
          ) : (
            <span className="text-muted-foreground truncate">{placeholder}</span>
          )}
          <ChevronsUpDown className="text-muted-foreground size-3.5 shrink-0" />
        </ComboboxTrigger>
        <ComboboxPopup anchor={anchorRef} className="min-w-56">
          <div className="border-b p-1.5">
            <ComboboxInput
              showTrigger={false}
              size="sm"
              startAddon={<Search />}
              placeholder={tForm("categorySearchPlaceholder")}
              aria-label={tForm("categorySearchPlaceholder")}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !groups.length) event.preventDefault();
              }}
            />
          </div>
          <ComboboxList>
            {(group: VariantGroupData) => (
              <ComboboxGroup key={group.value} items={group.items}>
                <ComboboxGroupLabel>
                  <span
                    className={cn(
                      "inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium",
                      AXIS_CHIP_CLASSES[group.colorIndex % AXIS_CHIP_CLASSES.length],
                    )}
                  >
                    {group.label}
                  </span>
                </ComboboxGroupLabel>
                <ComboboxCollection>
                  {(item: VariantItemData) =>
                    item.kind === "create" ? (
                      <ComboboxItem key={item.value} value={item}>
                        <span className="text-primary flex items-center gap-1.5 font-medium">
                          <Plus className="h-3.5 w-3.5" />
                          {t("createVariantValue", { value: item.label, axis: item.axisLabel })}
                        </span>
                      </ComboboxItem>
                    ) : (
                      <ComboboxItem key={item.value} value={item}>
                        <span className="flex w-full min-w-0 items-center gap-2">
                          {item.colorHex && <ColorSwatch colorHex={item.colorHex} />}
                          <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        </span>
                      </ComboboxItem>
                    )
                  }
                </ComboboxCollection>
              </ComboboxGroup>
            )}
          </ComboboxList>
          <div className="border-t p-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-foreground w-full justify-between"
              onClick={onManage}
            >
              <span className="flex items-center gap-1.5">
                <Settings2 className="size-4" />
                {t("manageVariants")}
              </span>
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </ComboboxPopup>
      </Combobox>
    </div>
  );
}

/** A variant column of the units table: its variant (null for « Variantes »,
 *  shown while the product has none) and what its cells list. */
interface UnitVariantColumn {
  key: string;
  axisKey: string | null;
  label: string;
  listed: VariantRegistryEntry[];
}

/** Shared column template of the header, the rows and the add line (CSS vars
 *  set on the table): identifier, one column per variant, the row actions. */
const UNIT_GRID =
  "grid items-start gap-2 grid-cols-(--unit-cols-m) sm:grid-cols-(--unit-cols) sm:items-center";

function UnitRow({
  unit,
  index,
  unitCount,
  bookingAttributeAxes,
  existingValuesByAxis,
  columns,
  isDuplicate,
  isEmpty,
  disabled,
  productId,
  currency,
  onUpdate,
  onUpdateAttributes,
  onPersistVariantValue,
  onManageVariants,
  onRemove,
  onTouch,
  onApplyPurchaseToAll,
}: {
  unit: ProductUnitInput;
  index: number;
  unitCount: number;
  bookingAttributeAxes: BookingAttributeAxisInput[];
  existingValuesByAxis: Record<string, string[]>;
  columns: UnitVariantColumn[];
  isDuplicate: boolean;
  isEmpty: boolean;
  disabled: boolean;
  productId?: string;
  currency: string;
  onUpdate: (index: number, patch: Partial<ProductUnitInput>) => void;
  onUpdateAttributes: (index: number, patch: Record<string, string>) => void;
  onPersistVariantValue: (axisKey: string, label: string) => void;
  onManageVariants: () => void;
  onRemove: (index: number) => void;
  onTouch: (index: number) => void;
  onApplyPurchaseToAll: (index: number) => void;
}) {
  const t = useTranslations("dashboard.products.form.unitTracking");
  const tCommon = useTranslations("common");
  const tReservationForm = useTranslations("dashboard.reservations.manualForm");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { uploadImage, deleteImage, isUploading } = useImageUpload("product");

  const handleImageFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const currentImages = unit.images ?? [];
    const files = Array.from(fileList).slice(0, MAX_UNIT_IMAGES - currentImages.length);
    const uploadedUrls: string[] = [];
    for (const file of files) {
      try {
        const uploaded = await uploadImage(file);
        uploadedUrls.push(uploaded.url);
      } catch {
        toastManager.add({ title: tCommon("error"), type: "error" });
      }
    }
    if (uploadedUrls.length > 0) {
      onUpdate(index, { images: [...currentImages, ...uploadedUrls] });
    }
  };

  const handleRemoveImage = (url: string) => {
    onUpdate(index, {
      images: (unit.images ?? []).filter((image) => image !== url),
    });
    // New-unit images were uploaded in this session — safe to clean up storage.
    void deleteImage(url).catch(() => {});
  };

  const missingVariantValue = bookingAttributeAxes.some(
    (axis) => !unit.attributes?.[axis.key]?.trim(),
  );
  const isExistingUnit = Boolean(unit.id);
  const hasActiveAssignment = unit.hasActiveAssignment ?? false;
  const hasPurchase =
    !!(typeof unit.purchasePrice === "string" && unit.purchasePrice.trim()) || !!unit.purchasedAt;
  const canApplyToAll = !isExistingUnit && unitCount > 1 && hasPurchase;
  const inventoryHref = productId ? `/dashboard/products/${productId}` : null;

  return (
    <div
      className={cn(
        "group/row border-b transition-colors last:border-b-0 hover:bg-muted/40",
        isDuplicate && "bg-destructive/5 hover:bg-destructive/5",
      )}
    >
      <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
        <div className={cn(UNIT_GRID, "px-2 py-1.5")}>
          {/* Identifier: a field without a frame until the row is hovered. */}
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex min-w-0 items-center gap-2">
              <Input
                aria-label={t("identifier")}
                placeholder={t("identifierPlaceholder")}
                value={unit.identifier}
                onChange={(e) => onUpdate(index, { identifier: e.target.value })}
                onBlur={() => onTouch(index)}
                className={cn(
                  "flex-1 border-transparent bg-transparent not-dark:bg-transparent before:hidden group-hover/row:border-input group-hover/row:bg-background has-focus-visible:border-ring has-focus-visible:bg-background dark:bg-transparent",
                  (isDuplicate || isEmpty) &&
                    "border-destructive/60 group-hover/row:border-destructive/60",
                )}
                disabled={disabled}
              />
              {hasActiveAssignment && <Badge variant="expired">{t("assignedUnit")}</Badge>}
            </div>
            {isEmpty && <p className="text-destructive px-1 text-xs">{t("identifierRequired")}</p>}
          </div>

          {/* One cell per variant column; under the identifier on a phone when
              the product has two or three. */}
          <div
            className={cn(
              columns.length > 1
                ? "col-span-2 row-start-2 grid grid-cols-(--unit-axes) gap-2 sm:contents"
                : "contents",
            )}
          >
            {columns.map((column) => (
              <UnitVariantCell
                key={column.key}
                axisKey={column.axisKey}
                registry={column.listed}
                value={column.axisKey ? unit.attributes?.[column.axisKey] : undefined}
                existingValuesByAxis={existingValuesByAxis}
                disabled={disabled}
                hasError={Boolean(column.axisKey) && missingVariantValue && !unit.attributes?.[column.axisKey ?? ""]?.trim()}
                quiet={Boolean(column.axisKey)}
                placeholder={column.axisKey ? column.label : column.listed.map((entry) => entry.label).join(", ")}
                ariaLabel={column.label}
                onApply={(patch) => onUpdateAttributes(index, patch)}
                onPersistValue={onPersistVariantValue}
                onManage={onManageVariants}
              />
            ))}
          </div>

          {/* Details and delete stay quiet: shown in full on the hovered row
              (always on a touch screen), each named by its tooltip. */}
          <div className="flex items-center justify-end gap-0.5">
            <Tooltip>
              {/* The collapsible is controlled: the button toggles it itself, so
                  the tooltip can own the trigger. */}
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground h-8 w-8 shrink-0"
                    disabled={disabled}
                    aria-label={t("unitDetails")}
                    aria-expanded={detailsOpen}
                    onClick={() => setDetailsOpen((open) => !open)}
                  />
                }
              >
                <ChevronDown
                  className={cn(
                    "h-4 w-4 transition-transform duration-200 ease-out",
                    detailsOpen && "rotate-180",
                  )}
                />
              </TooltipTrigger>
              <TooltipContent>{t("unitDetails")}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => onRemove(index)}
                    disabled={disabled || hasActiveAssignment}
                    aria-label={hasActiveAssignment ? t("deleteWarning") : t("deleteConfirm")}
                    className="text-muted-foreground hover:text-destructive h-8 w-8 shrink-0 opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 max-sm:opacity-100"
                  />
                }
              >
                <Trash2 className="h-4 w-4" />
              </TooltipTrigger>
              <TooltipContent>
                <p>{hasActiveAssignment ? t("deleteWarning") : t("deleteConfirm")}</p>
              </TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Expanded details: product form only edits details for new units. */}
        <CollapsibleContent className="p-1 pt-0">
          <div className="space-y-0 rounded-lg bg-sidebar px-3 pt-3 pb-3">
            {isExistingUnit ? (
              <p className="text-muted-foreground text-sm">
                {t("existingUnitDetailsHint")}{" "}
                {inventoryHref && (
                  <Link
                    href={inventoryHref}
                    className="text-primary font-medium underline-offset-4 hover:underline"
                  >
                    {t("openInventoryDetails")}
                  </Link>
                )}
              </p>
            ) : (
              <>
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground text-xs font-medium">
                      {t("purchaseDetails")}
                    </span>
                    {canApplyToAll && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground h-6 px-2 text-xs"
                        onClick={() => onApplyPurchaseToAll(index)}
                        disabled={disabled}
                      >
                        {t("applyPurchaseToAll")}
                      </Button>
                    )}
                  </div>
                  <div className="mt-1.5 grid items-start gap-1 sm:grid-cols-2">
                    <InputPrice
                      value={
                        typeof unit.purchasePrice === "string"
                          ? parseFloat(unit.purchasePrice.replace(",", ".")) || 0
                          : 0
                      }
                      onValueCommitted={(price) =>
                        onUpdate(index, {
                          purchasePrice: price > 0 ? String(price) : "",
                        })
                      }
                      suffix={getCurrencySymbol(currency)}
                      ariaLabel={t("purchasePrice")}
                      disabled={disabled}
                    />
                    <ReservationDatePickerControl
                      value={toDatePickerValue(unit.purchasedAt)}
                      onChange={(date) => onUpdate(index, { purchasedAt: date ?? null })}
                      showTime={false}
                      disabled={disabled}
                      placeholder={tReservationForm("pickDate")}
                    />
                  </div>
                </div>{" "}
                <div>
                  <span className="text-muted-foreground text-xs font-medium">
                    {t("unitImages")}
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {(unit.images ?? []).map((url) => (
                      <div
                        key={url}
                        className="group/image relative size-16 overflow-hidden rounded-md border"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt="" className="h-full w-full object-cover" />
                        <button
                          type="button"
                          className="bg-background/80 hover:text-destructive absolute top-0.5 right-0.5 rounded-sm p-0.5 opacity-0 transition-opacity group-hover/image:opacity-100"
                          onClick={() => handleRemoveImage(url)}
                          disabled={disabled}
                          aria-label={tCommon("delete")}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    {(unit.images?.length ?? 0) < MAX_UNIT_IMAGES && (
                      <label
                        className={cn(
                          "border-muted-foreground/25 text-muted-foreground hover:border-muted-foreground/40 hover:text-foreground flex size-16 cursor-pointer items-center justify-center rounded-md border border-dashed transition-colors",
                          (disabled || isUploading) && "pointer-events-none opacity-50",
                        )}
                      >
                        {isUploading ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <ImagePlus className="h-4 w-4" />
                        )}
                        <input
                          type="file"
                          accept={IMAGE_UPLOAD_MIME_TYPES.join(",")}
                          multiple
                          className="sr-only"
                          onChange={(e) => {
                            void handleImageFiles(e.target.files);
                            e.target.value = "";
                          }}
                          disabled={disabled || isUploading}
                        />
                      </label>
                    )}
                  </div>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs font-medium">{t("notes")}</span>
                  <Textarea
                    placeholder={t("notesPlaceholder")}
                    value={unit.notes || ""}
                    onChange={(e) => onUpdate(index, { notes: e.target.value })}
                    className="mt-1.5 min-h-15 text-sm"
                    disabled={disabled}
                  />
                </div>
              </>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

interface UnitTrackingEditorProps {
  trackUnits: boolean;
  bookingAttributeAxes: BookingAttributeAxisInput[];
  onBookingAttributeAxesChange: (axes: BookingAttributeAxisInput[]) => void;
  units: ProductUnitInput[];
  onChange: (units: ProductUnitInput[]) => void;
  quantity: string;
  onQuantityChange: (value: string) => void;
  currency: string;
  defaultPrefix?: string;
  disabled?: boolean;
  showValidationErrors?: boolean;
  productId?: string;
  /** Deleting a catalog variant or value needs the member's delete permission. */
  canDelete?: boolean;
}

const MAX_GENERATED_UNITS = 100;

function getNextSequenceNumber(units: ProductUnitInput[], prefix: string): number {
  const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}0*(\\d+)$`, "i");
  let max = 0;
  for (const unit of units) {
    const match = unit.identifier.trim().match(pattern);
    if (match) {
      const value = parseInt(match[1], 10);
      if (!isNaN(value) && value > max) max = value;
    }
  }
  return max + 1;
}

export function UnitTrackingEditor({
  trackUnits,
  bookingAttributeAxes,
  onBookingAttributeAxesChange,
  units,
  onChange,
  quantity,
  onQuantityChange,
  currency,
  defaultPrefix = "",
  disabled = false,
  showValidationErrors = false,
  productId,
  canDelete = false,
}: UnitTrackingEditorProps) {
  const t = useTranslations("dashboard.products.form.unitTracking");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  // The editor mounts once the stock choice is made. Arriving on unit tracking
  // with a declared quantity seeds the generator with it, instead of creating
  // empty (and invalid) unit rows.
  const declaredQuantity = parseInt(quantity, 10);
  const seedsGenerator = trackUnits && units.length === 0 && declaredQuantity > 0;
  const [genPrefix, setGenPrefix] = useState("");
  // The prefix field shows the suggestion from the product name as its value
  // (not a grey example), until the merchant types their own.
  const [prefixEdited, setPrefixEdited] = useState(false);
  const [genCount, setGenCount] = useState(() =>
    seedsGenerator ? String(Math.min(declaredQuantity, MAX_GENERATED_UNITS)) : "5",
  );
  const [touchedUnits, setTouchedUnits] = useState<Set<number>>(new Set());
  const [newRef, setNewRef] = useState("");
  const [newRefAttributes, setNewRefAttributes] = useState<Record<string, string>>({});
  const newRefInputRef = useRef<HTMLInputElement>(null);
  const newRefVariantsInputRef = useRef<HTMLButtonElement>(null);
  const [generatorOpen, setGeneratorOpen] = useState(seedsGenerator && declaredQuantity > 1);

  // Store-level shared variant catalog
  const queryClient = useQueryClient();
  const variantCatalogQuery = useQuery(productsQueries.variants());
  const variantCatalog: VariantCatalogDefinition[] = variantCatalogQuery.data?.items ?? [];
  const invalidateVariants = () => invalidateVariantCatalog(queryClient);
  const ensureDefinitionMutation = useMutation(
    orpc.dashboard.products.ensureVariantDefinition.mutationOptions({
      onSuccess: () => invalidateVariants(),
    }),
  );
  const createValueMutation = useMutation(
    orpc.dashboard.products.createVariantValue.mutationOptions({
      onSuccess: () => invalidateVariants(),
    }),
  );

  const [variantManagerOpen, setVariantManagerOpen] = useState(false);

  // System presets resolved with the current locale's labels
  const resolvedPresets = useMemo(() => resolveVariantPresets((key) => String(t.raw(key))), [t]);
  // Everything selectable in the row combobox: the product's own axes, active
  // definitions, and default presets without a saved preference.
  const variantRegistry = useMemo(
    () => buildVariantRegistry(bookingAttributeAxes, variantCatalog, resolvedPresets),
    [bookingAttributeAxes, resolvedPresets, variantCatalog],
  );

  const registryByKey = useMemo(
    () => new Map(variantRegistry.map((entry) => [entry.key, entry])),
    [variantRegistry],
  );

  const ensureVariantDefinition = async (input: EnsureDefinitionInput) => {
    try {
      return await ensureDefinitionMutation.mutateAsync(input);
    } catch (error) {
      const key = apiErrorKey(error);
      toastManager.add({
        title: key && tErrors.has(key) ? tErrors(key) : tCommon("error"),
        type: "error",
      });
      return null;
    }
  };

  const adoptRegistryEntry = (entry: VariantRegistryEntry) =>
    ensureVariantDefinition({
      key: entry.catalogKey,
      label: entry.label,
      kind: entry.kind,
      values: entry.values.map((value) => ({
        label: value.label,
        colorHex: value.colorHex ?? undefined,
      })),
    });

  const persistVariantValue = async (axisKey: string, label: string) => {
    const entry = registryByKey.get(axisKey);
    if (!entry) return;
    if (entry.values.some((value) => value.label.toLowerCase() === label.toLowerCase())) return;
    let definitionId = entry.definitionId;
    if (!definitionId) {
      definitionId = (await adoptRegistryEntry(entry))?.id;
    }
    if (definitionId) createValueMutation.mutate({ definitionId, label });
  };

  const effectivePrefix = prefixEdited ? genPrefix : defaultPrefix;

  const trackedUnitsCount = units.length;

  const duplicateIdentifiers = useMemo(() => {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    for (const unit of units) {
      const normalized = unit.identifier.trim().toLowerCase();
      if (normalized && seen.has(normalized)) {
        duplicates.add(normalized);
      }
      seen.add(normalized);
    }
    return duplicates;
  }, [units]);

  const existingValuesByAxis = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const axis of bookingAttributeAxes) {
      const uniqueValues = new Set<string>();
      for (const unit of units) {
        const val = unit.attributes?.[axis.key]?.trim();
        if (val) uniqueValues.add(val);
      }
      map[axis.key] = Array.from(uniqueValues).sort();
    }
    return map;
  }, [bookingAttributeAxes, units]);

  const newRefVariantRegistry = variantRegistry.filter((entry) =>
    bookingAttributeAxes.some((axis) => axis.key === entry.key),
  );
  const newRefValuesByAxis = Object.fromEntries(
    bookingAttributeAxes.map((axis) => [
      axis.key,
      [...(existingValuesByAxis[axis.key] ?? []), newRefAttributes[axis.key]].filter(
        (value): value is string => Boolean(value),
      ),
    ]),
  );
  const newRefHasRequiredVariants = hasCompleteAttributes(bookingAttributeAxes, newRefAttributes);

  const missingAttributeCount = useMemo(() => {
    if (bookingAttributeAxes.length === 0) return 0;
    return units.filter((unit) => {
      return bookingAttributeAxes.some((axis) => !unit.attributes?.[axis.key]?.trim());
    }).length;
  }, [bookingAttributeAxes, units]);

  // The table's variant columns: one per variant of the product, each listing
  // its values first and, below 3 variants, the others (picking one of their
  // values adds that variant). Without any yet, one « Variantes » column
  // offers them all, as the row field did.
  const unusedVariantEntries = variantRegistry.filter(
    (entry) => !bookingAttributeAxes.some((axis) => axis.key === entry.key),
  );
  const canAddVariant = bookingAttributeAxes.length < 3;
  const variantColumns: UnitVariantColumn[] =
    bookingAttributeAxes.length > 0
      ? bookingAttributeAxes.map((axis) => {
          const entry = registryByKey.get(axis.key);
          return {
            key: axis.key,
            axisKey: axis.key,
            label: axis.label,
            listed: [...(entry ? [entry] : []), ...(canAddVariant ? unusedVariantEntries : [])],
          };
        })
      : variantRegistry.length > 0
        ? [{ key: "__variants", axisKey: null, label: t("variantsTitle"), listed: variantRegistry }]
        : [];
  const axisCount = bookingAttributeAxes.length;
  const columnCount = variantColumns.length;
  const unitGridVars = {
    "--unit-cols": `minmax(0,1.2fr) ${columnCount ? `repeat(${columnCount},minmax(0,1fr)) ` : ""}4.5rem`,
    "--unit-cols-m":
      columnCount === 1
        ? `minmax(0,1fr) minmax(0,${axisCount ? "5.5rem" : "1fr"}) 4.25rem`
        : "minmax(0,1fr) 4.25rem",
    "--unit-axes": `repeat(${Math.max(columnCount, 1)},minmax(0,1fr))`,
    "--unit-add-cols": `minmax(0,1.2fr) ${axisCount ? `repeat(${axisCount},minmax(0,1fr)) ` : ""}auto`,
    "--unit-add-axes": `repeat(${Math.max(axisCount, 1)},minmax(0,1fr))`,
  } as CSSProperties;
  const openVariantManager = () => setVariantManagerOpen(true);

  // The API holds a product to PRODUCT_LIST_LIMITS.units: past it, adding stops.
  const remainingUnits = remainingListSlots("units", units.length);
  const unitsFull = remainingUnits === 0;

  const generationPreview = useMemo(() => {
    const count = Math.min(parseInt(genCount, 10) || 0, MAX_GENERATED_UNITS, remainingUnits);
    if (!effectivePrefix.trim() || count < 1) return null;
    const from = getNextSequenceNumber(units, effectivePrefix.trim());
    const to = from + count - 1;
    const padLength = Math.max(2, String(to).length);
    const first = `${effectivePrefix.trim()}${String(from).padStart(padLength, "0")}`;
    if (count === 1) return first;
    const last = `${effectivePrefix.trim()}${String(to).padStart(padLength, "0")}`;
    return `${first} … ${last}`;
  }, [effectivePrefix, genCount, units, remainingUnits]);

  const commitNewRef = () => {
    const identifier = newRef.trim();
    if (disabled || !identifier || unitsFull) return;
    if (!newRefHasRequiredVariants) {
      newRefVariantsInputRef.current?.focus();
      return;
    }
    const attributes = canonicalizeAttributes(bookingAttributeAxes, newRefAttributes);
    onChange([
      ...units,
      {
        identifier,
        notes: "",
        purchasePrice: "",
        purchasedAt: null,
        images: [],
        attributes,
      },
    ]);
    for (const [axisKey, value] of Object.entries(attributes)) {
      void persistVariantValue(axisKey, value);
    }
    setNewRef("");
    setNewRefAttributes({});
    newRefInputRef.current?.focus();
  };

  const removeUnit = (index: number) => {
    onChange(units.filter((_, i) => i !== index));
  };

  const updateUnit = (index: number, patch: Partial<ProductUnitInput>) => {
    const newUnits = [...units];
    newUnits[index] = { ...newUnits[index], ...patch };
    onChange(newUnits);
  };

  const updateUnitAttributes = (index: number, patch: Record<string, string>) => {
    const newUnits = [...units];
    newUnits[index] = {
      ...newUnits[index],
      attributes: {
        ...newUnits[index].attributes,
        ...patch,
      },
    };
    onChange(newUnits);
  };

  const applyPurchaseToAll = (sourceIndex: number) => {
    const source = units[sourceIndex];
    if (!source) return;
    onChange(
      units.map((unit) =>
        unit.id
          ? unit
          : {
              ...unit,
              purchasePrice: source.purchasePrice,
              purchasedAt: source.purchasedAt,
            },
      ),
    );
  };

  /**
   * Applies a variant patch coming from a row combobox. Selecting a value of
   * a variant not yet on the product implicitly adds the axis (adopting the
   * preset into the catalog when needed), capped at 3 axes.
   */
  const applyVariantPatch = (index: number, patch: Record<string, string>) => {
    const nextPatch: Record<string, string> = {};
    let axes = bookingAttributeAxes;

    for (const [key, value] of Object.entries(patch)) {
      const existingAxis = findMatchingVariant(key, axes);
      if (!existingAxis) {
        if (!value) continue;
        if (axes.length >= 3) {
          toastManager.add({ title: t("variantsMaxReached"), type: "error" });
          continue;
        }
        const entry = registryByKey.get(key);
        if (!entry) continue;
        if (!entry.definitionId) {
          // Preset: adopt it into the shared catalog (idempotent).
          void adoptRegistryEntry(entry);
        }
        axes = [...axes, { key, label: entry.label, position: axes.length }];
      }
      nextPatch[existingAxis?.key ?? key] = value;
    }

    if (axes !== bookingAttributeAxes) onBookingAttributeAxesChange(axes);
    if (Object.keys(nextPatch).length > 0) updateUnitAttributes(index, nextPatch);
  };

  const removeBookingAxis = (key: string) => {
    const nextAxes = bookingAttributeAxes
      .filter((axis) => axis.key !== key)
      .map((axis, index) => ({ ...axis, position: index }));
    onBookingAttributeAxesChange(nextAxes);

    if (units.length > 0) {
      const nextUnits = units.map((unit) => {
        const attributes = { ...unit.attributes };
        delete attributes[key];
        return { ...unit, attributes };
      });
      onChange(nextUnits);
    }
  };

  // The catalogue drawer opens inside this form: a variant withdrawn there
  // must leave the draft too, or saving would put it straight back.
  const withdrawVariantFromDraft = (variant: WithdrawnVariant) => {
    const matches = (key: string) => findMatchingVariant(key, [variant]) !== undefined;
    const nextAxes = bookingAttributeAxes.filter((axis) => !matches(axis.key));
    if (nextAxes.length !== bookingAttributeAxes.length) {
      onBookingAttributeAxesChange(nextAxes.map((axis, index) => ({ ...axis, position: index })));
    }
    if (units.some((unit) => Object.keys(unit.attributes ?? {}).some(matches))) {
      onChange(
        units.map((unit) => ({
          ...unit,
          attributes: Object.fromEntries(
            Object.entries(unit.attributes ?? {}).filter(([key]) => !matches(key)),
          ),
        })),
      );
    }
  };

  const handleGenerate = () => {
    const prefix = effectivePrefix.trim();
    const count = Math.min(parseInt(genCount, 10) || 0, MAX_GENERATED_UNITS, remainingUnits);
    if (!prefix || count < 1) return;

    const from = getNextSequenceNumber(units, prefix);
    const to = from + count - 1;
    const padLength = Math.max(2, String(to).length);

    const newUnits: ProductUnitInput[] = [];
    for (let i = from; i <= to; i++) {
      const identifier = `${prefix}${String(i).padStart(padLength, "0")}`;
      if (!units.some((u) => u.identifier.toLowerCase() === identifier.toLowerCase())) {
        newUnits.push({
          identifier,
          notes: "",
          purchasePrice: "",
          purchasedAt: null,
          images: [],
          attributes: {},
        });
      }
    }

    if (newUnits.length > 0) {
      onChange([...units, ...newUnits]);
    }
  };

  // Adding one unit: its reference, its value for each variant of the product,
  // then « Ajouter ». The same columns as the table above it.
  const addLine = (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-(--unit-add-cols)">
      <Input
        ref={newRefInputRef}
        aria-label={t("identifier")}
        value={newRef}
        onChange={(e) => setNewRef(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commitNewRef();
          }
        }}
        placeholder={t("addRefPlaceholder")}
        disabled={disabled}
        className="min-w-0"
      />
      {axisCount > 0 ? (
        <div className="col-span-2 row-start-2 grid grid-cols-(--unit-add-axes) gap-2 sm:contents">
          {bookingAttributeAxes.map((axis, axisIndex) => (
            <UnitVariantCell
              key={axis.key}
              axisKey={axis.key}
              registry={newRefVariantRegistry.filter((entry) => entry.key === axis.key)}
              value={newRefAttributes[axis.key]}
              existingValuesByAxis={newRefValuesByAxis}
              disabled={disabled}
              hasError={false}
              placeholder={axis.label}
              ariaLabel={`${t("addUnit")} — ${axis.label}`}
              triggerRef={axisIndex === 0 ? newRefVariantsInputRef : undefined}
              onApply={(patch) => setNewRefAttributes((current) => ({ ...current, ...patch }))}
              onManage={openVariantManager}
            />
          ))}
        </div>
      ) : null}
      <Button
        type="button"
        className="shrink-0"
        variant="outline"
        onClick={commitNewRef}
        disabled={disabled || unitsFull || !newRef.trim() || !newRefHasRequiredVariants}
      >
        <Plus data-slot="icon" className="size-4" />
        {t("addUnit")}
      </Button>
    </div>
  );

  return (
    <div className="space-y-2">
      {/* Quantity field (simple mode) */}
      {!trackUnits && (
        <div className="grid gap-2">
          <Label>{t("quantityLabel")}</Label>
          <InputQuantity
            variant="field"
            className="w-fit"
            value={parseInt(quantity, 10) || 1}
            onChange={(next) => onQuantityChange(String(next))}
            min={1}
            disabled={disabled}
            ariaLabel={t("quantityLabel")}
          />
        </div>
      )}

      {trackUnits && (
        <div className="space-y-3" style={unitGridVars}>
          {/* Title and count; the variant tools live in the table's columns. */}
          <div className="flex flex-wrap items-center gap-2">
            <Label>{t("title")}</Label>
            <Badge variant="expired" className="border">
              {trackedUnitsCount}
            </Badge>
          </div>

          <Collapsible open={generatorOpen} onOpenChange={setGeneratorOpen} className="space-y-3">
            {units.length === 0 ? (
              // Nothing registered yet: what the list is for, and the usual
              // way to fill it — a series — as the main action.
              <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center">
                <span
                  aria-hidden
                  className="bg-primary/10 text-primary mb-1 flex size-10 items-center justify-center rounded-lg"
                >
                  <UnitTrackingStockIcon className="size-5" />
                </span>
                <p className="text-sm font-semibold">{t("noUnitsRegistered")}</p>
                <p className="text-muted-foreground max-w-sm text-sm text-balance">
                  {t("noUnitsHint")}
                </p>
                <CollapsibleTrigger
                  render={<Button type="button" className="mt-2" disabled={disabled || unitsFull} />}
                >
                  {t("generateSeries")}
                  <ChevronDown
                    data-slot="icon"
                    className={cn(
                      "transition-transform duration-200 ease-out",
                      generatorOpen && "rotate-180",
                    )}
                  />
                </CollapsibleTrigger>
              </div>
            ) : (
              <div className="bg-background overflow-hidden rounded-xl border">
                {/* Column names, with each variant's actions (remove it from
                    the product, open the shared catalog). Hidden on a phone,
                    where each cell names itself. */}
                <div
                  className={cn(
                    UNIT_GRID,
                    "bg-muted/50 text-muted-foreground hidden border-b px-2 py-1.5 text-xs font-medium sm:grid",
                  )}
                >
                  <span className="px-2.5">{t("identifier")}</span>
                  {variantColumns.map((column) => (
                    <div key={column.key} className="flex min-w-0 items-center gap-1 px-2.5">
                      <span className="truncate">{column.label}</span>
                      {column.axisKey ? (
                        <Menu>
                          <MenuTrigger
                            render={
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                className="text-muted-foreground hover:text-foreground size-6"
                                disabled={disabled}
                                aria-label={`${column.label} — ${t("variantsTitle")}`}
                              />
                            }
                          >
                            <MoreHorizontal className="size-4" />
                          </MenuTrigger>
                          <MenuPopup align="start">
                            <MenuItem
                              variant="destructive"
                              onClick={() => removeBookingAxis(column.axisKey as string)}
                            >
                              <Trash2 />
                              {t("withdrawVariantConfirm")}
                            </MenuItem>
                            <MenuSeparator />
                            <MenuItem onClick={openVariantManager}>
                              <Settings2 />
                              {t("manageVariants")}
                            </MenuItem>
                          </MenuPopup>
                        </Menu>
                      ) : null}
                    </div>
                  ))}
                  <span />
                </div>

                {units.map((unit, index) => {
                  const isDuplicate =
                    unit.identifier.trim() &&
                    duplicateIdentifiers.has(unit.identifier.trim().toLowerCase());
                  const isEmpty =
                    (touchedUnits.has(index) || showValidationErrors) && !unit.identifier.trim();

                  return (
                    <UnitRow
                      key={unit.id || `new-${index}`}
                      unit={unit}
                      index={index}
                      unitCount={units.length}
                      bookingAttributeAxes={bookingAttributeAxes}
                      existingValuesByAxis={existingValuesByAxis}
                      columns={variantColumns}
                      isDuplicate={!!isDuplicate}
                      isEmpty={isEmpty}
                      disabled={disabled}
                      productId={productId}
                      currency={currency}
                      onUpdate={updateUnit}
                      onUpdateAttributes={applyVariantPatch}
                      onPersistVariantValue={persistVariantValue}
                      onManageVariants={openVariantManager}
                      onRemove={removeUnit}
                      onTouch={(i) => setTouchedUnits((prev) => new Set(prev).add(i))}
                      onApplyPurchaseToAll={applyPurchaseToAll}
                    />
                  );
                })}

                {/* The table's last line adds one unit, with its variant values
                    when the product has variants. */}
                <div className="border-t border-dashed p-2">{addLine}</div>
              </div>
            )}

            {/* A product sold by size or colour usually wants a variant: said
                once units exist and none is set. */}
            {units.length > 0 && axisCount === 0 && variantRegistry.length > 0 ? (
              <p className="bg-muted/50 text-muted-foreground rounded-lg px-3 py-2.5 text-sm">
                {t("variantsEmptyHint")}
              </p>
            ) : null}

            {units.length > 0 ? (
              <CollapsibleTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-primary hover:text-primary aria-expanded:text-primary -ml-2.5 h-7 bg-transparent text-sm hover:bg-transparent aria-expanded:bg-transparent data-[panel-open]:bg-transparent max-sm:h-11"
                    disabled={disabled || unitsFull}
                  />
                }
              >
                {t("generateSeries")}
                <ChevronDown
                  data-slot="icon"
                  className={cn(
                    "transition-transform duration-200 ease-out",
                    generatorOpen && "rotate-180",
                  )}
                />
              </CollapsibleTrigger>
            ) : null}

            <CollapsibleContent>
              <div className="bg-well/70 rounded-xl p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-30 flex-1">
                    <Label className="text-muted-foreground text-xs">{t("bulkPrefix")}</Label>
                    <Input
                      placeholder={t("bulkPrefixPlaceholder")}
                      value={effectivePrefix}
                      onChange={(e) => {
                        setPrefixEdited(true);
                        setGenPrefix(e.target.value);
                      }}
                      disabled={disabled}
                    />
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-xs">{t("generatorCount")}</Label>
                    <InputQuantity
                      variant="field"
                      value={parseInt(genCount, 10) || 1}
                      onChange={(next) => setGenCount(String(next))}
                      min={1}
                      max={MAX_GENERATED_UNITS}
                      disabled={disabled}
                      ariaLabel={t("generatorCount")}
                    />
                  </div>
                  <Button
                    type="button"
                    onClick={handleGenerate}
                    disabled={disabled || unitsFull || !effectivePrefix.trim()}
                  >
                    {t("bulkGenerate")}
                  </Button>
                </div>
                <p className="text-muted-foreground mt-2 text-xs">
                  {generationPreview
                    ? `${t("bulkPreview")} : ${generationPreview}`
                    : t("generatorHint")}
                </p>
              </div>
            </CollapsibleContent>

            {/* No unit yet: one by one, under the series. */}
            {units.length === 0 ? addLine : null}
          </Collapsible>

          {/* Warnings */}
          {unitsFull && (
            <div className="bg-muted text-muted-foreground flex items-center gap-2 rounded-md p-3 text-sm">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{t("limitReached", { max: PRODUCT_LIST_LIMITS.units })}</span>
            </div>
          )}
          {duplicateIdentifiers.size > 0 && (
            <div className="bg-destructive/10 text-destructive flex items-center gap-2 rounded-md p-3 text-sm">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{t("duplicateIdentifier")}</span>
            </div>
          )}

          {missingAttributeCount > 0 && (
            <div className="bg-destructive/10 text-destructive flex items-center gap-2 rounded-md p-3 text-sm">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                {t("missingAttributesWarning", {
                  count: missingAttributeCount,
                })}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Shared variant catalog manager */}
      <VariantManagerDrawer
        open={variantManagerOpen}
        onOpenChange={setVariantManagerOpen}
        onWithdrawn={withdrawVariantFromDraft}
        canDelete={canDelete}
      />
    </div>
  );
}
