"use client";

import { useMemo, useState } from "react";

import { Pencil, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge, Button, Card, Tabs, TabsList, TabsTab } from "@louez/ui";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "@louez/ui";
import {
  Drawer,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
} from "@louez/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@louez/ui";

import type {
  TulipCatalogItem,
  TulipProductDraft,
} from "@/lib/integrations/tulip/product-form-utils";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { SearchInput } from "@/components/ui/search-input";
import {
  buildActionInput,
  initDraftFromTulipProduct,
  resolveTulipCatalog,
  validateDraft,
} from "@/lib/integrations/tulip/product-form-utils";

import { TulipProductFormFields } from "../../../products/components/tulip-product-form-fields";

interface TulipProductMappingSectionProps {
  disabled: boolean;
  supportsMargin: boolean;
  products: Array<{
    id: string;
    name: string;
    price: number;
    tulipProductId: string | null;
  }>;
  tulipCatalog: TulipCatalogItem[];
  tulipProducts: Array<{
    id: string;
    title: string;
    louezManaged: boolean;
    margin: number | null;
    valueExcl: number | null;
    brand: string | null;
    model: string | null;
    productType: string | null;
    productSubtype: string | null;
    purchasedDate: string | null;
  }>;
  isMappingPending: boolean;
  mappingProductId: string | null;
  isPushPending: boolean;
  pushProductId: string | null;
  isCreatePending: boolean;
  createProductId: string | null;
  isRefreshing: boolean;
  onMappingChange: (productId: string, tulipProductId: string | null) => Promise<void>;
  onPushProduct: (input: ReturnType<typeof buildActionInput>) => Promise<void>;
  onCreateProduct: (input: ReturnType<typeof buildActionInput>) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export function TulipProductMappingSection({
  disabled,
  supportsMargin,
  products,
  tulipCatalog,
  tulipProducts,
  isMappingPending,
  mappingProductId,
  isPushPending,
  pushProductId,
  isCreatePending,
  createProductId,
  isRefreshing,
  onMappingChange,
  onPushProduct,
  onCreateProduct,
  onRefresh,
}: TulipProductMappingSectionProps) {
  const t = useTranslations("dashboard.settings.integrationsPage.assurance.mapping");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  // Filter state
  const [statusFilter, setStatusFilter] = useState<"all" | "mapped" | "unmapped">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Drawer state
  const isMobile = useIsMobile();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [sheetDraft, setSheetDraft] = useState<TulipProductDraft | null>(null);

  const resolvedCatalog = useMemo(() => resolveTulipCatalog(tulipCatalog), [tulipCatalog]);
  const tulipItems = useMemo(
    () =>
      tulipProducts.map((tp) => ({
        label: tp.louezManaged ? `${tp.title} (Louez)` : tp.title,
        value: tp.id,
        brand: tp.brand,
        model: tp.model,
        productSubtype: tp.productSubtype,
        valueExcl: tp.valueExcl,
      })),
    [tulipProducts],
  );
  const tulipProductById = useMemo(
    () => new Map(tulipProducts.map((tp) => [tp.id, tp] as const)),
    [tulipProducts],
  );
  const hasValidMapping = (tulipProductId: string | null): boolean =>
    Boolean(tulipProductId && tulipProductById.has(tulipProductId));

  let filteredProducts = products;
  if (statusFilter === "mapped") {
    filteredProducts = filteredProducts.filter((p) => hasValidMapping(p.tulipProductId));
  } else if (statusFilter === "unmapped") {
    filteredProducts = filteredProducts.filter((p) => !hasValidMapping(p.tulipProductId));
  }
  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase();
    filteredProducts = filteredProducts.filter((p) => p.name.toLowerCase().includes(q));
  }

  const statusCounts = {
    all: products.length,
    mapped: products.filter((p) => hasValidMapping(p.tulipProductId)).length,
    unmapped: products.filter((p) => !hasValidMapping(p.tulipProductId)).length,
  };

  const editingProduct = editingProductId
    ? (products.find((p) => p.id === editingProductId) ?? null)
    : null;
  const editingProductHasValidMapping = hasValidMapping(editingProduct?.tulipProductId ?? null);
  const editingTulipProduct = editingProduct
    ? editingProduct.tulipProductId
      ? (tulipProductById.get(editingProduct.tulipProductId) ?? null)
      : null
    : null;

  const validation = validateDraft(sheetDraft);
  const disableSaveButton =
    disabled ||
    isRefreshing ||
    !sheetDraft ||
    validation.hasMissingProductType ||
    validation.hasMissingSubtype ||
    validation.hasMissingBrand ||
    validation.hasMissingModel ||
    validation.hasMissingValueExcl ||
    validation.hasInvalidValueExcl ||
    validation.hasInvalidMargin ||
    validation.hasInvalidPurchasedDate ||
    isPushPending ||
    isCreatePending;

