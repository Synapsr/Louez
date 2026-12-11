import { getTranslations } from "next-intl/server";

import { Button } from "@louez/ui";

import { env } from "@/env";

/**
 * The storefront's bar in a demo store (lib/demo), the dashboard's own bar in
 * the store's frame: it is a demonstration and the payment is simulated, on to
 * the rental side (the visitor's last booking, app/demo/rental-side), or to
 * the sign-up. Both links lead to the dashboard host, where the demo lives.
 */
export const DemoStoreBanner = async () => {
  const t = await getTranslations("demo.storefrontBanner");
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  return (
    <div
      data-slot="demo-store-banner"
      role="region"
      aria-label={t("short")}
      className="flex h-10 items-center gap-l edge-b-s border-inverse-foreground/10 bg-inverse px-l text-inverse-foreground sm:px-xl"
    >
      <p className="min-w-0 flex-1 truncate text-body-m text-inverse-foreground/75">
        <span className="sm:hidden">{t("short")}</span>
        <span className="hidden sm:inline">{t("line")}</span>
      </p>
      <a
        href={`${appUrl}/demo/rental-side`}
        className="hidden shrink-0 text-body-m text-inverse-foreground/75 transition-colors hover:text-inverse-foreground md:inline"
      >
        {t("dashboard")}
      </a>
      <Button
        variant="inverse"
        size="xs"
        className="px-l text-body-m"
        render={<a href={`${appUrl}/demo/signup?from=storefront`} />}
      >
        <span className="sm:hidden">{t("signupShort")}</span>
        <span className="hidden sm:inline">{t("signup")}</span>
      </Button>
    </div>
  );
};
