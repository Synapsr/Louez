"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import type { AiDataFeature } from "@louez/api/contracts/ai-data-consent";
import { toastManager } from "@louez/ui";

import { accountMutations } from "@/lib/queries/account.queries";

import { AiDataConsentDialog } from "./ai-data-consent-dialog";
import { aiDataConsentNeeded, type AiDataConsentState } from "./util.ai-data-consent";

interface AiDataConsentValue {
  /** The Louez app asks for the consent; a browser never does. */
  required: boolean;
  features: AiDataConsentState;
  /** The feature waits for the user's consent. */
  needs: (feature: AiDataFeature) => boolean;
  /** Asks in a dialog when the consent is missing; true once it is given. */
  request: (feature: AiDataFeature) => Promise<boolean>;
  /** Records the user's answer: true once saved. */
  decide: (feature: AiDataFeature, granted: boolean) => Promise<boolean>;
  saving: boolean;
}

/** Outside the dashboard nothing asks: the server still refuses the app without a consent. */
const NOT_ASKED: AiDataConsentValue = {
  required: false,
  features: {},
  needs: () => false,
  request: async () => true,
  decide: async () => false,
  saving: false,
};

const AiDataConsentContext = createContext<AiDataConsentValue>(NOT_ASKED);

/**
 * The user's consent to send a feature's data to an AI provider (the
 * assistant, the photo enhancement), asked by the Louez app before the first
 * use (Apple's guideline 5.1.2(i)) and kept on the account. In a browser
 * nothing is asked. The chat asks in place (`AiDataConsentCard`); an action
 * asks through `request`, which opens the dialog.
 */
export const AiDataConsentProvider = ({
  required,
  initialFeatures,
  children,
}: {
  required: boolean;
  initialFeatures: AiDataConsentState;
  children: ReactNode;
}) => {
  const t = useTranslations("dashboard.aiDataConsent");
  const [features, setFeatures] = useState(initialFeatures);
  const [asking, setAsking] = useState<AiDataFeature | null>(null);
  const answerRef = useRef<((agreed: boolean) => void) | null>(null);
  const { mutateAsync, isPending } = useMutation(accountMutations.setAiDataConsent());

  const needs = useCallback(
    (feature: AiDataFeature) => aiDataConsentNeeded(required, features, feature),
    [required, features],
  );

  const decide = useCallback(
    async (feature: AiDataFeature, granted: boolean) => {
      const state = features[feature];
      if (!state) return false;
      try {
        await mutateAsync({ feature, provider: state.provider, granted });
      } catch {
        toastManager.add({ title: t("error"), type: "error" });
        return false;
      }
      setFeatures((current) => ({ ...current, [feature]: { ...state, granted } }));
      return true;
    },
    [features, mutateAsync, t],
  );

  const request = useCallback(
    (feature: AiDataFeature) => {
      if (!needs(feature)) return Promise.resolve(true);
      // A question still open is answered « not now ».
      answerRef.current?.(false);
      setAsking(feature);
      return new Promise<boolean>((resolve) => {
        answerRef.current = resolve;
      });
    },
    [needs],
  );

  const answer = useCallback(
    async (agreed: boolean) => {
      if (!asking) return;
      // A consent that could not be saved keeps the dialog: the toast says why.
      if (agreed && !(await decide(asking, true))) return;
      setAsking(null);
      answerRef.current?.(agreed);
      answerRef.current = null;
    },
    [asking, decide],
  );

  const value = useMemo(
    () => ({ required, features, needs, request, decide, saving: isPending }),
    [required, features, needs, request, decide, isPending],
  );
  const askedProvider = asking ? features[asking]?.provider : undefined;

  return (
    <AiDataConsentContext.Provider value={value}>
      {children}
      {asking && askedProvider ? (
        <AiDataConsentDialog
          feature={asking}
          provider={askedProvider}
          pending={isPending}
          onAgree={() => void answer(true)}
          onDecline={() => void answer(false)}
        />
      ) : null}
    </AiDataConsentContext.Provider>
  );
};

export const useAiDataConsent = () => useContext(AiDataConsentContext);
