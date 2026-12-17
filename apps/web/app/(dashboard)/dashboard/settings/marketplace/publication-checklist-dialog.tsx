"use client";

import { useState } from "react";

import Link from "next/link";

import { useFormatter, useTranslations } from "next-intl";

import type { MarketplaceChannelState } from "@louez/api/services";
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Label,
} from "@louez/ui";
import {
  CreditCardIcon,
  FileTextIcon,
  ListCheckIcon,
  MapPinIcon,
  PackageIcon,
  SearchIcon,
} from "@louez/ui/icons";
import { ChecklistFillIcon } from "@louez/ui/icons/fill";
import { cn } from "@louez/utils";

import { ChecklistRow } from "@/components/dashboard/shared/checklist-card";

interface PublicationChecklistDialogProps {
  checklist: MarketplaceChannelState["checklist"];
  /** ISO date of the terms acceptance, null until the owner checks the box. */
  termsAcceptedAt: string | null;
  isPending: boolean;
  onAcceptTerms: () => void;
}

/** Checklist rows whose remedy lives on another settings/dashboard page. */
const CHECKLIST_ITEMS = [
  { key: "addressAndGeolocation", href: "/online-store/contact", icon: MapPinIcon },
  { key: "activeProductWithImageAndPrice", href: "/dashboard/products", icon: PackageIcon },
  { key: "stripeChargesEnabled", href: "/dashboard/settings/payments", icon: CreditCardIcon },
  { key: "cgvPresent", href: "/online-store/legal", icon: FileTextIcon },
  { key: "searchIndexingAllowed", href: "/online-store/seo", icon: SearchIcon },
] as const;

/**
 * The publication checklist behind a small trigger: it only matters while
 * something is missing, so the row shows the score and the dialog carries the
 * detail. Once everything is checked the caller stops rendering it.
 */
export const PublicationChecklistDialog = ({
  checklist,
  termsAcceptedAt,
  isPending,
  onAcceptTerms,
}: PublicationChecklistDialogProps) => {
  const t = useTranslations("dashboard.settings.salesChannels.checklist");
  const format = useFormatter();
  const [open, setOpen] = useState(false);

  const termsAccepted = checklist.marketplaceTermsAccepted;
  const completedCount =
    CHECKLIST_ITEMS.filter((item) => checklist[item.key]).length + (termsAccepted ? 1 : 0);
  const totalCount = CHECKLIST_ITEMS.length + 1;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <ListCheckIcon className="size-4" />
        {t("openAction")}
        <Badge variant={checklist.complete ? "success" : "pending"} size="sm">
          {t("progress", { done: completedCount, total: totalCount })}
        </Badge>
      </Button>

      <DialogPopup className="sm:max-w-xl">
        <DialogHeader sky="lagon" layout="hero" heroKey={<ChecklistFillIcon />}>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <DialogPanel>
          {/* The five items read as one path (the checklist rows of « Se faire
              connaître »), bleeding to the dialog's edges so their text lines
              up with the header's. The terms keep their own box: a checkbox to
              tick here, not a page to visit. */}
          <ul className="-mx-xl sm:-mx-xxl">
            {CHECKLIST_ITEMS.map((item, index) => {
              const done = checklist[item.key];

              return (
                <li key={item.key}>
                  <ChecklistRow
                    icon={item.icon}
                    status={done ? "done" : "todo"}
                    title={t(`items.${item.key}.label`)}
                    description={t(`items.${item.key}.description`)}
                    isFirst={index === 0}
                    isLast={index === CHECKLIST_ITEMS.length - 1}
                    action={
                      done ? (
                        <span className="text-muted-foreground shrink-0 text-body-s">
                          {t("doneLabel")}
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="shrink-0 self-start sm:self-center"
                          render={<Link href={item.href} />}
                        >
                          {t("fixAction")}
                        </Button>
                      )
                    }
                  />
                </li>
              );
            })}

            <li
              className={cn(
                "mx-xl mt-m corner-m edge-s p-l transition-colors sm:mx-xxl",
                termsAccepted &&
                  "border-reservation-confirmed/30 bg-reservation-confirmed-soft/40",
              )}
            >
              <div className="flex items-start gap-l">
                <Checkbox
                  id="marketplace-terms"
                  className="mt-xxs"
                  checked={termsAccepted}
                  disabled={termsAccepted || isPending}
                  onCheckedChange={(checked) => {
                    if (checked) {
                      onAcceptTerms();
                    }
                  }}
                />
                <div className="min-w-0 space-y-xxs">
                  <Label htmlFor="marketplace-terms" className="text-body-m font-medium">
                    {t("items.marketplaceTermsAccepted.label")}
                  </Label>
                  <p className="text-muted-foreground text-body-m">
                    {t("items.marketplaceTermsAccepted.description")}
                  </p>
                  {termsAcceptedAt && (
                    <p className="text-muted-foreground text-body-s">
                      {t("items.marketplaceTermsAccepted.acceptedAt", {
                        date: format.dateTime(new Date(termsAcceptedAt), { dateStyle: "medium" }),
                      })}
                    </p>
                  )}
                </div>
              </div>
            </li>
          </ul>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
};