  const handleEditClick = (productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    const tp = product.tulipProductId
      ? (tulipProductById.get(product.tulipProductId) ?? null)
      : null;

    setSheetDraft(initDraftFromTulipProduct(resolvedCatalog, tp));
    setEditingProductId(productId);
    setSheetOpen(true);
  };

  const handleSheetSave = async () => {
    if (!editingProduct || !sheetDraft) return;
    const input = buildActionInput(editingProduct.id, sheetDraft, {
      includeMargin: !editingProductHasValidMapping,
    });

    if (editingProductHasValidMapping) {
      await onPushProduct(input);
    } else {
      await onCreateProduct(input);
    }
    setSheetOpen(false);
  };

  const editingDefaultTitle = editingTulipProduct
    ? editingTulipProduct.louezManaged
      ? `${editingTulipProduct.title} (Louez)`
      : editingTulipProduct.title
    : (editingProduct?.name ?? "");

  const currencyFormatter = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "EUR",
      }),
    [locale],
  );

  const formatTulipProductMeta = (item: {
    brand: string | null;
    model: string | null;
    productSubtype: string | null;
    valueExcl: number | null;
  }) => {
    const parts = [
      item.productSubtype?.trim(),
      item.brand?.trim(),
      item.model?.trim(),
      item.valueExcl != null
        ? t("dropdownValueExclTax", {
            value: currencyFormatter.format(item.valueExcl),
          })
        : "—",
    ].filter((part): part is string => Boolean(part && part.length > 0));

    return parts.join(" • ");
  };

  return (
    <SettingsSection
      title={t("title")}
      description={t("description")}
      action={
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full @lg/section:w-auto"
          onClick={() => void onRefresh()}
          isPending={isRefreshing}
          pendingContent={t("refreshingButton")}
          disabled={disabled}
        >
          <RefreshCw data-slot="icon" />
          {t("refreshButton")}
        </Button>
      }
      contentClassName="divide-y-0 space-y-4 *:py-0"
    >
        {disabled && (
          <Card
            variant="inset"
            render={<p />}
            className="text-muted-foreground corner-m px-l py-m text-body-m"
          >
            {t("disabledMessage")}
          </Card>
        )}

        {/* Filter bar */}
        <div className="flex flex-col gap-l @xl/section:flex-row @xl/section:items-center @xl/section:justify-between">
          <Tabs
            value={statusFilter}
            onValueChange={(value) => setStatusFilter(value as "all" | "mapped" | "unmapped")}
          >
            <TabsList variant="underline" className="max-w-full justify-start overflow-x-auto">
              {(["all", "mapped", "unmapped"] as const).map((status) => (
                <TabsTab key={status} value={status}>
                  {t(`filters.${status}`)}
                  <Badge variant={statusFilter === status ? "progress" : "expired"} size="sm">
                    {statusCounts[status]}
                  </Badge>
                </TabsTab>
              ))}
            </TabsList>
          </Tabs>
          <SearchInput
            placeholder={t("searchPlaceholder")}
            clearLabel={t("searchPlaceholder")}
            groupClassName="w-full @xl/section:w-[250px]"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onClear={() => setSearchQuery("")}
            enableShortcut={false}
          />
        </div>

        {/* A subtle zone, not a box inside the card. */}
        <Card
          variant="inset"
          className="flex-row flex-wrap items-center justify-between gap-l corner-m px-l py-m"
        >
          <p className="text-muted-foreground text-body-m">
            {t("coverageSummary", {
              insured: statusCounts.mapped,
              total: statusCounts.all,
            })}
          </p>
          {statusCounts.unmapped > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setStatusFilter("unmapped")}
            >
              {t("viewUnmappedCta", { count: statusCounts.unmapped })}
            </Button>
          )}
        </Card>

        {/* Product table: straight on the card, its rows already split by hairlines. */}
        <div className="-mx-xs">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.product")}</TableHead>
                <TableHead>{t("columns.tulipProduct")}</TableHead>
                {/* The mapping cell already says "Non mappé" on phones. */}
                <TableHead className="hidden sm:table-cell">{t("statusBadge.label")}</TableHead>
                <TableHead className="w-[80px] text-right">{t("columns.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-muted-foreground py-[calc(var(--space-xxl)*4/3)] text-center whitespace-normal">
                    {t("emptyState")}
                  </TableCell>
                </TableRow>
              )}

              {products.length > 0 && filteredProducts.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-muted-foreground py-[calc(var(--space-xxl)*4/3)] text-center whitespace-normal">
                    {t("noFilterResults")}
                  </TableCell>
                </TableRow>
              )}

              {filteredProducts.map((product) => (
                <TableRow key={product.id}>
                  <TableCell className="min-w-32 font-medium whitespace-normal">
                    {product.name}
                  </TableCell>
                  <TableCell>
                    {(() => {
                      const hasMappedStatus = hasValidMapping(product.tulipProductId);
                      const selectedTulipItem = hasMappedStatus
                        ? (tulipItems.find((i) => i.value === product.tulipProductId) ?? null)
                        : null;

                      return (
                        <div className="min-w-48 sm:min-w-56">
                          <Combobox
                            items={tulipItems}
                            value={selectedTulipItem}
                            onValueChange={(item) => {
                              void onMappingChange(product.id, item?.value ?? null);
                            }}
                          >
                            <ComboboxInput
                              showTrigger
                              showClear={!!product.tulipProductId}
                              placeholder={t("notMapped")}
                              aria-label={`${t("columns.tulipProduct")} – ${product.name}`}
                              size="sm"
                              disabled={
                                disabled ||
                                isMappingPending ||
                                isRefreshing ||
                                tulipProducts.length === 0
                              }
                            />
                            <ComboboxPopup>
                              <ComboboxEmpty>{t("noResults")}</ComboboxEmpty>
                              <ComboboxList>
                                {(item) => (
                                  <ComboboxItem key={item.value} value={item}>
                                    <div className="min-w-0">
                                      <div className="truncate font-medium">{item.label}</div>
                                      <div className="text-muted-foreground truncate text-body-s">
                                        {formatTulipProductMeta(item)}
                                      </div>
                                    </div>
                                  </ComboboxItem>
                                )}
                              </ComboboxList>
                            </ComboboxPopup>
                          </Combobox>
                          {isMappingPending && mappingProductId === product.id && (
                            <p className="text-muted-foreground mt-xs text-body-s">
                              {t("savingMapping")}
                            </p>
                          )}
                        </div>
                      );
                    })()}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <Badge
                      variant={hasValidMapping(product.tulipProductId) ? "success" : "expired"}
                      size="sm"
                    >
                      {hasValidMapping(product.tulipProductId)
                        ? t("statusBadge.mapped")
                        : t("statusBadge.notMapped")}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`${tCommon("edit")} – ${product.name}`}
                      onClick={() => handleEditClick(product.id)}
                      disabled={disabled || isRefreshing}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Edit sheet */}
        {/* A drawer inset from the screen's edges, from the right (the bottom on a phone). */}
        <Drawer
          position={isMobile ? "bottom" : "right"}
          open={sheetOpen}
          onOpenChange={setSheetOpen}
        >
          <DrawerPopup variant="inset" className="max-w-md" showCloseButton>
            <DrawerHeader>
              <DrawerTitle>{editingProduct?.name}</DrawerTitle>
              <DrawerDescription>{t("sheet.description")}</DrawerDescription>
            </DrawerHeader>
            <DrawerPanel>
              {editingProduct && sheetDraft && (
                <div className="space-y-xl">
                  {/* Current mapping status */}
                  <div className="flex flex-wrap items-center gap-m">
                    <Badge
                      variant={editingProductHasValidMapping ? "success" : "expired"}
                      size="sm"
                    >
                      {editingProductHasValidMapping
                        ? t("statusBadge.mapped")
                        : t("statusBadge.notMapped")}
                    </Badge>
                    {editingProductHasValidMapping && editingTulipProduct && (
                      <span className="text-muted-foreground text-body-m">
                        &rarr; {editingDefaultTitle}
                      </span>
                    )}
                  </div>

                  <TulipProductFormFields
                    draft={sheetDraft}
                    onDraftChange={(updater) =>
                      setSheetDraft((prev) => (prev ? updater(prev) : prev))
                    }
                    disabled={disabled || isRefreshing}
                    supportsMargin={supportsMargin}
                    disableMargin={editingProductHasValidMapping}
                    defaultPrice={editingProduct.price}
                    defaultTitle={editingDefaultTitle}
                    resolvedCatalog={resolvedCatalog}
                    tulipProducts={tulipProducts}
                    t={t}
                    validation={validation}
                  />
                </div>
              )}
            </DrawerPanel>
            <DrawerFooter>
              <Button
                data-dismiss
                type="button"
                variant="outline"
                onClick={() => setSheetOpen(false)}
              >
                {t("sheet.cancel")}
              </Button>
              <Button
                type="button"
                onClick={() => void handleSheetSave()}
                disabled={disableSaveButton}
              >
                {editingProductHasValidMapping
                  ? isPushPending && pushProductId === editingProductId
                    ? t("updatingButton")
                    : t("updateButton")
                  : isCreatePending && createProductId === editingProductId
                    ? t("creatingButton")
                    : t("createButton")}
              </Button>
            </DrawerFooter>
          </DrawerPopup>
        </Drawer>
    </SettingsSection>
  );
}
