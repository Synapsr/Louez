"use client";

import { useMemo, useRef, useState, type CSSProperties, type Ref } from "react";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  ImagePlus,
  Lock,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Alert,
  AlertDescription,
  Button,
  InputPrice,
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
  Spinner,
} from "@louez/ui";
import { Input, InputGroup, InputGroupAddon, InputGroupInput } from "@louez/ui";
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
import { Field, FieldControl, FieldError } from "@louez/ui/components/field";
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

// Variant chips on unit rows and in the popup: stone. The colours only told
// axes apart (categorical); colour is kept for status and choice.
const AXIS_CHIP_CLASS = "bg-muted text-foreground";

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
      className="h-2 w-2 shrink-0 corner-full ring-1 ring-black/15 ring-inset"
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
 * A unit's variant values in one field, one coloured tag per variant
 * (« 37 », « Rose »): the most compact form once a product has two or three.
 * The list opens on its search field (« Rechercher ou créer… »), the product's
 * variants first; a value replaces the variant's previous one (a unit has one
 * pointure), and below 3 variants the others follow, so picking one of their
 * values adds that variant to the product.
 */
function UnitVariantsField({
  registry,
  attributes,
  existingValuesByAxis,
  disabled,
  hasError,
  placeholder,
  ariaLabel,
  onApply,
  onPersistValue,
  triggerRef,
  onManage,
  requiredAxes = [],
  missingTone = "error",
}: {
  registry: VariantRegistryEntry[];
  attributes: Record<string, string> | undefined;
  existingValuesByAxis: Record<string, string[]>;
  disabled: boolean;
  hasError: boolean;
  placeholder: string;
  ariaLabel: string;
  onApply: (patch: Record<string, string>) => void;
  onPersistValue?: (axisKey: string, label: string) => void;
  triggerRef?: Ref<HTMLButtonElement>;
  onManage: () => void;
  /** The product's variants: each one without a value shows as a dashed tag
   *  with its name, so the line says what it still needs. */
  requiredAxes?: BookingAttributeAxisInput[];
  /** Red on a unit's line (it blocks saving), grey on the add line. */
  missingTone?: "error" | "muted";
}) {
  const t = useTranslations("dashboard.products.form.unitTracking");
  const tForm = useTranslations("dashboard.products.form");
  const missingAxes = requiredAxes.filter((axis) => !attributes?.[axis.key]?.trim());
  const [query, setQuery] = useState("");
  const anchorRef = useRef<HTMLDivElement>(null);
  const groups = useVariantGroups(registry, existingValuesByAxis, query);

  // Case-insensitive lookup: a unit may hold "m" while the catalog lists "M".
  const itemsByValue = useMemo(
    () =>
      new Map(
        groups
          .flatMap((group) => group.items)
          .filter((item) => !item.kind)
          .map((item) => [`${item.axisKey}::${item.label.toLowerCase()}`, item]),
      ),
    [groups],
  );

  const selectedItems = registry.flatMap((entry): VariantItemData[] => {
    const value = attributes?.[entry.key]?.trim();
    if (!value) return [];
    return [
      itemsByValue.get(`${entry.key}::${value.toLowerCase()}`) ?? {
        value: `${entry.key}::${value}`,
        label: value,
        axisKey: entry.key,
        axisLabel: entry.label,
        axisIndex: entry.colorIndex,
        colorHex: null,
      },
    ];
  });

  const handleChange = (next: VariantItemData[] | null) => {
    const nextItems = next ?? [];
    const regular = nextItems.filter((item) => !item.kind);
    const creates = nextItems.filter((item) => item.kind === "create");
    const patch: Record<string, string> = {};

    for (const entry of registry) {
      const current = attributes?.[entry.key]?.trim() || "";
      const chosen = regular.filter((item) => item.axisKey === entry.key).map((item) => item.label);
      let nextValue = current;
      if (chosen.length === 0) nextValue = "";
      else if (chosen.length === 1) nextValue = chosen[0];
      else nextValue = chosen.find((v) => v !== current) ?? chosen[chosen.length - 1];
      const created = creates.find((item) => item.axisKey === entry.key);
      if (created) {
        nextValue = created.label;
        onPersistValue?.(entry.key, created.label);
      }
      if (nextValue !== current) patch[entry.key] = nextValue;
    }

    if (Object.keys(patch).length > 0) onApply(patch);
    if (creates.length > 0) setQuery("");
  };

  return (
    <div ref={anchorRef} className="min-w-0">
      <Combobox
        items={groups}
        multiple
        value={selectedItems}
        onValueChange={handleChange}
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
        {/* Framed as every field, so it reads as editable. */}
        <ComboboxTrigger
          ref={triggerRef}
          aria-label={
            selectedItems.length
              ? `${ariaLabel} : ${selectedItems.map((item) => item.label).join(", ")}`
              : ariaLabel
          }
          aria-invalid={hasError || undefined}
          className={cn(
            "flex min-h-9 w-full min-w-0 items-center justify-between gap-m",
            "corner-m edge-s px-s py-xs",
            "text-left text-body-l",
            "border-input bg-background outline-none transition-colors",
            "sm:text-body-m",
            "hover:border-ring/48 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24 data-[popup-open]:border-ring disabled:opacity-64",
            hasError && "border-destructive/60 hover:border-destructive/72",
          )}
        >
          {selectedItems.length || missingAxes.length ? (
            <span className="flex min-w-0 flex-wrap items-center gap-xs">
              {selectedItems.map((item) => (
                <span
                  key={item.value}
                  className={cn(
                    "inline-flex h-6 max-w-full items-center gap-s",
                    "corner-s px-m",
                    "text-body-s font-medium",
                    AXIS_CHIP_CLASS,
                  )}
                >
                  {item.colorHex && <ColorSwatch colorHex={item.colorHex} />}
                  <span className="truncate">{item.label}</span>
                </span>
              ))}
              {missingAxes.map((axis) => (
                <span
                  key={axis.key}
                  className={cn(
                    "inline-flex h-6 max-w-full items-center",
                    "corner-s edge-s border-dashed px-m",
                    "text-body-s",
                    missingTone === "error"
                      ? "border-destructive/50 text-destructive"
                      : "border-input text-muted-foreground",
                  )}
                >
                  <span className="truncate">{axis.label}</span>
                </span>
              ))}
            </span>
          ) : (
            <span className="text-muted-foreground truncate px-xs">{placeholder}</span>
          )}
          <ChevronsUpDown className="text-muted-foreground me-xs size-3.5 shrink-0" />
        </ComboboxTrigger>
        <ComboboxPopup anchor={anchorRef} className="min-w-60">
          <div className="edge-b-s p-s">
            <ComboboxInput
              showTrigger={false}
              size="sm"
              startAddon={<Search />}
              placeholder={tForm("categorySearchPlaceholder")}
              aria-label={tForm("categorySearchPlaceholder")}
            />
          </div>
          <ComboboxList>
            {(group: VariantGroupData) => (
              <ComboboxGroup key={group.value} items={group.items}>
                <ComboboxGroupLabel>
                  <span
                    className={cn(
                      "inline-flex items-center corner-s px-s py-xxs text-body-s font-medium",
                      AXIS_CHIP_CLASS,
                    )}
                  >
                    {group.label}
                  </span>
                </ComboboxGroupLabel>
                <ComboboxCollection>
                  {(item: VariantItemData) =>
                    item.kind === "create" ? (
                      <ComboboxItem key={item.value} value={item}>
                        <span className="text-primary flex items-center gap-s font-medium">
                          <Plus className="h-3.5 w-3.5" />
                          {t("createVariantValue", { value: item.label, axis: item.axisLabel })}
                        </span>
                      </ComboboxItem>
                    ) : (
                      <ComboboxItem key={item.value} value={item}>
                        <span className="flex w-full min-w-0 items-center gap-m">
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
          <div className="edge-t-s p-xs">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-foreground w-full justify-between"
              onClick={onManage}
            >
              <span className="flex items-center gap-s">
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

/** Shared column template of the header, the rows and the add line (CSS vars
 *  set on the table): identifier, the variants field, the row actions. */
const UNIT_GRID =
  "grid items-start gap-m grid-cols-(--unit-cols-m) sm:grid-cols-(--unit-cols) sm:items-center";

function UnitRow({
  unit,
  index,
  unitCount,
  bookingAttributeAxes,
  existingValuesByAxis,
  variantsRegistry,
  stackOnPhone,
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
  /** What the row's variants field lists; empty when no variant is available. */
  variantsRegistry: VariantRegistryEntry[];
  /** On a phone, the variants field takes the line under the identifier. */
  stackOnPhone: boolean;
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
  // Photos this row uploaded: removing one deletes its file (the file route
  // keeps it if a save put it on a record meanwhile). Any other photo, saved
  // already or copied with another product's form, only leaves the form.
  const uploadedUrlsRef = useRef(new Set<string>());

  const handleImageFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const currentImages = unit.images ?? [];
    const files = Array.from(fileList).slice(0, MAX_UNIT_IMAGES - currentImages.length);
    const uploadedUrls: string[] = [];
    for (const file of files) {
      try {
        const uploaded = await uploadImage(file);
        uploadedUrls.push(uploaded.url);
        uploadedUrlsRef.current.add(uploaded.url);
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
    if (uploadedUrlsRef.current.delete(url)) {
      void deleteImage(url).catch(() => {});
    }
  };

  const missingVariantValue = bookingAttributeAxes.some(
    (axis) => !unit.attributes?.[axis.key]?.trim(),
  );
  const isExistingUnit = Boolean(unit.id);
  const hasActiveAssignment = unit.hasActiveAssignment ?? false;
  const hasPurchase =
    !!(typeof unit.purchasePrice === "string" && unit.purchasePrice.trim()) || !!unit.purchasedAt;
  const canApplyToAll = !isExistingUnit && unitCount > 1 && hasPurchase;
  // The Stock tab's inventory view, on the same page (a plain anchor below).
  const inventoryHref = productId ? `/dashboard/products/${productId}#stock` : null;

  return (
    <div
      className={cn(
        // The whole row lights on hover, as a table's (`TableRow`).
        "edge-b-s transition-colors last:edge-b-none hover:bg-muted/40",
        isDuplicate && "bg-destructive/5 hover:bg-destructive/5",
      )}
    >
      <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
        <div className={cn(UNIT_GRID, "px-m py-s")}>
          <Field invalid={isEmpty} className="gap-xs">
            {/* A fact about the unit (it is out on a reservation), not an end:
                inside the field, so every identifier keeps the column's width. */}
            <InputGroup className={cn((isDuplicate || isEmpty) && "border-destructive")}>
              <FieldControl
                render={
                  <InputGroupInput
                    // The text where a lone field's starts (the add line's,
                    // the column's name): the theme's inset skips a grouped field.
                    className="[&>input]:ps-xl"
                    aria-label={t("identifier")}
                    placeholder={t("identifierPlaceholder")}
                    value={unit.identifier}
                    onChange={(e) => onUpdate(index, { identifier: e.target.value })}
                    onBlur={() => onTouch(index)}
                    disabled={disabled}
                  />
                }
              />
              {hasActiveAssignment ? (
                // On a phone the column is too narrow for both: the reference
                // wins, the greyed bin (its tooltip) still says why.
                <InputGroupAddon align="inline-end" className="max-sm:hidden">
                  <Badge variant="secondary" size="sm">
                    {t("assignedUnit")}
                  </Badge>
                </InputGroupAddon>
              ) : null}
            </InputGroup>
            <FieldError className="px-xs text-body-s">
              {isEmpty ? t("identifierRequired") : null}
            </FieldError>
          </Field>

          {variantsRegistry.length > 0 ? (
            <div
              className={cn(
                stackOnPhone && "col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto",
              )}
            >
              <UnitVariantsField
                registry={variantsRegistry}
                attributes={unit.attributes}
                existingValuesByAxis={existingValuesByAxis}
                disabled={disabled}
                hasError={missingVariantValue}
                placeholder={
                  bookingAttributeAxes.length
                    ? bookingAttributeAxes.map((axis) => axis.label).join(", ")
                    : variantsRegistry.map((entry) => entry.label).join(", ")
                }
                ariaLabel={t("variantsTitle")}
                requiredAxes={bookingAttributeAxes}
                onApply={(patch) => onUpdateAttributes(index, patch)}
                onPersistValue={onPersistVariantValue}
                onManage={onManageVariants}
              />
            </div>
          ) : null}

          {/* Details and delete, each named by its tooltip. */}
          <div className="flex items-center justify-end gap-xxs">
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
                    className="text-muted-foreground hover:text-destructive h-8 w-8 shrink-0"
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

        {/* Expanded details: product form only edits details for new units. An
            inset on the muted tint, as the form's other insets; each field with
            its own label, and what these details are for said first. */}
        <CollapsibleContent className="px-m pb-m">
          <div className="bg-muted/70 corner-l p-xl">
            {isExistingUnit ? (
              <p className="text-muted-foreground text-body-m">
                {t("existingUnitDetailsHint")}{" "}
                {inventoryHref && (
                  <a
                    href={inventoryHref}
                    className="text-primary font-medium underline-offset-4 hover:underline"
                  >
                    {t("openInventoryDetails")}
                  </a>
                )}
              </p>
            ) : (
              <div className="flex flex-col gap-xl">
                <p className="text-muted-foreground flex items-center gap-s text-body-s">
                  <Lock aria-hidden className="size-3.5 shrink-0" />
                  {t("unitDetailsInternal")}
                </p>

                <div className="flex flex-col gap-m">
                  <div className="grid items-start gap-xl sm:grid-cols-2">
                    <div className="flex min-w-0 flex-col gap-m">
                      <Label render={<span />}>{t("purchasePrice")}</Label>
                      {/* As wide as the date beside it (the field is narrow by default). */}
                      <div className="*:w-full">
                        <InputPrice
                          className="w-full"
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
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-col gap-m">
                      <Label render={<span />}>{t("purchasedAt")}</Label>
                      <ReservationDatePickerControl
                        value={toDatePickerValue(unit.purchasedAt)}
                        onChange={(date) => onUpdate(index, { purchasedAt: date ?? null })}
                        showTime={false}
                        disabled={disabled}
                        placeholder={tReservationForm("pickDate")}
                      />
                    </div>
                  </div>
                  {/* A blue link, as the form's other secondary actions. */}
                  {canApplyToAll && (
                    <Button
                      type="button"
                      variant="ghost"
                      touch
                      className="text-primary hover:text-primary -ml-l h-7 self-start text-body-m"
                      onClick={() => onApplyPurchaseToAll(index)}
                      disabled={disabled}
                    >
                      {t("applyPurchaseToAll")}
                    </Button>
                  )}
                </div>

                <div className="flex flex-col gap-m">
                  <Label render={<span />}>{t("unitImages")}</Label>
                  <div className="flex flex-wrap gap-m">
                    {(unit.images ?? []).map((url) => (
                      <div
                        key={url}
                        className="group/image bg-background relative size-16 overflow-hidden corner-m edge-s"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt="" className="h-full w-full object-cover" />
                        <button
                          type="button"
                          className={cn(
                            "absolute top-0.5 right-0.5",
                            "corner-s p-xxs",
                            "bg-background/80 opacity-0 transition-opacity",
                            "hover:text-destructive group-hover/image:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100",
                          )}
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
                          "flex size-16 items-center justify-center",
                          "corner-m edge-s border-dashed",
                          "border-input bg-background text-muted-foreground cursor-pointer transition-colors",
                          "hover:border-ring/48 hover:text-foreground",
                          (disabled || isUploading) && "pointer-events-none opacity-50",
                        )}
                      >
                        {isUploading ? (
                          <Spinner aria-hidden className="h-4 w-4" />
                        ) : (
                          <ImagePlus className="h-4 w-4" />
                        )}
                        <input
                          type="file"
                          accept={IMAGE_UPLOAD_MIME_TYPES.join(",")}
                          multiple
                          aria-label={t("unitImages")}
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

                <div className="flex flex-col gap-m">
                  <Label htmlFor={`unit-notes-${index}`}>{t("notes")}</Label>
                  <Textarea
                    id={`unit-notes-${index}`}
                    placeholder={t("notesPlaceholder")}
                    value={unit.notes || ""}
                    onChange={(e) => onUpdate(index, { notes: e.target.value })}
                    className="min-h-15 text-body-m"
                    disabled={disabled}
                  />
                </div>
              </div>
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
  /**
   * A new product's form: the actions (a series, the variants) on the title's
   * line, the add line right under it, and one quiet line when there is no
   * unit yet, instead of the empty state and the button under the table.
   */
  compact?: boolean;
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
  compact = false,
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
  // Variant values given to every unit of a generated series.
  const [genAttributes, setGenAttributes] = useState<Record<string, string>>({});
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

  // What a variants field lists: the product's variants first and, below 3,
  // the others (picking one of their values adds that variant). Without any
  // yet, they are all offered, as the row field did.
  const unusedVariantEntries = variantRegistry.filter(
    (entry) => !bookingAttributeAxes.some((axis) => axis.key === entry.key),
  );
  const canAddVariant = bookingAttributeAxes.length < 3;
  const productVariantEntries = bookingAttributeAxes
    .map((axis) => registryByKey.get(axis.key))
    .filter((entry): entry is VariantRegistryEntry => Boolean(entry));
  const variantsListed = [...productVariantEntries, ...(canAddVariant ? unusedVariantEntries : [])];
  const axisCount = bookingAttributeAxes.length;
  const hasVariantsColumn = variantsListed.length > 0;
  // One variant fits beside the identifier on a phone; none (a long
  // placeholder) or several take the line under it.
  const stackVariantsOnPhone = axisCount !== 1;
  const unitGridVars = {
    "--unit-cols": hasVariantsColumn
      ? "minmax(0,1fr) minmax(0,1.5fr) 6.5rem"
      : "minmax(0,1fr) 6.5rem",
    "--unit-cols-m":
      hasVariantsColumn && !stackVariantsOnPhone
        ? "minmax(0,1fr) minmax(0,6rem) 4.25rem"
        : "minmax(0,1fr) 4.25rem",
  } as CSSProperties;

  /** Adds to the product the variants these values belong to (as picking a
   *  value on a unit's line does), capped at 3; returns the axes to use. */
  const ensureAxesFor = (attributes: Record<string, string>) => {
    let axes = bookingAttributeAxes;
    for (const [key, value] of Object.entries(attributes)) {
      if (!value?.trim() || findMatchingVariant(key, axes)) continue;
      if (axes.length >= 3) {
        toastManager.add({ title: t("variantsMaxReached"), type: "error" });
        continue;
      }
      const entry = registryByKey.get(key);
      if (!entry) continue;
      if (!entry.definitionId) void adoptRegistryEntry(entry);
      axes = [...axes, { key, label: entry.label, position: axes.length }];
    }
    if (axes !== bookingAttributeAxes) onBookingAttributeAxesChange(axes);
    return axes;
  };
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
    const axes = ensureAxesFor(newRefAttributes);
    const attributes = canonicalizeAttributes(axes, newRefAttributes);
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
    const axes = ensureAxesFor(genAttributes);
    const attributes = canonicalizeAttributes(axes, genAttributes);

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
          attributes: { ...attributes },
        });
      }
    }

    if (newUnits.length > 0) {
      onChange([...units, ...newUnits]);
      for (const [axisKey, value] of Object.entries(attributes)) {
        void persistVariantValue(axisKey, value);
      }
    }
  };

  // Adding one unit: its reference and its variant values (which may add
  // variants to the product, as on a unit's line), then « Ajouter ».
  const addLine = (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-m sm:grid-cols-(--unit-cols)">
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
        placeholder={t("identifier")}
        disabled={disabled}
        className="min-w-0"
      />
      {hasVariantsColumn ? (
        <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
          <UnitVariantsField
            registry={variantsListed}
            attributes={newRefAttributes}
            existingValuesByAxis={newRefValuesByAxis}
            disabled={disabled}
            hasError={false}
            placeholder={variantsListed.map((entry) => entry.label).join(", ")}
            ariaLabel={`${t("addUnit")} — ${t("variantsTitle")}`}
            requiredAxes={bookingAttributeAxes}
            missingTone="muted"
            triggerRef={newRefVariantsInputRef}
            onApply={(patch) => setNewRefAttributes((current) => ({ ...current, ...patch }))}
            onManage={openVariantManager}
          />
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
    <div className="space-y-m">
      {/* Quantity field (simple mode) */}
      {!trackUnits && (
        <div className="grid gap-m">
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
        <div className="space-y-l" style={unitGridVars}>
          {/* Title and count; the shared variant catalogue stays one click
              away, units or not. */}
          <div className="flex flex-wrap items-center gap-m">
            <Label>{t("title")}</Label>
            <Badge variant="secondary" className="edge-s">
              {trackedUnitsCount}
            </Badge>
            {compact ? (
              <Button
                type="button"
                variant="ghost"
                touch
                aria-expanded={generatorOpen}
                className="text-primary hover:text-primary ms-auto h-7 text-body-m"
                onClick={() => setGeneratorOpen((open) => !open)}
                disabled={disabled || unitsFull}
              >
                {t("generateSeries")}
                <ChevronDown
                  data-slot="icon"
                  className={cn(
                    "transition-transform duration-200 ease-out",
                    generatorOpen && "rotate-180",
                  )}
                />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              touch
              className={cn(
                "text-primary hover:text-primary -me-l h-7 text-body-m",
                !compact && "ms-auto",
              )}
              onClick={openVariantManager}
              disabled={disabled}
            >
              <Settings2 data-slot="icon" className="size-4" />
              {t("manageVariants")}
            </Button>
          </div>

          {/* The product's variants, each with its ×, as before: with no
              unit yet (no column to carry them) and on a phone (the column's
              menu is a computer's). Removing one withdraws it from the
              product only. */}
          {axisCount > 0 ? (
            <div
              className={cn(
                "flex flex-wrap items-center gap-xs",
                units.length > 0 && "sm:hidden",
              )}
            >
              <span className="text-muted-foreground text-body-s">{t("variantsTitle")}</span>
              {bookingAttributeAxes.map((axis) => (
                <Badge key={axis.key} variant="secondary" className="gap-xxs pe-xxs">
                  {axis.label}
                  <button
                    type="button"
                    className="hover:bg-well-hover flex size-5 items-center justify-center corner-s pointer-coarse:size-7"
                    onClick={() => removeBookingAxis(axis.key)}
                    disabled={disabled}
                    aria-label={`${t("withdrawVariantConfirm")} ${axis.label}`}
                  >
                    <X className="size-3" />
                  </button>
                </Badge>
              ))}
            </div>
          ) : null}

          <Collapsible open={generatorOpen} onOpenChange={setGeneratorOpen} className="space-y-l">
            {units.length === 0 && compact ? null : units.length === 0 ? (
              // Nothing registered yet: what the list is for, and the usual
              // way to fill it — a series — as the main action.
              <div
                className={cn(
                  "flex flex-col items-center gap-m",
                  "corner-l edge-s border-dashed px-xl py-xxl",
                  "text-center",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-10 items-center justify-center",
                    "mb-xs corner-m",
                    "bg-muted text-foreground",
                  )}
                >
                  <UnitTrackingStockIcon className="size-5" />
                </span>
                <p className="text-body-m font-heavy">{t("noUnitsRegistered")}</p>
                <p className="text-muted-foreground max-w-sm text-body-m text-balance">
                  {t("noUnitsHint")}
                </p>
                <CollapsibleTrigger
                  render={
                    <Button type="button" className="mt-m" disabled={disabled || unitsFull} />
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
              </div>
            ) : (
              <div className="bg-background overflow-hidden corner-l edge-s">
                {/* Column names, with each variant's actions (remove it from
                    the product, open the shared catalog). Hidden on a phone,
                    where each cell names itself. */}
                <div
                  className={cn(
                    UNIT_GRID,
                    "hidden",
                    "edge-b-s px-m py-s",
                    "text-body-s font-medium",
                    "bg-muted text-muted-foreground",
                    "sm:grid",
                  )}
                >
                  <span className="px-l">{t("identifier")}</span>
                  {hasVariantsColumn ? (
                    <div className="flex min-w-0 items-center gap-xs px-l">
                      <span className="truncate">{t("variantsTitle")}</span>
                      {/* Removing a variant from the product, one entry each. */}
                      {axisCount > 0 ? (
                        <Menu>
                          <MenuTrigger
                            render={
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                className="text-muted-foreground hover:text-foreground size-6"
                                disabled={disabled}
                                aria-label={`${t("variantsTitle")} — ${t("withdrawVariantConfirm")}`}
                              />
                            }
                          >
                            <MoreHorizontal className="size-4" />
                          </MenuTrigger>
                          <MenuPopup align="start">
                            {bookingAttributeAxes.map((axis) => (
                              <MenuItem
                                key={axis.key}
                                variant="destructive"
                                onClick={() => removeBookingAxis(axis.key)}
                              >
                                <Trash2 />
                                {t("withdrawVariantConfirm")} {axis.label}
                              </MenuItem>
                            ))}
                          </MenuPopup>
                        </Menu>
                      ) : null}
                    </div>
                  ) : null}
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
                      variantsRegistry={variantsListed}
                      stackOnPhone={stackVariantsOnPhone}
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

                {/* The table's last line adds one unit, with its variant values. */}
                <div className="bg-muted p-m">{addLine}</div>
              </div>
            )}

            {/* A product sold by size or colour usually wants a variant: said
                once units exist and none is set. */}
            {units.length > 0 && axisCount === 0 && variantRegistry.length > 0 ? (
              <p className="bg-muted text-muted-foreground corner-m px-l py-l text-body-m">
                {t("variantsEmptyHint")}
              </p>
            ) : null}

            {/* A button of its own under the table, its edge on the table's:
                no text hanging off the left edge, no focus ring past it. */}
            {units.length > 0 && !compact ? (
              <CollapsibleTrigger
                render={
                  <Button type="button" variant="outline" touch disabled={disabled || unitsFull} />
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
              <div className="bg-muted/70 corner-l p-l sm:p-xl">
                <div className="flex flex-wrap items-end gap-m">
                  <div className="min-w-30 flex-1">
                    <Label className="text-muted-foreground text-body-s">{t("bulkPrefix")}</Label>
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
                    <Label className="text-muted-foreground text-body-s">
                      {t("generatorCount")}
                    </Label>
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
                </div>
                {/* Values shared by the whole series, as a size run of one colour. */}
                {variantRegistry.length > 0 ? (
                  <div className="mt-m">
                    <Label className="text-muted-foreground text-body-s">
                      {t("variantsTitle")}
                    </Label>
                    <UnitVariantsField
                      registry={variantsListed}
                      attributes={genAttributes}
                      existingValuesByAxis={existingValuesByAxis}
                      disabled={disabled}
                      hasError={false}
                      placeholder={variantsListed.map((entry) => entry.label).join(", ")}
                      ariaLabel={`${t("generateSeries")} — ${t("variantsTitle")}`}
                      onApply={(patch) => setGenAttributes((current) => ({ ...current, ...patch }))}
                      onManage={openVariantManager}
                    />
                  </div>
                ) : null}
                {/* What it will create, then the action, after every field. */}
                <div className="mt-l flex flex-wrap items-center justify-between gap-m">
                  <p className="text-muted-foreground min-w-0 text-body-s">
                    {generationPreview
                      ? `${t("bulkPreview")} : ${generationPreview}`
                      : t("generatorHint")}
                  </p>
                  <Button
                    type="button"
                    onClick={handleGenerate}
                    disabled={disabled || unitsFull || !effectivePrefix.trim()}
                    className="max-sm:w-full"
                  >
                    {t("bulkGenerate")}
                  </Button>
                </div>
              </div>
            </CollapsibleContent>

            {/* No unit yet: one by one, under the series; compact, with one
                quiet line saying what the list is for. */}
            {units.length === 0 ? addLine : null}
            {units.length === 0 && compact ? (
              <p className="text-muted-foreground text-body-s">{t("noUnitsHint")}</p>
            ) : null}
          </Collapsible>

          {/* Warnings */}
          {unitsFull && (
            <Alert>
              <AlertCircle />
              <AlertDescription>
                {t("limitReached", { max: PRODUCT_LIST_LIMITS.units })}
              </AlertDescription>
            </Alert>
          )}
          {duplicateIdentifiers.size > 0 && (
            <Alert variant="error">
              <AlertCircle />
              <AlertDescription>{t("duplicateIdentifier")}</AlertDescription>
            </Alert>
          )}

          {missingAttributeCount > 0 && (
            <Alert variant="error">
              <AlertCircle />
              <AlertDescription>
                {t("missingAttributesWarning", {
                  count: missingAttributeCount,
                })}
              </AlertDescription>
            </Alert>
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
