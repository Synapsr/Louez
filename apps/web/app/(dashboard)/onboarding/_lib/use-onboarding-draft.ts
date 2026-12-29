"use client";

import { useQuery } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/react";

// The draft changes as the user moves back and forth between steps, so always
// refetch on mount instead of trusting the cache. A step that knows its store
// keeps that store's draft apart: another store's answer is never shown for it.
export function useOnboardingDraft({
  enabled = true,
  storeId,
}: { enabled?: boolean; storeId?: string } = {}) {
  const { queryKey } = orpc.dashboard.onboarding.getDraft.queryOptions({ input: {} });
  return useQuery({
    ...orpc.dashboard.onboarding.getDraft.queryOptions({
      input: {},
      queryKey: storeId ? [...queryKey, { storeId }] : queryKey,
    }),
    retry: false,
    enabled,
    staleTime: 0,
    refetchOnMount: "always",
  });
}
