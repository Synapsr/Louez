import Link from "next/link";
import { FileQuestion, Home, ArrowLeft } from "lucide-react";
import { Button } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { getTranslations } from "next-intl/server";

import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";

export const NotFoundContent = async () => {
  const t = await getTranslations("errors");

  return (
    // Louez's own 404 wears Lagon, like the sign-in: its type, its blue, AA buttons (audit AA 2026-11-30).
    <div className="dashboard theme-lagon flex min-h-screen items-center justify-center bg-background p-xl">
      <LagonThemeRoot />
      <div className="text-center max-w-md">
        {/* Kept at its 80px (40px icon) over the 2xl step (64px): drop the
            two size overrides to follow the IconTile scale. */}
        <IconTile size="2xl" shape="round" tone="muted" className="mx-auto mb-xxl flex size-20">
          <FileQuestion className="size-10" />
        </IconTile>
        <h1 className="text-display-s font-heavy mb-m">404</h1>
        <h2 className="text-body-xl font-heavy mb-xl">{t("notFound")}</h2>
        <p className="text-muted-foreground mb-[calc(var(--space-xxl)*4/3)]">
          {t("notFoundDescription")}
        </p>
        <div className="flex flex-col sm:flex-row gap-l justify-center">
          <Button variant="outline" render={<Link href="javascript:history.back()" />}>
            <ArrowLeft className="mr-m h-4 w-4" />
            {t("goBack")}
          </Button>
          <Button variant="default" render={<Link href="/" />}>
            <Home className="mr-m h-4 w-4" />
            {t("goHome")}
          </Button>
        </div>
      </div>
    </div>
  );
};
