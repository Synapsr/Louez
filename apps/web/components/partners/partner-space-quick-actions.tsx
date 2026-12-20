"use client";

import { useState } from "react";

import { Link2, QrCode } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { PartnerSpacePosterDialog, type PartnerPosterProps } from "./partner-space-poster-dialog";
import { useCopyPartnerLink } from "./use-copy-partner-link";

/**
 * The partner's link at hand in the banner, without scrolling: copied in one
 * click, or its QR poster in one more.
 */
export const PartnerSpaceQuickActions = (props: PartnerPosterProps) => {
  const t = useTranslations("partnerSpace.quick");
  const [posterOpen, setPosterOpen] = useState(false);
  const copy = useCopyPartnerLink(props.link);

  return (
    <div className="mt-xxl flex flex-wrap items-center gap-m">
      {/* Frosted pills on the store's photo or colour (40px, as before). */}
      <Button
        variant="overlay"
        size="lg"
        className="gap-m corner-full px-xl text-body-m font-heavy"
        onClick={() => void copy()}
      >
        <Link2 aria-hidden />
        {t("copy")}
      </Button>
      <Button
        variant="overlay"
        size="icon-lg"
        className="size-10 corner-full"
        onClick={() => setPosterOpen(true)}
        aria-label={t("poster")}
        title={t("poster")}
      >
        <QrCode className="size-5" aria-hidden />
      </Button>
      <PartnerSpacePosterDialog {...props} open={posterOpen} onOpenChange={setPosterOpen} />
    </div>
  );
};
