"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Plus, Shuffle, X } from "lucide-react";
import { nanoid } from "nanoid";
import { z } from "zod";

import type { PromoCodeInput } from "@louez/api/contracts/promo-codes";
import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputQuantity,
  Label,
  toastManager,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import { useStoreTimezone } from "@/contexts/store-context";
import { useAppForm } from "@/hooks/form/form";
import { getFieldError } from "@/hooks/form/form-context";
import { apiErrorText } from "@/lib/orpc/errors";
import { promoCodesMutations } from "@/lib/queries/promo-codes.queries";

interface PromoCode {
  id: string;
  code: string;
  description: string | null;
  type: "percentage" | "fixed";
  value: string;
  minimumAmount: string | null;
  maxUsageCount: number | null;
  currentUsageCount: number;
  startsAt: Date | null;
  expiresAt: Date | null;
  isActive: boolean;
}

interface PromoCodeFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingCode: PromoCode | null;
  currency: string;
  readOnly?: boolean;
}

/** The optional conditions, each added only when the merchant asks for it. */
const CONDITIONS = ["minimum", "limit", "dates", "note"] as const;
type Condition = (typeof CONDITIONS)[number];

/** A new usage limit starts here; the steppers adjust it. */
const DEFAULT_USAGE_LIMIT = 100;

interface PromoCodeFormValues {
  code: string;
  type: "percentage" | "fixed";
  /** Figures as typed ("12,5"), read on submit. */
  value: string;
  minimumAmount: string;
  maxUsageCount: number;
  startsAt?: Date;
  expiresAt?: Date;
  description: string;
  conditions: Condition[];
  /** Usable by customers once saved (prod's « Active » switch, on at creation). */
  isActive: boolean;
}

function generateCode(): string {
  return nanoid(8)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "X");
}

function parseFigure(value: string): number {
  return parseFloat(value.replace(",", "."));
}

/** A stored decimal ("20.00") as the reader writes it ("20"), or empty. */
function toFigure(value: string | null, locale: string): string {
  const parsed = value ? parseFloat(value) : NaN;
  if (Number.isNaN(parsed)) return "";
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2, useGrouping: false }).format(
    parsed,
  );
}

/** A new code is blank; an existing one opens with the conditions it already uses. */
function toFormValues(code: PromoCode | null, locale: string): PromoCodeFormValues {
  const conditions: Condition[] = [];
  if (code?.minimumAmount && parseFloat(code.minimumAmount) > 0) conditions.push("minimum");
  if (code && code.maxUsageCount !== null) conditions.push("limit");
  if (code?.startsAt || code?.expiresAt) conditions.push("dates");
  if (code?.description) conditions.push("note");

  return {
    code: code?.code ?? "",
    type: code?.type ?? "percentage",
    value: toFigure(code?.value ?? null, locale),
    minimumAmount: toFigure(code?.minimumAmount ?? null, locale),
    maxUsageCount: code?.maxUsageCount ?? DEFAULT_USAGE_LIMIT,
    startsAt: code?.startsAt ?? undefined,
    expiresAt: code?.expiresAt ?? undefined,
    description: code?.description ?? "",
    conditions,
    isActive: code?.isActive ?? true,
  };
}

interface FigureInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  /** The unit after the figure: "%" or "€". */
  suffix: string;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
  className?: string;
}

/**
 * A figure with its unit, without the browser's up/down arrows: digits and one
 * decimal separator (a comma or a point), two decimals at most.
 */
const FigureInput = ({
  id,
  value,
  onChange,
  onBlur,
  suffix,
  placeholder,
  invalid,
  describedBy,
  autoFocus,
  className,
}: FigureInputProps) => (
  <InputGroup className={className}>
    <InputGroupInput
      id={id}
      inputMode="decimal"
      autoComplete="off"
      autoFocus={autoFocus}
      className="tabular-nums"
      placeholder={placeholder}
      value={value}
      onChange={(event) => {
        const typed = event.target.value.replace(/[^\d.,]/g, "");
        onChange(typed.match(/^\d{0,6}(?:[.,]\d{0,2})?/)?.[0] ?? "");
      }}
      onBlur={onBlur}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={describedBy}
    />
    <InputGroupAddon align="inline-end">
      <InputGroupText>{suffix}</InputGroupText>
    </InputGroupAddon>
  </InputGroup>
);

