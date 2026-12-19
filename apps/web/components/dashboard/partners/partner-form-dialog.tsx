"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { revalidateLogic } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { z } from "zod";

import {
  PARTNER_COMMISSION_TYPES,
  type Partner,
  type PartnerCommissionType,
} from "@louez/api/contracts/partners";
import {
  Button,
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  SelectItem,
  toastManager,
} from "@louez/ui";
import { cn, getCurrencySymbol } from "@louez/utils";

import { createPromoCode } from "@/app/(dashboard)/dashboard/settings/promo-codes/actions";
import { useStoreHasPermission } from "@/contexts/store-context";
import { useAppForm } from "@/hooks/form/form";
import { apiErrorKey } from "@/lib/orpc/errors";
import { partnersMutations, partnersQueries } from "@/lib/queries/partners.queries";

import { usePartnersAnalytics } from "./use-partners-analytics";

interface PartnerFormDialogProps {
  storeId: string;
  currency: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The partner to edit; null adds one. */
  partner: Partner | null;
  /** The store's promo codes a partner's customers may get through its link. */
  promoCodes: readonly { id: string; code: string }[];
}

interface PartnerFormValues {
  name: string;
  commissionType: PartnerCommissionType;
  commissionValue: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  /** A promo code's id, `NO_PERK`, or `NEW_PERK` to create one with the partner. */
  promoCodeId: string;
  /** The code created for the partner, when `promoCodeId` is `NEW_PERK`. */
  newCode: string;
  newCodeType: "percentage" | "fixed";
  newCodeValue: string;
}

const NO_PERK = "none";
const NEW_PERK = "new";
const PROMO_CODE_PATTERN = /^[A-Z0-9_-]{2,50}$/i;

/** A code read off the partner's name: « Camping Les Pins » gives CAMPINGLESPINS. */
const suggestCode = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 20);

const valuesOf = (partner: Partner | null): PartnerFormValues => ({
  name: partner?.name ?? "",
  commissionType: partner?.commission.type ?? "percent",
  commissionValue: partner ? String(partner.commission.value) : "10",
  contactName: partner?.contact.name ?? "",
  contactEmail: partner?.contact.email ?? "",
  contactPhone: partner?.contact.phone ?? "",
  promoCodeId: partner?.perk?.promoCodeId ?? NO_PERK,
  newCode: "",
  newCodeType: "percentage",
  newCodeValue: "10",
});

