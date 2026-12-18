import { DemoBanner } from "@/components/demo/demo-banner";
import { env } from "@/env";

export const DemoStoreBanner = () => {
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  return <DemoBanner appUrl={appUrl} signupUrl={`${appUrl}/demo/signup?from=storefront`} />;
};
