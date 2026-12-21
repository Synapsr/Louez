import { queryOptions } from "@tanstack/react-query";

import {
  NATIVE_APP_BADGE_ENDPOINT,
  type NativeAppBadge,
  nativeAppBadgeSchema,
} from "@/lib/native/app-badge";

const fetchAppBadge = async (): Promise<NativeAppBadge> => {
  const response = await fetch(NATIVE_APP_BADGE_ENDPOINT, { cache: "no-store" });
  if (!response.ok) {
    throw new Error("native_app_badge_unavailable");
  }
  return nativeAppBadgeSchema.parse(await response.json());
};

export const nativeQueries = {
  /** The app icon badge: pending requests over every store of the account. */
  appBadge: () =>
    queryOptions({
      queryKey: ["native", "app-badge"] as const,
      queryFn: fetchAppBadge,
      staleTime: 0,
      // The icon keeps its last count: the next poll tries again.
      retry: false,
    }),
};
