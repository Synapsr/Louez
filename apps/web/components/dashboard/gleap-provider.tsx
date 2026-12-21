"use client";

import { useEffect } from "react";
import Gleap from "gleap";
import { usePublicEnv } from "@/components/shared/public-env-provider";
import { useNativeApp } from "@/hooks/use-native-app";
import { onGleapStarted } from "@/lib/gleap-identity";
import { restrictGleapInNativeApp } from "@/lib/gleap-privacy";

interface GleapProviderProps {
  children: React.ReactNode;
  user?: {
    id: string;
    email: string;
    name?: string | null;
  };
  store?: {
    id: string;
    name: string;
  };
}

export function GleapProvider({ children, user, store }: GleapProviderProps) {
  const { NEXT_PUBLIC_GLEAP_API_KEY: gleapApiKey } = usePublicEnv();
  const { isNativeApp } = useNativeApp();

  useEffect(() => {
    if (gleapApiKey) {
      Gleap.initialize(gleapApiKey);
      onGleapStarted(() => Gleap.clearIdentity());
      // No replay content, network log, console log or page trail in the app.
      if (isNativeApp) restrictGleapInNativeApp(Gleap);
      Gleap.showFeedbackButton(false);

      if (user) {
        Gleap.identify(user.id, {
          email: user.email,
          name: user.name || undefined,
          companyId: store?.id,
          companyName: store?.name,
          customData: {
            storeId: store?.id,
            storeName: store?.name,
            emailVerified: true,
          },
        });
      }
    }
  }, [gleapApiKey, isNativeApp, user, store]);

  return <>{children}</>;
}