/** Adds a partner, or changes one: its name and commission first, its contact folded. */
export const PartnerFormDialog = ({
  storeId,
  currency,
  open,
  onOpenChange,
  partner,
  promoCodes,
}: PartnerFormDialogProps) => {
  const t = useTranslations("dashboard.partners.form");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const queryClient = useQueryClient();
  const analytics = usePartnersAnalytics(storeId);
  const [contactOpen, setContactOpen] = useState(false);
  // Creating a code writes the store's promo codes: offered to who may (the
  // partner writes need it too, so this only guards a stray opening).
  const canCreateCode = useStoreHasPermission("manage_settings");
  // The code just created for this partner, until the page's list has it: a
  // retry after a failed save still shows its word in the field.
  const [createdCode, setCreatedCode] = useState<{ id: string; code: string } | null>(null);
  const shownCodes =
    createdCode && !promoCodes.some((promo) => promo.id === createdCode.id)
      ? [...promoCodes, createdCode]
      : promoCodes;

  const schema = z
    .object({
      name: z.string().trim().min(1, t("nameRequired")).max(120),
      commissionType: z.enum(PARTNER_COMMISSION_TYPES),
      commissionValue: z.string(),
      contactName: z.string().max(120),
      contactEmail: z.union([z.literal(""), z.string().trim().email(t("emailInvalid"))]),
      contactPhone: z.string().max(40),
      promoCodeId: z.string().max(21),
      newCode: z.string(),
      newCodeType: z.enum(["percentage", "fixed"]),
      newCodeValue: z.string(),
    })
    .superRefine((values, context) => {
      if (values.promoCodeId === NEW_PERK) {
        // Left empty, the code is the one read off the name (shown as its placeholder).
        if (!PROMO_CODE_PATTERN.test(values.newCode.trim() || suggestCode(values.name))) {
          context.addIssue({ code: "custom", path: ["newCode"], message: t("newCode.invalid") });
        }
        const discount = Number(values.newCodeValue.replace(",", "."));
        const maxDiscount = values.newCodeType === "percentage" ? 100 : 100_000;
        if (!Number.isFinite(discount) || discount <= 0 || discount > maxDiscount) {
          context.addIssue({
            code: "custom",
            path: ["newCodeValue"],
            message: values.newCodeType === "percentage" ? t("percentInvalid") : t("amountInvalid"),
          });
        }
      }
      const value = Number(values.commissionValue.replace(",", "."));
      const max = values.commissionType === "percent" ? 100 : 100_000;
      if (!Number.isFinite(value) || value <= 0 || value > max) {
        context.addIssue({
          code: "custom",
          path: ["commissionValue"],
          message: values.commissionType === "percent" ? t("percentInvalid") : t("amountInvalid"),
        });
      }
    });

  const create = useMutation(partnersMutations.create());
  const update = useMutation(partnersMutations.update());

  const form = useAppForm({
    defaultValues: valuesOf(partner),
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      // A code made for this partner first: the partner then points to it.
      let promoCodeId = value.promoCodeId === NO_PERK ? null : value.promoCodeId;
      if (value.promoCodeId === NEW_PERK) {
        const result = await createPromoCode({
          code: value.newCode.trim() || suggestCode(value.name),
          description: t("newCode.description", { name: value.name.trim() }),
          type: value.newCodeType,
          value: Number(value.newCodeValue.replace(",", ".")),
          minimumAmount: null,
          maxUsageCount: null,
          startsAt: null,
          expiresAt: null,
          isActive: true,
        });
        if ("error" in result || !result.id) {
          const code = "error" in result ? result.error : undefined;
          const key = code?.replace(/^errors\./, "");
          toastManager.add({
            title:
              code === "errors.promoCodeDuplicate"
                ? t("newCode.duplicate")
                : key && tErrors.has(key)
                  ? tErrors(key)
                  : tErrors("generic"),
            type: "error",
          });
          return;
        }
        promoCodeId = result.id;
        setCreatedCode({ id: result.id, code: value.newCode.trim() || suggestCode(value.name) });
        // The code now exists: if saving the partner fails below, a retry reuses it
        // instead of creating it again (which would fail as a duplicate).
        form.setFieldValue("promoCodeId", result.id);
        router.refresh();
      }
      const fields = {
        name: value.name.trim(),
        contactName: value.contactName,
        contactEmail: value.contactEmail,
        contactPhone: value.contactPhone,
        promoCodeId,
        commission: {
          type: value.commissionType,
          value: Number(value.commissionValue.replace(",", ".")),
        },
      };
      try {
        if (partner) {
          await update.mutateAsync({ partnerId: partner.id, ...fields });
          await queryClient.invalidateQueries({ queryKey: partnersQueries.key() });
          onOpenChange(false);
          return;
        }
        const created = await create.mutateAsync(fields);
        analytics.created(created.commission.type);
        await queryClient.invalidateQueries({ queryKey: partnersQueries.key() });
        onOpenChange(false);
        router.push(`/dashboard/visibility/partners/${created.id}`);
      } catch (error) {
        const key = apiErrorKey(error);
        toastManager.add({
          title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
          type: "error",
        });
      }
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) form.reset(valuesOf(partner));
        onOpenChange(next);
      }}
    >
      <DialogPopup className="sm:max-w-lg">
        <form.AppForm>
          <form.Form className="contents" formName={partner ? "partner-edit" : "partner-create"}>
            <DialogHeader>
              <DialogTitle>{partner ? t("titleEdit") : t("titleCreate")}</DialogTitle>
              <DialogDescription>{t("description")}</DialogDescription>
            </DialogHeader>
            <DialogPanel className="space-y-xl">
              <form.AppField name="name">
                {(field) => (
                  <field.Input label={t("name")} placeholder={t("namePlaceholder")} autoFocus />
                )}
              </form.AppField>
              <div className="grid grid-cols-[1fr_7rem] items-start gap-l">
                <form.AppField name="commissionType">
                  {(field) => (
                    <field.Select
                      label={t("commission")}
                      items={{ percent: t("types.percent"), fixed: t("types.fixed") }}
                    >
                      <SelectItem value="percent">{t("types.percent")}</SelectItem>
                      <SelectItem value="fixed">{t("types.fixed")}</SelectItem>
                    </field.Select>
                  )}
                </form.AppField>
                <form.Subscribe selector={(state) => state.values.commissionType}>
                  {(type) => (
                    <form.AppField name="commissionValue">
                      {(field) => (
                        <field.Input
                          label={type === "percent" ? t("rate") : t("amount")}
                          inputMode="decimal"
                          suffix={type === "percent" ? "%" : getCurrencySymbol(currency)}
                        />
                      )}
                    </form.AppField>
                  )}
                </form.Subscribe>
              </div>
              <p className="text-muted-foreground text-body-m">
                {t("baseHint")}
                {partner && ` ${t("rateChangeHint")}`}
              </p>

              <form.AppField
                name="promoCodeId"
                listeners={{
                  onChange: ({ value }) => {
                    if (value === NEW_PERK && !form.getFieldValue("newCode")) {
                      form.setFieldValue("newCode", suggestCode(form.getFieldValue("name")));
                    }
                  },
                }}
              >
                {(field) => (
                  <field.Select
                    label={t("perk")}
                    description={t("perkHint")}
                    items={{
                      [NO_PERK]: t("perkNone"),
                      ...(canCreateCode ? { [NEW_PERK]: t("newCode.option") } : {}),
                      ...Object.fromEntries(shownCodes.map((promo) => [promo.id, promo.code])),
                      ...(partner?.perk ? { [partner.perk.promoCodeId]: partner.perk.code } : {}),
                    }}
                  >
                    <SelectItem value={NO_PERK}>{t("perkNone")}</SelectItem>
                    {partner?.perk &&
                      !shownCodes.some((promo) => promo.id === partner.perk?.promoCodeId) && (
                        <SelectItem value={partner.perk.promoCodeId}>
                          {partner.perk.code}
                        </SelectItem>
                      )}
                    {shownCodes.map((promo) => (
                      <SelectItem key={promo.id} value={promo.id}>
                        {promo.code}
                      </SelectItem>
                    ))}
                    {canCreateCode && (
                      <SelectItem value={NEW_PERK}>
                        <span className="flex items-center gap-s font-medium">
                          <Plus aria-hidden className="size-4" />
                          {t("newCode.option")}
                        </span>
                      </SelectItem>
                    )}
                  </field.Select>
                )}
              </form.AppField>

              {/* The code made for this partner: its word, then its discount. */}
              <form.Subscribe selector={(state) => state.values.promoCodeId === NEW_PERK}>
                {(creating) =>
                  creating && (
                    <div className="space-y-l bg-muted/50 p-l corner-l">
                      <form.Subscribe selector={(state) => suggestCode(state.values.name)}>
                        {(suggested) => (
                          <form.AppField name="newCode">
                            {(field) => (
                              <field.Input
                                label={t("newCode.code")}
                                description={t("newCode.codeHint")}
                                placeholder={suggested || "PARTNER10"}
                                className="uppercase"
                              />
                            )}
                          </form.AppField>
                        )}
                      </form.Subscribe>
                      <div className="grid grid-cols-[1fr_7rem] items-start gap-l">
                        <form.AppField name="newCodeType">
                          {(field) => (
                            <field.Select
                              label={t("newCode.discount")}
                              items={{
                                percentage: t("newCode.types.percentage"),
                                fixed: t("newCode.types.fixed"),
                              }}
                            >
                              <SelectItem value="percentage">
                                {t("newCode.types.percentage")}
                              </SelectItem>
                              <SelectItem value="fixed">{t("newCode.types.fixed")}</SelectItem>
                            </field.Select>
                          )}
                        </form.AppField>
                        <form.Subscribe selector={(state) => state.values.newCodeType}>
                          {(type) => (
                            <form.AppField name="newCodeValue">
                              {(field) => (
                                <field.Input
                                  label={t("newCode.value")}
                                  inputMode="decimal"
                                  suffix={type === "percentage" ? "%" : getCurrencySymbol(currency)}
                                />
                              )}
                            </form.AppField>
                          )}
                        </form.Subscribe>
                      </div>
                    </div>
                  )
                }
              </form.Subscribe>

              <Collapsible open={contactOpen} onOpenChange={setContactOpen}>
                {/* The whole row opens it: a full-width button, its chevron at the end. */}
                <CollapsibleTrigger
                  render={
                    <Button type="button" variant="outline" className="w-full justify-between" />
                  }
                >
                  {t("contact")}
                  <ChevronDown
                    aria-hidden
                    className={cn("transition-transform", contactOpen && "rotate-180")}
                  />
                </CollapsibleTrigger>
                <CollapsiblePanel className="space-y-xl pt-m">
                  <form.AppField name="contactName">
                    {(field) => <field.Input label={t("contactName")} />}
                  </form.AppField>
                  <form.AppField name="contactEmail">
                    {(field) => <field.Input label={t("contactEmail")} type="email" />}
                  </form.AppField>
                  <form.AppField name="contactPhone">
                    {(field) => <field.Input label={t("contactPhone")} type="tel" />}
                  </form.AppField>
                </CollapsiblePanel>
              </Collapsible>
            </DialogPanel>
            <DialogFooter>
              <Button
                data-dismiss
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
              >
                {t("cancel")}
              </Button>
              <form.SubscribeButton>{partner ? t("save") : t("create")}</form.SubscribeButton>
            </DialogFooter>
          </form.Form>
        </form.AppForm>
      </DialogPopup>
    </Dialog>
  );
};
