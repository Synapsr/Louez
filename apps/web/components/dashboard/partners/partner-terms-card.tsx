"use client";

import { log } from "evlog/next/client";
import { Bell, BellOff, Copy, Mail, Phone, Tag, User } from "lucide-react";
import { useTranslations } from "next-intl";

import type { Partner } from "@louez/api/contracts/partners";
import { Button, Card, toastManager } from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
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

  const { copy: copyEmail } = useCopyToClipboard({
    onCopy: () => toastManager.add({ title: tShare("copied"), type: "success" }),
    onError: (error) => log.warn({ action: "partner_email_copy_failed", error: String(error) }),
  });
  const { contact } = partner;
  const contactLines = [
    contact.name && { icon: User, value: contact.name, copyable: false },
    contact.email && { icon: Mail, value: contact.email, copyable: true },
    contact.phone && { icon: Phone, value: contact.phone, copyable: false },
  ].filter((line): line is { icon: typeof User; value: string; copyable: boolean } =>
    Boolean(line),
  );

  return (
    <Card className={cn("gap-zero p-xl sm:p-xxl", className)}>
      <div className="flex items-start justify-between gap-m">
        <div className="min-w-0">
          <p className="text-muted-foreground text-body-m">{t("form.commission")}</p>
          <p className="mt-xxs text-body-xl font-heavy">{rule}</p>
        </div>
        <Button
          className="-my-xs h-auto shrink-0 px-zero py-xs"
          disabled={!canManage}
          onClick={onEdit}
          size="sm"
          variant="link"
        >
          {t("menu.edit")}
        </Button>
      </div>

      {partner.perk && (
        <p className="mt-m flex items-center gap-s text-body-m">
          <Tag aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
          <span className="first-letter:uppercase">
            {t("perkLine", { code: partner.perk.code })}
          </span>
        </p>
      )}

      <div className="mt-xl space-y-m edge-t-s pt-xl text-body-m">
        <p className="flex items-start gap-m">
          {partner.notified ? (
            <Bell aria-hidden className="text-success mt-xxs size-3.5 shrink-0" />
          ) : (
            <BellOff aria-hidden className="text-muted-foreground mt-xxs size-3.5 shrink-0" />
          )}
          <span className={cn(!partner.notified && "text-muted-foreground")}>
            {partner.notified ? t("notified.yes") : t("notified.no")}
          </span>
        </p>
        {contactLines.map(({ icon: Icon, value, copyable }) => (
          <div key={value} className="group/line flex min-w-0 items-center gap-m">
            <Icon aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{value}</span>
            {copyable && (
              <Button
                aria-label={tCommon("copy")}
                className="text-muted-foreground hover:text-foreground -my-xs -mr-s size-7 shrink-0"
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
