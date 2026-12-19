"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, EyeOff, Globe, Lock, Package, TriangleAlert, User } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CustomerFieldAppliesTo } from "@louez/types";
import { Badge } from "@louez/ui";

import { customerFieldTargetOptions } from "./customer-fields.queries";
import type { CustomerFormItemFlags } from "./util.customer-form-builder";

/** The names of the targets, the first two then "+n". */
const useTargetSummary = (targets: CustomerFormItemFlags["targets"]): string | null => {
  const { data } = useQuery({ ...customerFieldTargetOptions(), enabled: targets.length > 0 });
  if (targets.length === 0 || !data) return null;
  const names = new Map<string, string>([
    ...data.categories.map((category) => [`category:${category.id}`, category.name] as const),
    ...data.products.map((product) => [`product:${product.id}`, product.name] as const),
  ]);
  const labels = targets.flatMap((target) => names.get(`${target.type}:${target.id}`) ?? []);
  if (labels.length === 0) return null;
  return labels.length > 2
    ? `${labels.slice(0, 2).join(", ")} +${labels.length - 2}`
    : labels.join(", ");
};

interface CustomerFieldBadgesProps {
  flags: CustomerFormItemFlags | null;
  /** Who gets it, on « Fiche client »: « Pro » or « Particulier » when not everyone. */
  appliesTo?: CustomerFieldAppliesTo;
}

/**
 * Under an item, only what changes how it behaves: for businesses or people
 * only, hidden, required by the team, sensitive, asked online, the products
 * it is limited to, or limited to no product at all. Nothing for a plain field.
 */
export const CustomerFieldBadges = ({ flags, appliesTo = "all" }: CustomerFieldBadgesProps) => {
  const t = useTranslations("dashboard.settings.customerFields.badges");
  const targetSummary = useTargetSummary(flags?.targets ?? []);
  // A hidden item only says so: nothing else applies to it.
  const audience = flags?.hidden || appliesTo === "all" ? null : appliesTo;
  const audienceBadge = audience && (
    <Badge variant="secondary">
      {audience === "business" ? <Building2 aria-hidden /> : <User aria-hidden />}
      {t(audience)}
    </Badge>
  );
  if (!flags) {
    return audienceBadge ? (
      <div className="flex min-w-0 flex-wrap items-center gap-xs">{audienceBadge}</div>
    ) : null;
  }
  const { hidden, required, sensitive, collectMode, noTarget } = flags;
  if (
    !audience &&
    !hidden &&
    !required &&
    !sensitive &&
    collectMode === "never" &&
    !noTarget &&
    !targetSummary
  ) {
    return null;
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-xs">
      {audienceBadge}
      {hidden && (
        <Badge variant="secondary">
          <EyeOff aria-hidden />
          {t("hidden")}
        </Badge>
      )}
      {required && <Badge variant="secondary">{t("required")}</Badge>}
      {collectMode !== "never" && (
        <Badge variant="info">
          <Globe aria-hidden />
          {t(`online.${collectMode}`)}
        </Badge>
      )}
      {sensitive && (
        <Badge variant="secondary">
          <Lock aria-hidden />
          {t("sensitive")}
        </Badge>
      )}
      {/* Limited to some products: which ones, so it reads from the form. */}
      {targetSummary && (
        <Badge variant="secondary" className="max-w-full">
          <Package aria-hidden />
          <span className="truncate">{targetSummary}</span>
        </Badge>
      )}
      {noTarget && (
        <Badge variant="warning">
          <TriangleAlert aria-hidden />
          {t("noTarget")}
        </Badge>
      )}
    </div>
  );
};