export function PromoCodeFormDialog({
  open,
  onOpenChange,
  editingCode,
  currency,
  readOnly = false,
}: PromoCodeFormDialogProps) {
  const t = useTranslations("dashboard.settings.promoCodes");

  return (
    <Dialog open={open} onOpenChange={onOpenChange} modal={!readOnly}>
      <DialogPopup
        className="sm:max-w-xl"
        initialFocus={readOnly ? false : undefined}
        finalFocus={readOnly ? false : undefined}
      >
        <DialogHeader>
          <DialogTitle>{editingCode ? t("editCode") : t("createCode")}</DialogTitle>
          <DialogDescription>
            {editingCode ? t("editDescription") : t("createDescription")}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted with each opening, so the form starts from the code opened. */}
        <PromoCodeFormBody
          editingCode={editingCode}
          currency={currency}
          readOnly={readOnly}
          onDone={() => onOpenChange(false)}
        />
      </DialogPopup>
    </Dialog>
  );
}

interface PromoCodeFormBodyProps {
  editingCode: PromoCode | null;
  currency: string;
  readOnly: boolean;
  onDone: () => void;
}

const PromoCodeFormBody = ({ editingCode, currency, readOnly, onDone }: PromoCodeFormBodyProps) => {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("dashboard.settings.promoCodes");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const timezone = useStoreTimezone();
  // Stable defaults: `useAppForm` resets an untouched form whenever they change.
  const [defaultValues] = useState(() => toFormValues(editingCode, locale));
  // The condition just added takes the focus; the ones already there do not.
  const [justAdded, setJustAdded] = useState<Condition | null>(null);

  const create = useMutation(promoCodesMutations.create());
  const update = useMutation(promoCodesMutations.update());
  const save = async (promoCode: PromoCodeInput) => {
    try {
      if (editingCode) await update.mutateAsync({ promoCodeId: editingCode.id, promoCode });
      else await create.mutateAsync(promoCode);
    } catch (error) {
      toastManager.add({ title: apiErrorText(error, tErrors), type: "error" });
      return;
    }
    toastManager.add({ title: t("saved"), type: "success" });
    onDone();
    router.refresh();
  };

  const schema = z
    .object({
      code: z
        .string()
        .trim()
        .min(2, t("validation.codeRequired"))
        .regex(/^[A-Z0-9_-]+$/i, t("validation.codeFormat")),
      type: z.enum(["percentage", "fixed"]),
      value: z.string(),
      minimumAmount: z.string(),
      maxUsageCount: z.number().int().min(1),
      startsAt: z.date().optional(),
      expiresAt: z.date().optional(),
      description: z.string().max(255),
      conditions: z.array(z.enum(CONDITIONS)),
      isActive: z.boolean(),
    })
    .superRefine((values, ctx) => {
      const figure = parseFigure(values.value);
      if (Number.isNaN(figure) || figure <= 0) {
        ctx.addIssue({ code: "custom", message: t("validation.valueRequired"), path: ["value"] });
      } else if (values.type === "percentage" && figure > 100) {
        ctx.addIssue({ code: "custom", message: t("validation.maxPercentage"), path: ["value"] });
      }
      if (
        values.conditions.includes("dates") &&
        values.startsAt &&
        values.expiresAt &&
        values.expiresAt <= values.startsAt
      ) {
        ctx.addIssue({
          code: "custom",
          message: t("validation.expiresAfterStarts"),
          path: ["expiresAt"],
        });
      }
    });

  const form = useAppForm({
    defaultValues,
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      if (readOnly) return;
      // Only the conditions on screen count: one taken away is not saved.
      const has = (condition: Condition) => value.conditions.includes(condition);
      const minimum = has("minimum") ? parseFigure(value.minimumAmount) : NaN;
      await save({
        code: value.code.trim().toUpperCase(),
        description: (has("note") && value.description.trim()) || undefined,
        type: value.type,
        value: parseFigure(value.value),
        minimumAmount: Number.isNaN(minimum) || minimum <= 0 ? null : minimum,
        maxUsageCount: has("limit") ? value.maxUsageCount : null,
        startsAt: (has("dates") && value.startsAt) || null,
        expiresAt: (has("dates") && value.expiresAt) || null,
        // On by default; the owner may create a code switched off (prod).
        isActive: value.isActive,
      });
    },
  });

  const currencySymbol = currency === "EUR" ? "€" : currency;
  const conditionLabels: Record<Condition, string> = {
    minimum: t("conditionMinimum"),
    limit: t("conditionLimit"),
    dates: t("conditionDates"),
    note: t("conditionNote"),
  };
  const fieldError = (errors: unknown[]) =>
    errors.length > 0 ? getFieldError(errors[0]) : undefined;

  const removeButton = (condition: Condition, onRemove: () => void) => (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className="shrink-0"
      aria-label={t("removeCondition", { condition: conditionLabels[condition] })}
      title={t("removeCondition", { condition: conditionLabels[condition] })}
      onClick={onRemove}
    >
      <X />
    </Button>
  );

  return (
    <form.AppForm>
      <form.Form formName="promo-code" className="contents">
        <DialogPanel className="space-y-xxl">
          <form.Field name="code">
            {(field) => (
              <div className="space-y-m">
                <Label htmlFor="promo-code">{t("code")}</Label>
                <InputGroup>
                  <InputGroupInput
                    id="promo-code"
                    data-demo-target="promo-code-input"
                    placeholder={t("codePlaceholder")}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value.toUpperCase())}
                    onBlur={field.handleBlur}
                    className="font-data uppercase"
                    aria-invalid={field.state.meta.errors.length > 0 ? true : undefined}
                    aria-describedby="promo-code-error"
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton size="sm" onClick={() => field.handleChange(generateCode())}>
                      <Shuffle />
                      {t("generate")}
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                <FieldError id="promo-code-error">{fieldError(field.state.meta.errors)}</FieldError>
              </div>
            )}
          </form.Field>

          {/* Discount: the figure, then what it counts in */}
          <div className="space-y-m">
            <Label htmlFor="promo-value">{t("discount")}</Label>
            <form.Field name="type">
              {(typeField) => (
                <form.Field name="value">
                  {(field) => (
                    <>
                      <div className="flex items-center gap-m">
                        <FigureInput
                          id="promo-value"
                          className="min-w-0 flex-1"
                          value={field.state.value}
                          onChange={field.handleChange}
                          onBlur={field.handleBlur}
                          suffix={typeField.state.value === "percentage" ? "%" : currencySymbol}
                          placeholder={typeField.state.value === "percentage" ? "20" : "10"}
                          invalid={field.state.meta.errors.length > 0}
                          describedBy="promo-value-error"
                        />
                        <SegmentedControl
                          aria-label={t("type")}
                          value={typeField.state.value}
                          onValueChange={(next) =>
                            typeField.handleChange(next as PromoCodeFormValues["type"])
                          }
                          className="shrink-0"
                        >
                          <SegmentedControlItem value="percentage" aria-label={t("percentage")}>
                            %
                          </SegmentedControlItem>
                          <SegmentedControlItem value="fixed" aria-label={t("fixedAmount")}>
                            {currencySymbol}
                          </SegmentedControlItem>
                        </SegmentedControl>
                      </div>
                      <FieldError id="promo-value-error">
                        {fieldError(field.state.meta.errors)}
                      </FieldError>
                    </>
                  )}
                </form.Field>
              )}
            </form.Field>
          </div>

          {/* Conditions: none until the merchant adds one */}
          <form.Field name="conditions">
            {(conditionsField) => {
              const conditions = conditionsField.state.value;
              const missing = CONDITIONS.filter((condition) => !conditions.includes(condition));
              const add = (condition: Condition) => {
                conditionsField.pushValue(condition);
                setJustAdded(condition);
              };
              // Taking a condition away clears it, so it reads blank if added again.
              const remove = (condition: Condition) => {
                conditionsField.handleChange(conditions.filter((item) => item !== condition));
                const blank = toFormValues(null, locale);
                if (condition === "minimum") form.setFieldValue("minimumAmount", "");
                if (condition === "limit") form.setFieldValue("maxUsageCount", blank.maxUsageCount);
                if (condition === "note") form.setFieldValue("description", "");
                if (condition === "dates") {
                  form.setFieldValue("startsAt", undefined);
                  form.setFieldValue("expiresAt", undefined);
                }
              };

              return (
                <div className="space-y-m">
                  <p className="text-body-m font-heavy">
                    {t("conditions")}{" "}
                    <span className="text-muted-foreground font-normal">· {t("optional")}</span>
                  </p>

                  {conditions.length > 0 && (
                    <div className="divide-y divide-border">
                      {conditions.map((condition) => {
                        if (condition === "minimum") {
                          return (
                            <form.Field key={condition} name="minimumAmount">
                              {(field) => (
                                <div className="flex items-center gap-m py-m">
                                  <Label htmlFor="promo-min-amount" className="min-w-0 flex-1">
                                    {conditionLabels.minimum}
                                  </Label>
                                  <FigureInput
                                    id="promo-min-amount"
                                    className="w-36"
                                    value={field.state.value}
                                    onChange={field.handleChange}
                                    suffix={currencySymbol}
                                    placeholder="50"
                                    autoFocus={justAdded === "minimum"}
                                  />
                                  {removeButton(condition, () => remove(condition))}
                                </div>
                              )}
                            </form.Field>
                          );
                        }
                        if (condition === "limit") {
                          return (
                            <form.Field key={condition} name="maxUsageCount">
                              {(field) => (
                                <div className="flex items-center gap-m py-m">
                                  <Label htmlFor="promo-max-usage" className="min-w-0 flex-1">
                                    {conditionLabels.limit}
                                  </Label>
                                  <InputQuantity
                                    id="promo-max-usage"
                                    variant="field"
                                    className="w-36"
                                    min={1}
                                    maxDigits={6}
                                    value={field.state.value}
                                    onChange={field.handleChange}
                                    ariaLabel={conditionLabels.limit}
                                  />
                                  {removeButton(condition, () => remove(condition))}
                                </div>
                              )}
                            </form.Field>
                          );
                        }
                        if (condition === "dates") {
                          return (
                            <div key={condition} className="space-y-m py-m">
                              <div className="flex items-center gap-m">
                                <p className="min-w-0 flex-1 text-body-m font-medium">
                                  {conditionLabels.dates}
                                </p>
                                {removeButton(condition, () => remove(condition))}
                              </div>
                              <div className="grid gap-l sm:grid-cols-2">
                                <form.AppField name="startsAt">
                                  {(field) => (
                                    <field.ReservationDatePicker
                                      id="promo-starts-at"
                                      disabled={readOnly}
                                      label={t("startsAt")}
                                      placeholder={t("datePlaceholder")}
                                      timezone={timezone}
                                      showTime={false}
                                    />
                                  )}
                                </form.AppField>
                                <form.Subscribe selector={(state) => state.values.startsAt}>
                                  {(startsAt) => (
                                    <form.AppField name="expiresAt">
                                      {(field) => (
                                        <field.ReservationDatePicker
                                          id="promo-expires-at"
                                          disabled={readOnly}
                                          label={t("expiresAt")}
                                          placeholder={t("datePlaceholder")}
                                          timezone={timezone}
                                          showTime={false}
                                          referenceDate={startsAt}
                                        />
                                      )}
                                    </form.AppField>
                                  )}
                                </form.Subscribe>
                              </div>
                            </div>
                          );
                        }
                        return (
                          <form.Field key={condition} name="description">
                            {(field) => (
                              <div className="flex items-center gap-m py-m">
                                <Label htmlFor="promo-description" className="shrink-0">
                                  {conditionLabels.note}
                                </Label>
                                <Input
                                  id="promo-description"
                                  className="min-w-0 flex-1"
                                  maxLength={255}
                                  placeholder={t("descriptionPlaceholder")}
                                  value={field.state.value}
                                  onChange={(e) => field.handleChange(e.target.value)}
                                  autoFocus={justAdded === "note"}
                                />
                                {removeButton(condition, () => remove(condition))}
                              </div>
                            )}
                          </form.Field>
                        );
                      })}
                    </div>
                  )}

                  {missing.length > 0 && (
                    <div className="flex flex-wrap gap-m">
                      {missing.map((condition) => (
                        <Button
                          key={condition}
                          type="button"
                          variant="outline"
                          size="sm"
                          className="border-dashed"
                          onClick={() => add(condition)}
                        >
                          <Plus />
                          {conditionLabels[condition]}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              );
            }}
          </form.Field>

          {/* Whether customers can use it once saved, as prod offered at creation. */}
          <form.AppField name="isActive">
            {(field) => (
              <field.Switch
                variant="row"
                label={t("activeToggle")}
                description={t("activeToggleDescription")}
              />
            )}
          </form.AppField>
        </DialogPanel>
        <DialogFooter>
          <Button type="button" data-dismiss variant="ghost" onClick={onDone}>
            {tCommon("cancel")}
          </Button>
          <form.SubscribeButton disabled={readOnly}>
            {editingCode ? tCommon("save") : t("createCode")}
          </form.SubscribeButton>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
};
