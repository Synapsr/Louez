"use client";

import { createContext, useCallback, useMemo, useRef, useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { log } from "evlog/next/client";
import { useTranslations } from "next-intl";

import { toastManager } from "@louez/ui";

import { accountMutations } from "@/lib/queries/account.queries";
import { getUnseenAnnouncementIds, type WhatsNewProgress } from "@/lib/whats-new.progress";

export type WhatsNewContextValue = {
  dismissFeature: (featureId: string) => void;
  isFeatureDismissed: (featureId: string) => boolean;
  markSeen: (announcementIds: string[]) => void;
  /** Announcements the user has never been shown, newest first. */
  unseenIds: string[];
};

export const WhatsNewContext = createContext<WhatsNewContextValue | null>(null);

/**
 * Holds the current user's What's New reading state for the whole dashboard:
 * the sidebar counter, the changelog cards and every contextual
 * `NewFeatureBadge` read from here. Writes land in the UI first and are
 * persisted in the background — a read marker is not worth blocking on. A
 * failed "seen" write puts the entries back to unread at once and says so,
 * rather than showing them read until the next load brings them back.
 */
export const WhatsNewProvider = ({
  children,
  initialProgress,
}: {
  children: React.ReactNode;
  initialProgress: WhatsNewProgress;
}) => {
  const [progress, setProgress] = useState(initialProgress);
  // Mirrors the state so the two callbacks below can stay referentially stable
  // while still deduplicating against what was written a moment earlier: the
  // changelog marks everything read from an effect, which must not fire a
  // second write when React re-runs it.
  const progressRef = useRef(initialProgress);
  const tErrors = useTranslations("errors");
  // `mutateAsync` keeps its identity, and each write tells its own caller how it ended.
  const { mutateAsync: persistSeen } = useMutation(accountMutations.markWhatsNewSeen());
  const { mutateAsync: persistDismissed } = useMutation(accountMutations.dismissWhatsNewFeature());

  const commit = useCallback((next: WhatsNewProgress) => {
    progressRef.current = next;
    setProgress(next);
  }, []);

  const markSeen = useCallback(
    (announcementIds: string[]) => {
      const seen = new Set(progressRef.current.seenIds);
      const missing = announcementIds.filter((id) => !seen.has(id));
      if (missing.length === 0) return;

      commit({
        ...progressRef.current,
        seenIds: [...progressRef.current.seenIds, ...missing],
      });

      persistSeen({ announcementIds: missing }).catch((error: unknown) => {
        log.warn({ action: "whats_new_mark_seen_failed", error: String(error) });
        // Only the entries this write marked go back to unread: another write
        // may have landed meanwhile.
        const failed = new Set(missing);
        commit({
          ...progressRef.current,
          seenIds: progressRef.current.seenIds.filter((id) => !failed.has(id)),
        });
        toastManager.add({ title: tErrors("generic"), type: "error" });
      });
    },
    [commit, persistSeen, tErrors],
  );

  const dismissFeature = useCallback(
    (featureId: string) => {
      if (progressRef.current.dismissedFeatureIds.includes(featureId)) return;

      commit({
        ...progressRef.current,
        dismissedFeatureIds: [...progressRef.current.dismissedFeatureIds, featureId],
      });

      persistDismissed({ featureId }).catch((error: unknown) => {
        log.warn({ action: "whats_new_dismiss_feature_failed", error: String(error) });
      });
    },
    [commit, persistDismissed],
  );

  const value = useMemo<WhatsNewContextValue>(
    () => ({
      dismissFeature,
      isFeatureDismissed: (featureId) => progress.dismissedFeatureIds.includes(featureId),
      markSeen,
      unseenIds: getUnseenAnnouncementIds(progress.seenIds),
    }),
    [dismissFeature, markSeen, progress],
  );

  return <WhatsNewContext.Provider value={value}>{children}</WhatsNewContext.Provider>;
};
