import Link from "next/link";
import { FileQuestion, Home, ArrowLeft } from "lucide-react";
import { Button } from "@louez/ui";
import { getTranslations } from "next-intl/server";

import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";

export const NotFoundContent = async () => {
  const t = await getTranslations("errors");

  return (
    // Louez's own 404 wears Lagon, like the sign-in: its type, its blue, AA buttons (audit AA 2026-11-30).
    <div className="dashboard theme-lagon flex min-h-screen items-center justify-center bg-background p-4">
      <LagonThemeRoot />
      <div className="text-center max-w-md">
        <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-muted">
          <FileQuestion className="h-10 w-10 text-muted-foreground" />
        </div>
        <h1 className="text-4xl font-bold tracking-tight mb-2">404</h1>
        <h2 className="text-xl font-semibold mb-4">{t("notFound")}</h2>
        <p className="text-muted-foreground mb-8">{t("notFoundDescription")}</p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Button variant="outline" render={<Link href="javascript:history.back()" />}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t("goBack")}
          </Button>
          <Button variant="default" render={<Link href="/" />}>
            <Home className="mr-2 h-4 w-4" />
            {t("goHome")}
          </Button>
        </div>
      </div>
    </div>
  );
};
