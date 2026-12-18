"use client";

import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PencilSolidIcon, TrashSolidIcon } from "@louez/ui/icons";
import {
  ChevronDown,
  ChevronLeft,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Undo2,
} from "lucide-react";
import { useTranslations } from "next-intl";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogPanel,
  AlertDialogTitle,
  Badge,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Drawer,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Spinner,
  Switch,
  toastManager,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";
import { cn, findMatchingVariant } from "@louez/utils";

import { VariantColorPicker } from "@/components/dashboard/variant-color-picker";
import { apiErrorKey } from "@/lib/orpc/errors";
import { invalidateProductInventory, invalidateVariantCatalog } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";
import { productsQueries } from "@/lib/queries/products.queries";
import { type ResolvedVariantPreset, resolveVariantPresets } from "@/lib/variant-presets";

/** A value chip's edit and delete icons: quiet at rest, a round tint and full
 * ink on hover and focus, so the pointer is not the only sign they act. */
const VALUE_ACTION_CLASS =
  "text-muted-foreground hover:bg-foreground/10 hover:text-foreground focus-visible:bg-foreground/10 corner-full p-xxs transition-colors disabled:pointer-events-none disabled:opacity-50";

interface VariantManagerValue {
  id: string;
  label: string;
  colorHex: string | null;
  position: number;
}

interface VariantManagerDefinition {
  id: string;
  key: string;
  label: string;
  kind: "size" | "color" | "custom";
  isActive: boolean;
  position: number;
  values: VariantManagerValue[];
}

interface ManagedVariant {
  key: string;
  label: string;
  kind: "size" | "color" | "custom";
  isActive: boolean;
  isCustom: boolean;
  definition?: VariantManagerDefinition;
  preset?: ResolvedVariantPreset;
  values: Array<{
    id: string | null;
    label: string;
    colorHex: string | null;
  }>;
}

interface VariantCatalogPage {
  items: VariantManagerDefinition[];
  nextCursor: string | null;
}

/** The catalog page with one variant changed, for an optimistic update. */
const updateDefinitionIn =
  (
    definitionId: string,
    update: (definition: VariantManagerDefinition) => VariantManagerDefinition,
  ) =>
  (current: VariantCatalogPage | undefined) =>
    current && {
      ...current,
      items: current.items.map((definition) =>
        definition.id === definitionId ? update(definition) : definition,
      ),
    };

/** The products the API names as still using a variant it refused to delete. */
const productsInUse = (error: unknown): { products: { name: string }[]; count: number } | null => {
  const data = (
    error as {
      data?: { code?: string; details?: { products?: unknown; productCount?: unknown } };
    } | null
  )?.data;
  if (data?.code !== "VARIANT_IN_USE" || !Array.isArray(data.details?.products)) return null;
  const products = data.details.products as { name: string }[];
  const count = typeof data.details.productCount === "number" ? data.details.productCount : 0;
  return { products, count: Math.max(count, products.length) };
};

const DEFAULT_NEW_COLOR = "#3B82F6";
const OPTIMISTIC_VALUE_ID_PREFIX = "optimistic:";

/** A variant withdrawn from the store's products, so an open form can follow. */
export interface WithdrawnVariant {
  key: string;
  label: string;
}

/**
 * Where a create or edit form of the drawer shows: in place of the list, in
 * the same drawer (no dialog on top of it). A form registers its way back,
 * which « ‹ Variantes », Cancel and Escape take.
 */
interface DrawerFormSlot {
  node: HTMLDivElement | null;
  open: (back: () => void) => void;
  close: () => void;
}
const DrawerFormSlotContext = createContext<DrawerFormSlot | null>(null);

