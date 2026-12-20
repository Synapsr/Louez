"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button, Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { useAuthSession } from "@/hooks/use-auth-session";

/**
 * Inside the Louez app, a Stripe link that had expired comes back to the
 * refresh page, which makes a new one: it opens in a browser session rather
 * than in the WebView, and the app starts one only on a tap. On success the
 * app opens the return page itself; given up, the payment settings show
 * again.
 */
export const NativeAuthSessionRelaunch = ({
  url,
  cancelPath,
}: {
  url: string;
  cancelPath: string;
}) => {
  const t = useTranslations("dashboard.settings.payments.refresh");
  const router = useRouter();
  const startAuthSession = useAuthSession();
  const [opening, setOpening] = useState(false);

  const resume = () => {
    setOpening(true);
    void startAuthSession(url).then((outcome) => {
      if (outcome === "cancelled") router.replace(cancelPath);
      else setOpening(false);
    });
  };

  return (
    <>
      <DashboardBreadcrumbLabel label={t("title")} />
      <div className="flex min-h-[50vh] items-center justify-center">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle className="flex items-center justify-center gap-m">
              <WarningIcon className="h-5 w-5 shrink-0 text-muted-foreground" />
              {t("title")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-xl text-center">
            <p className="text-muted-foreground">{t("resumeDescription")}</p>
            <div className="space-y-m">
              <Button onClick={resume} disabled={opening} className="w-full">
                {t("resume")}
              </Button>
              <Button variant="ghost" render={<Link href={cancelPath} />} className="w-full">
                {t("backToSettings")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
};
