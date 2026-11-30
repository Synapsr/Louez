"use client";

import { log } from "evlog/next/client";
import { Bell, BellOff, Copy, Mail, Phone, Tag, User } from "lucide-react";
import { useTranslations } from "next-intl";

import type { Partner } from "@louez/api/contracts/partners";
import { Button, Card, toastManager } from "@louez/ui";
import { cn } from "@louez/utils";

interface PartnerTermsCardProps {
  partner: Partner;
  /** The partner's rule, worded: « 10 % de la location ». */
  rule: string;
  /** Only a person who manages partners edits them. */
  canManage: boolean;
  onEdit: () => void;
  className?: string;
}

/**
 * What the store agreed with the partner and how to reach it: its commission
 * first with « Modifier » as a link beside it, the perk its customers get,
 * whether it is told by e-mail, its contact (the e-mail copies in one click).
 */
export const PartnerTermsCard = ({
  partner,
  rule,
  canManage,
  onEdit,
  className,
}: PartnerTermsCardProps) => {
  const t = useTranslations("dashboard.partners");
  const tCommon = useTranslations("common");
  const tShare = useTranslations("dashboard.visibility.share");

  const copyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      toastManager.add({ title: tShare("copied"), type: "success" });
    } catch (error) {
      log.warn({ action: "partner_email_copy_failed", error: String(error) });
    }
  };
  const { contact } = partner;
  const contactLines = [
    contact.name && { icon: User, value: contact.name, copyable: false },
    contact.email && { icon: Mail, value: contact.email, copyable: true },
    contact.phone && { icon: Phone, value: contact.phone, copyable: false },
  ].filter((line): line is { icon: typeof User; value: string; copyable: boolean } =>
    Boolean(line),
  );

  return (
    <Card className={cn("gap-0 p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-muted-foreground text-sm">{t("form.commission")}</p>
          <p className="mt-0.5 text-xl leading-snug font-bold tracking-tight">{rule}</p>
        </div>
        <Button
          className="-my-1 h-auto shrink-0 px-0 py-1"
          disabled={!canManage}
          onClick={onEdit}
          size="sm"
          variant="link"
        >
          {t("menu.edit")}
        </Button>
      </div>

      {partner.perk && (
        <p className="mt-2 flex items-center gap-1.5 text-sm">
          <Tag aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
          <span className="first-letter:uppercase">
            {t("perkLine", { code: partner.perk.code })}
          </span>
        </p>
      )}

      <div className="mt-4 space-y-2 border-t pt-4 text-sm">
        <p className="flex items-start gap-2">
          {partner.notified ? (
            <Bell aria-hidden className="text-success mt-0.5 size-3.5 shrink-0" />
          ) : (
            <BellOff aria-hidden className="text-muted-foreground mt-0.5 size-3.5 shrink-0" />
          )}
          <span className={cn(!partner.notified && "text-muted-foreground")}>
            {partner.notified ? t("notified.yes") : t("notified.no")}
          </span>
        </p>
        {contactLines.map(({ icon: Icon, value, copyable }) => (
          <div key={value} className="group/line flex min-w-0 items-center gap-2">
            <Icon aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{value}</span>
            {copyable && (
              <Button
                aria-label={tCommon("copy")}
                className="text-muted-foreground hover:text-foreground -my-1 -mr-1.5 size-7 shrink-0"
                onClick={() => void copyEmail(value)}
                size="icon-sm"
                title={tCommon("copy")}
                variant="ghost"
              >
                <Copy className="size-3.5" />
              </Button>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
};