/** A form shown in the drawer in place of the list, while it is mounted. */
function VariantDrawerForm({
  title,
  description,
  onBack,
  children,
  footer,
}: {
  title: string;
  description: string;
  onBack: () => void;
  children: ReactNode;
  footer: ReactNode;
}) {
  const t = useTranslations("dashboard.products.form.unitTracking");
  const slot = useContext(DrawerFormSlotContext);
  const backRef = useRef(onBack);
  backRef.current = onBack;

  useEffect(() => {
    slot?.open(() => backRef.current());
    return () => slot?.close();
    // Registered once per form; the latest « back » is read through the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!slot?.node) return null;
  return createPortal(
    <>
      <DrawerHeader>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          touch
          className="text-muted-foreground -ms-m self-start"
          onClick={() => backRef.current()}
        >
          <ChevronLeft className="size-4" />
          {t("managerTitle")}
        </Button>
        <DrawerTitle>{title}</DrawerTitle>
        <DrawerDescription>{description}</DrawerDescription>
      </DrawerHeader>
      <DrawerPanel>{children}</DrawerPanel>
      <DrawerFooter>{footer}</DrawerFooter>
    </>,
    slot.node,
  );
}

export const VariantManagerDrawer = ({
  open,
  onOpenChange,
  onWithdrawn,
  canDelete = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onWithdrawn?: (variant: WithdrawnVariant) => void;
  /** Deleting a variant or a value needs the member's delete permission. */
  canDelete?: boolean;
}) => {
  const t = useTranslations("dashboard.products.form.unitTracking");
  const [formNode, setFormNode] = useState<HTMLDivElement | null>(null);
  const [formBack, setFormBack] = useState<(() => void) | null>(null);
  const slot = useMemo<DrawerFormSlot>(
    () => ({
      node: formNode,
      open: (back) => setFormBack(() => back),
      close: () => setFormBack(null),
    }),
    [formNode],
  );

  return (
    <Drawer
      position="right"
      open={open}
      onOpenChange={(next, details) => {
        if (!next && formBack) {
          // Escape steps back to the list; the close button leaves the drawer.
          formBack();
          if (details.reason === "escape-key") return;
        }
        onOpenChange(next);
      }}
    >
      <DrawerPopup variant="inset" className="max-w-xl" showCloseButton>
        <DrawerFormSlotContext.Provider value={slot}>
          <div className={cn("flex min-h-0 flex-1 flex-col", formBack && "hidden")}>
            <DrawerHeader>
              <DrawerTitle>{t("managerTitle")}</DrawerTitle>
              <DrawerDescription>{t("managerDescription")}</DrawerDescription>
            </DrawerHeader>
            <DrawerPanel>
              <VariantManager onWithdrawn={onWithdrawn} canDelete={canDelete} />
            </DrawerPanel>
          </div>
          <div ref={setFormNode} className={cn("flex min-h-0 flex-1 flex-col", !formBack && "hidden")} />
        </DrawerFormSlotContext.Provider>
      </DrawerPopup>
    </Drawer>
  );
};

const VariantManager = ({
  onWithdrawn,
  canDelete,
}: {
  onWithdrawn?: (variant: WithdrawnVariant) => void;
  canDelete: boolean;
}) => {
  const t = useTranslations("dashboard.products.form.unitTracking");
  // Called once the request is over: the host form may have re-rendered
  // since the click, and must be told through its latest callback.
  const onWithdrawnRef = useRef(onWithdrawn);
  onWithdrawnRef.current = onWithdrawn;
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  /** The API's reason when the dashboard has a message for it, else the generic error. */
  const errorTitle = (error: unknown) => {
    const key = apiErrorKey(error);
    return key && tErrors.has(key) ? tErrors(key) : tCommon("error");
  };
  const queryClient = useQueryClient();

  const catalogQuery = useQuery(productsQueries.variants());
  const definitions: VariantManagerDefinition[] = catalogQuery.data?.items ?? [];
  const usageQuery = useQuery(productsQueries.variantUsage());
  const usageByDefinitionId = useMemo(
    () => new Map((usageQuery.data?.items ?? []).map((entry) => [entry.definitionId, entry])),
    [usageQuery.data],
  );
  const catalogQueryKey = productsQueries.variantsKey();
  const [activeOverrides, setActiveOverrides] = useState<Record<string, boolean>>({});
  const resolvedPresets = useMemo(() => resolveVariantPresets((key) => String(t.raw(key))), [t]);
  const managedVariants = useMemo<ManagedVariant[]>(() => {
    const matchedDefinitionIds = new Set<string>();
    const presetItems = resolvedPresets.map((preset) => {
      const definition = findMatchingVariant(preset.key, definitions);
      if (definition) matchedDefinitionIds.add(definition.id);

      return {
        key: preset.key,
        label: definition?.label ?? preset.label,
        kind: definition?.kind ?? preset.kind,
        isActive: activeOverrides[preset.key] ?? definition?.isActive ?? preset.defaultActive,
        isCustom: false,
        definition,
        preset,
        values:
          definition?.values.map((value) => ({
            id: value.id,
            label: value.label,
            colorHex: value.colorHex,
          })) ??
          preset.values.map((value) => ({
            id: null,
            label: value.label,
            colorHex: value.colorHex,
          })),
      } satisfies ManagedVariant;
    });
    const customItems = definitions
      .filter((definition) => !matchedDefinitionIds.has(definition.id))
      .map(
        (definition) =>
          ({
            key: definition.key,
            label: definition.label,
            kind: definition.kind,
            isActive: activeOverrides[definition.key] ?? definition.isActive,
            isCustom: true,
            definition,
            values: definition.values.map((value) => ({
              id: value.id,
              label: value.label,
              colorHex: value.colorHex,
            })),
          }) satisfies ManagedVariant,
      );

    return [...presetItems, ...customItems];
  }, [activeOverrides, definitions, resolvedPresets]);
  const activeCount = managedVariants.filter((variant) => variant.isActive).length;

  const invalidate = () => invalidateVariantCatalog(queryClient);

  const ensureDefinitionMutation = useMutation(
    orpc.dashboard.products.ensureVariantDefinition.mutationOptions(),
  );
  const updateDefinitionMutation = useMutation(
    orpc.dashboard.products.updateVariantDefinition.mutationOptions(),
  );
  const setDefinitionActiveMutation = useMutation(
    orpc.dashboard.products.setVariantDefinitionActive.mutationOptions(),
  );
  const deleteDefinitionMutation = useMutation(
    orpc.dashboard.products.deleteVariantDefinition.mutationOptions(),
  );
  const withdrawMutation = useMutation(
    orpc.dashboard.products.withdrawVariantFromProducts.mutationOptions(),
  );

  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [editing, setEditing] = useState<ManagedVariant | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [toDelete, setToDelete] = useState<
    (ManagedVariant & { definition: VariantManagerDefinition }) | null
  >(null);
  const [toWithdraw, setToWithdraw] = useState<ManagedVariant | null>(null);

  const isMutating =
    ensureDefinitionMutation.isPending ||
    updateDefinitionMutation.isPending ||
    setDefinitionActiveMutation.isPending ||
    deleteDefinitionMutation.isPending ||
    withdrawMutation.isPending;

  const ensurePreset = async (
    preset: ResolvedVariantPreset,
    isActive: boolean,
  ): Promise<VariantManagerDefinition | null> => {
    try {
      const definition = await ensureDefinitionMutation.mutateAsync({
        key: preset.key,
        label: preset.label,
        kind: preset.kind,
        isActive,
        values: preset.values.map((value) => ({
          label: value.label,
          colorHex: value.colorHex ?? undefined,
        })),
      });
      await invalidate();
      return definition;
    } catch (error) {
      toastManager.add({ title: errorTitle(error), type: "error" });
      return null;
    }
  };

  const notifyWithdrawn = (count: number) =>
    toastManager.add({
      title: t("variantWithdrawnFromProducts", { count }),
      type: "success",
    });

  // The switch only decides whether the variant is offered to products from
  // now on. Products that carry it keep it; withdrawing is a separate action.
  const applyActiveChange = async (variant: ManagedVariant, isActive: boolean) => {
    const previousDefinitions = variant.definition
      ? queryClient.getQueryData<VariantCatalogPage>(catalogQueryKey)
      : undefined;
    setActiveOverrides((current) => ({ ...current, [variant.key]: isActive }));

    try {
      if (!variant.definition) {
        if (variant.preset) await ensurePreset(variant.preset, isActive);
        return;
      }

      queryClient.setQueryData(
        catalogQueryKey,
        updateDefinitionIn(variant.definition.id, (definition) => ({ ...definition, isActive })),
      );
      await setDefinitionActiveMutation.mutateAsync({ id: variant.definition.id, isActive });
      await invalidate();
    } catch (error) {
      if (previousDefinitions) {
        queryClient.setQueryData(catalogQueryKey, previousDefinitions);
      } else {
        await invalidate();
      }
      toastManager.add({ title: errorTitle(error), type: "error" });
    } finally {
      setActiveOverrides((current) => {
        const next = { ...current };
        delete next[variant.key];
        return next;
      });
    }
  };

  const productsUsing = (variant: ManagedVariant) =>
    variant.definition ? (usageByDefinitionId.get(variant.definition.id)?.products ?? []) : [];
  const usageCountOf = (variant: ManagedVariant) =>
    variant.definition ? (usageByDefinitionId.get(variant.definition.id)?.productCount ?? 0) : 0;

  const handleWithdraw = async () => {
    if (!toWithdraw?.definition) return;
    try {
      const { key, label } = toWithdraw.definition;
      const result = await withdrawMutation.mutateAsync({ id: toWithdraw.definition.id });
      // The products changed too: their axes, units and booked lines.
      await invalidateProductInventory(queryClient);
      setToWithdraw(null);
      notifyWithdrawn(result.affectedProductCount);
      onWithdrawnRef.current?.({ key, label });
    } catch (error) {
      toastManager.add({ title: errorTitle(error), type: "error" });
    }
  };

  const notifyInUse = (variant: ManagedVariant, products: { name: string }[], count: number) =>
    toastManager.add({
      title: t("variantInUseCannotDelete", {
        name: variant.label,
        count,
        products: products.map((product) => product.name).join(", "),
      }),
      type: "error",
    });

  const handleCreate = async () => {
    const label = newLabel.trim();
    if (label.length < 2) return;
    try {
      await ensureDefinitionMutation.mutateAsync({
        label,
        kind: "custom",
        isActive: true,
        values: [],
      });
      await invalidate();
      setNewLabel("");
      setNewDialogOpen(false);
    } catch (error) {
      toastManager.add({ title: errorTitle(error), type: "error" });
    }
  };

  const handleRename = async () => {
    const label = editLabel.trim();
    if (!editing || label.length < 2) return;

    const definition =
      editing.definition ??
      (editing.preset ? await ensurePreset(editing.preset, editing.isActive) : null);
    if (!definition) return;

    try {
      await updateDefinitionMutation.mutateAsync({ id: definition.id, label });
      await invalidate();
      setEditing(null);
    } catch (error) {
      toastManager.add({ title: errorTitle(error), type: "error" });
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteDefinitionMutation.mutateAsync({ id: toDelete.definition.id });
      await invalidate();
      setToDelete(null);
    } catch (error) {
      const usedBy = productsInUse(error);
      if (usedBy) {
        await invalidate();
        setToDelete(null);
        notifyInUse(toDelete, usedBy.products, usedBy.count);
        return;
      }
      toastManager.add({ title: errorTitle(error), type: "error" });
    }
  };

  return (
    <div className="space-y-xl">
      <div className="flex items-center justify-between gap-l">
        <div className="space-y-xxs">
          <p className="text-muted-foreground text-body-m">
            {t("activeVariantsCount", {
              active: activeCount,
              total: managedVariants.length,
            })}
          </p>
          <p className="text-muted-foreground text-body-s">{t("variantsInactiveHint")}</p>
        </div>
        <Button type="button" size="sm" onClick={() => setNewDialogOpen(true)}>
          <Plus className="size-4" />
          {t("newVariant")}
        </Button>
      </div>

      {catalogQuery.isLoading ? (
        <div className="flex justify-center py-[calc(var(--space-xxl)*2)]">
          <Spinner className="text-muted-foreground size-5" />
        </div>
      ) : (
        <div className="divide-y overflow-hidden corner-l edge-s">
          {managedVariants.map((variant) => (
            <VariantDefinitionRow
              key={variant.key}
              variant={variant}
              disabled={isMutating}
              onActiveChange={(isActive) => applyActiveChange(variant, isActive)}
              onEnsure={() =>
                variant.preset
                  ? ensurePreset(variant.preset, variant.isActive)
                  : Promise.resolve(variant.definition ?? null)
              }
              onRename={() => {
                setEditing(variant);
                setEditLabel(variant.label);
              }}
              usageCount={usageCountOf(variant)}
              onWithdraw={() => setToWithdraw(variant)}
              onDelete={
                canDelete
                  ? () => {
                      const definition = variant.definition;
                      if (!definition) return;
                      const used = productsUsing(variant);
                      if (used.length > 0) {
                        notifyInUse(variant, used, usageCountOf(variant));
                        return;
                      }
                      setToDelete({ ...variant, definition });
                    }
                  : undefined
              }
              onInvalidate={invalidate}
            />
          ))}
        </div>
      )}

      {/* Create, in the drawer in place of the list */}
      {newDialogOpen ? (
        <VariantDrawerForm
          title={t("newVariant")}
          description={t("newVariantDescription")}
          onBack={() => {
            setNewDialogOpen(false);
            setNewLabel("");
          }}
          footer={
            <>
              <Button
                data-dismiss
                type="button"
                variant="outline"
                onClick={() => {
                  setNewDialogOpen(false);
                  setNewLabel("");
                }}
              >
                {tCommon("cancel")}
              </Button>
              <Button
                type="button"
                onClick={() => void handleCreate()}
                isPending={ensureDefinitionMutation.isPending}
                disabled={isMutating}
              >
                {tCommon("create")}
              </Button>
            </>
          }
        >
          <Input
            autoFocus
            aria-label={t("newVariant")}
            placeholder={t("variantPlaceholder")}
            value={newLabel}
            onChange={(event) => setNewLabel(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void handleCreate();
              }
            }}
          />
        </VariantDrawerForm>
      ) : null}

      {/* Rename, in the drawer in place of the list */}
      {editing ? (
        <VariantDrawerForm
          title={t("editVariant")}
          description={t("editVariantDescription")}
          onBack={() => setEditing(null)}
          footer={
            <>
              <Button
                data-dismiss
                type="button"
                variant="outline"
                onClick={() => setEditing(null)}
              >
                {tCommon("cancel")}
              </Button>
              <Button
                type="button"
                onClick={() => void handleRename()}
                isPending={updateDefinitionMutation.isPending}
                disabled={isMutating}
              >
                {tCommon("save")}
              </Button>
            </>
          }
        >
          <Input
            autoFocus
            aria-label={t("editVariant")}
            value={editLabel}
            onChange={(event) => setEditLabel(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void handleRename();
              }
            }}
          />
        </VariantDrawerForm>
      ) : null}

      {/* Withdraw from products */}
      <AlertDialog
        open={toWithdraw !== null}
        onOpenChange={(open) => {
          if (!open) setToWithdraw(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogIcon tone="destructive">
              <Undo2 />
            </AlertDialogIcon>
            <AlertDialogTitle>
              {t("withdrawVariantTitle", {
                name: toWithdraw?.label ?? "",
                count: toWithdraw ? usageCountOf(toWithdraw) : 0,
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("withdrawVariantDescription", { name: toWithdraw?.label ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {toWithdraw && (
            <AlertDialogPanel>
              <ul className="text-muted-foreground max-h-48 list-disc space-y-xs overflow-y-auto pl-xxl text-body-m">
                {productsUsing(toWithdraw).map((product) => (
                  <li key={product.id}>{product.name}</li>
                ))}
              </ul>
            </AlertDialogPanel>
          )}
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose render={<Button type="button" variant="ghost" size="lg" />}>
              {tCommon("cancel")}
            </AlertDialogClose>
            <Button
              type="button"
              variant="destructive"
              size="xl"
              onClick={() => void handleWithdraw()}
              isPending={withdrawMutation.isPending}
              disabled={isMutating}
            >
              {t("withdrawVariantConfirm")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete */}
      <AlertDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) setToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogIcon tone="destructive">
              <Trash2 />
            </AlertDialogIcon>
            <AlertDialogTitle>{t("deleteVariantTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("deleteVariantDescription", { name: toDelete?.label ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose render={<Button type="button" variant="ghost" size="lg" />}>
              {tCommon("cancel")}
            </AlertDialogClose>
            <Button
              type="button"
              variant="destructive"
              size="xl"
              onClick={() => void handleDelete()}
              isPending={deleteDefinitionMutation.isPending}
              disabled={isMutating}
            >
              {tCommon("delete")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

const VariantDefinitionRow = ({
  variant,
  disabled,
  onActiveChange,
  onEnsure,
  onRename,
  usageCount,
  onWithdraw,
  onDelete,
  onInvalidate,
}: {
  variant: ManagedVariant;
  disabled: boolean;
  onActiveChange: (isActive: boolean) => Promise<void>;
  onEnsure: () => Promise<VariantManagerDefinition | null>;
  onRename: () => Promise<void> | void;
  /** Products that still carry this variant as a booking axis. */
  usageCount: number;
  onWithdraw: () => void;
  /** Left out when the member may not delete: the variant's and its values' delete actions are hidden. */
  onDelete?: () => void;
  onInvalidate: () => Promise<unknown> | void;
}) => {
  const t = useTranslations("dashboard.products.form.unitTracking");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  /** The API's reason when the dashboard has a message for it, else the generic error. */
  const errorTitle = (error: unknown) => {
    const key = apiErrorKey(error);
    return key && tErrors.has(key) ? tErrors(key) : tCommon("error");
  };
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [newValue, setNewValue] = useState("");
  const [newColor, setNewColor] = useState(DEFAULT_NEW_COLOR);
  const [editingValue, setEditingValue] = useState<{
    id: string | null;
    label: string;
    colorHex: string | null;
  } | null>(null);
  const [editValueLabel, setEditValueLabel] = useState("");
  const [editValueColor, setEditValueColor] = useState(DEFAULT_NEW_COLOR);

  const catalogQueryKey = productsQueries.variantsKey();
  const createValueMutation = useMutation(
    orpc.dashboard.products.createVariantValue.mutationOptions({
      onMutate: async (input) => {
        const optimisticId = `${OPTIMISTIC_VALUE_ID_PREFIX}${crypto.randomUUID()}`;
        await queryClient.cancelQueries({ queryKey: catalogQueryKey });
        queryClient.setQueryData(
          catalogQueryKey,
          updateDefinitionIn(input.definitionId, (definition) => ({
            ...definition,
            values: [
              ...definition.values,
              {
                id: optimisticId,
                label: input.label,
                colorHex: input.colorHex ?? null,
                position: definition.values.length,
              },
            ],
          })),
        );
        return { optimisticId };
      },
      onError: (error, input, context) => {
        if (context?.optimisticId) {
          queryClient.setQueryData(
            catalogQueryKey,
            updateDefinitionIn(input.definitionId, (definition) => ({
              ...definition,
              values: definition.values.filter((value) => value.id !== context.optimisticId),
            })),
          );
        }
        toastManager.add({ title: errorTitle(error), type: "error" });
      },
      onSuccess: (created, input, context) => {
        const { created: _created, ...createdValue } = created;
        queryClient.setQueryData(
          catalogQueryKey,
          updateDefinitionIn(input.definitionId, (definition) => {
            let optimisticValueReplaced = false;
            const values = definition.values.flatMap((value) => {
              if (value.id === context.optimisticId) {
                optimisticValueReplaced = true;
                return [createdValue];
              }

              if (
                value.id === createdValue.id ||
                value.label.toLocaleLowerCase() === createdValue.label.toLocaleLowerCase()
              ) {
                return [];
              }

              return [value];
            });

            return {
              ...definition,
              values: optimisticValueReplaced ? values : [...values, createdValue],
            };
          }),
        );
      },
    }),
  );
  const updateValueMutation = useMutation(
    orpc.dashboard.products.updateVariantValue.mutationOptions(),
  );
  const deleteValueMutation = useMutation(
    orpc.dashboard.products.deleteVariantValue.mutationOptions(),
  );

  const handleAddValue = async () => {
    const label = newValue.trim();
    if (!label) return;
    const definitionId = variant.definition?.id ?? (await onEnsure())?.id;
    if (!definitionId) return;
    setNewValue("");
    createValueMutation.mutate({
      definitionId,
      label,
      colorHex: variant.kind === "color" ? newColor : undefined,
    });
  };

  const resolvePersistedValue = async (
    value: ManagedVariant["values"][number],
  ): Promise<Omit<VariantManagerValue, "position"> | null> => {
    if (value.id) {
      return {
        id: value.id,
        label: value.label,
        colorHex: value.colorHex,
      };
    }

    const definition = await onEnsure();
    return (
      definition?.values.find(
        (persistedValue) =>
          persistedValue.label.toLocaleLowerCase() === value.label.toLocaleLowerCase(),
      ) ?? null
    );
  };

  const handleStartEditValue = (value: ManagedVariant["values"][number]) => {
    setEditingValue(value);
    setEditValueLabel(value.label);
    setEditValueColor(value.colorHex ?? DEFAULT_NEW_COLOR);
  };

  const handleUpdateValue = async () => {
    const label = editValueLabel.trim();
    if (!editingValue || !label) return;

    const persistedValue = await resolvePersistedValue(editingValue);
    if (!persistedValue) return;

    try {
      await updateValueMutation.mutateAsync({
        id: persistedValue.id,
        label,
        colorHex: variant.kind === "color" ? editValueColor : undefined,
      });
      await onInvalidate();
      setEditingValue(null);
    } catch (error) {
      toastManager.add({ title: errorTitle(error), type: "error" });
    }
  };

  const handleDeleteValue = async (value: ManagedVariant["values"][number]) => {
    const persistedValue = await resolvePersistedValue(value);
    if (!persistedValue) return;

    try {
      await deleteValueMutation.mutateAsync({ id: persistedValue.id });
      await onInvalidate();
    } catch (error) {
      toastManager.add({ title: errorTitle(error), type: "error" });
    }
  };

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div
        className={cn(
          "flex flex-wrap items-center gap-x-l gap-y-m",
          "px-xl py-l",
          "transition-opacity",
          !variant.isActive && "opacity-60",
        )}
      >
        <CollapsibleTrigger
          render={
            <button type="button" className="flex min-w-44 flex-1 items-center gap-m text-left" />
          }
        >
          <ChevronDown
            className={cn(
              "text-muted-foreground size-4 shrink-0 transition-transform duration-200 ease-out",
              open && "rotate-180",
            )}
          />
          <span className="min-w-0 flex-1 truncate font-medium">{variant.label}</span>
          <Badge variant="secondary" className="shrink-0">
            {t("valuesCount", { count: variant.values.length })}
          </Badge>
        </CollapsibleTrigger>
        <div className="ml-auto flex shrink-0 items-center gap-m">
          <Badge variant={variant.isActive ? "success" : "expired"} className="shrink-0">
            {variant.isActive ? t("variantActive") : t("variantInactive")}
          </Badge>
          <span
            className="inline-flex"
            onPointerDownCapture={(event) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              void onActiveChange(!variant.isActive);
            }}
            onKeyDownCapture={(event) => {
              if (event.key !== " " && event.key !== "Enter") return;
              event.preventDefault();
              event.stopPropagation();
              void onActiveChange(!variant.isActive);
            }}
          >
            <Switch
              checked={variant.isActive}
              data-variant-toggle={variant.key}
              disabled={disabled}
              aria-label={t("toggleVariant", {
                name: variant.label,
                status: variant.isActive ? t("variantActive") : t("variantInactive"),
              })}
            />
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  disabled={disabled}
                  aria-label={`${tCommon("edit")} ${variant.label}`}
                />
              }
            >
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => void onRename()}>
                <Pencil className="size-4" />
                {tCommon("edit")}
              </DropdownMenuItem>
              {variant.definition && usageCount > 0 && (
                <DropdownMenuItem onClick={onWithdraw}>
                  <Undo2 className="size-4" />
                  {t("withdrawVariantAction", { count: usageCount })}
                </DropdownMenuItem>
              )}
              {variant.isCustom && onDelete && (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={onDelete}
                >
                  <Trash2 className="size-4" />
                  {tCommon("delete")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <CollapsibleContent>
        <div className="space-y-l px-xl pt-xs pb-xl">
          {variant.values.length > 0 && (
            <div className="flex flex-wrap items-center gap-s">
              {variant.values.map((value) => {
                const valueId = value.id;
                const isOptimistic = valueId?.startsWith(OPTIMISTIC_VALUE_ID_PREFIX) ?? false;
                return (
                  <Badge
                    key={valueId ?? `${variant.key}-${value.label}`}
                    variant="secondary"
                    className="gap-xs pr-xs"
                  >
                    {value.colorHex && (
                      <span
                        className="size-2 corner-full ring-1 ring-black/15 ring-inset"
                        style={{ backgroundColor: value.colorHex }}
                      />
                    )}
                    {value.label}
                    {isOptimistic ? (
                      <Spinner aria-hidden className="size-3" />
                    ) : (
                      <>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <button
                                type="button"
                                className={VALUE_ACTION_CLASS}
                                onClick={() => void handleStartEditValue(value)}
                                disabled={disabled || updateValueMutation.isPending}
                                aria-label={`${tCommon("edit")} ${value.label}`}
                              />
                            }
                          >
                            <PencilSolidIcon className="size-3" />
                          </TooltipTrigger>
                          <TooltipContent>{tCommon("edit")}</TooltipContent>
                        </Tooltip>
                        {onDelete && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <button
                                  type="button"
                                  className={cn(VALUE_ACTION_CLASS, "hover:text-destructive")}
                                  onClick={() => void handleDeleteValue(value)}
                                  disabled={disabled || deleteValueMutation.isPending}
                                  aria-label={`${tCommon("delete")} ${value.label}`}
                                />
                              }
                            >
                              <TrashSolidIcon className="size-3" />
                            </TooltipTrigger>
                            <TooltipContent>{tCommon("delete")}</TooltipContent>
                          </Tooltip>
                        )}
                      </>
                    )}
                  </Badge>
                );
              })}
            </div>
          )}
          <div className="flex items-center gap-s">
            {variant.kind === "color" && (
              <VariantColorPicker value={newColor} onChange={setNewColor} disabled={disabled} />
            )}
            <Input
              value={newValue}
              onChange={(event) => setNewValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void handleAddValue();
                }
              }}
              placeholder={t("addValuePlaceholder")}
              className="flex-1"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => void handleAddValue()}
              disabled={disabled || !newValue.trim()}
              aria-label={tCommon("add")}
            >
              <Plus data-slot="icon" />
            </Button>
          </div>
        </div>
      </CollapsibleContent>
      {/* Edit a value, in the drawer in place of the list */}
      {editingValue ? (
        <VariantDrawerForm
          title={t("editValue")}
          description={t("editValueDescription")}
          onBack={() => setEditingValue(null)}
          footer={
            <>
              <Button
                data-dismiss
                type="button"
                variant="outline"
                onClick={() => setEditingValue(null)}
              >
                {tCommon("cancel")}
              </Button>
              <Button
                type="button"
                onClick={() => void handleUpdateValue()}
                isPending={updateValueMutation.isPending}
                disabled={!editValueLabel.trim()}
              >
                {tCommon("save")}
              </Button>
            </>
          }
        >
          <div className="flex items-center gap-m">
            {variant.kind === "color" && (
              <VariantColorPicker
                value={editValueColor}
                onChange={setEditValueColor}
                disabled={updateValueMutation.isPending}
                className="size-10"
              />
            )}
            <Input
              autoFocus
              aria-label={t("editValue")}
              value={editValueLabel}
              onChange={(event) => setEditValueLabel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void handleUpdateValue();
                }
              }}
            />
          </div>
        </VariantDrawerForm>
      ) : null}
    </Collapsible>
  );
};
