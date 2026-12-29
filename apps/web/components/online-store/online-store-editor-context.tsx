"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import { useTranslations } from "next-intl";

import { useAppForm } from "@/hooks/form/form";

import type { OnlineStoreDevice } from "./online-store.constants";
import type { PendingImageUploads } from "./use-pending-image-uploads";
import {
  type OnlineStoreEditorStore,
  type OnlineStoreFormValues,
  createOnlineStoreFormSchema,
  onlineStoreFormOptions,
} from "./util.online-store-form";

interface UseOnlineStoreFormOptions {
  defaultValues: OnlineStoreFormValues;
  onSubmit: (input: { value: OnlineStoreFormValues }) => Promise<void>;
  /** A save the schema refused, before anything is sent. */
  onSubmitInvalid: () => void;
}

/**
 * The editor's one form over the five sections; typed once here for every
 * consumer, validated in the merchant's language.
 */
export const useOnlineStoreForm = ({
  defaultValues,
  onSubmit,
  onSubmitInvalid,
}: UseOnlineStoreFormOptions) => {
  const tValidation = useTranslations("validation");
  const schema = useMemo(() => createOnlineStoreFormSchema(tValidation), [tValidation]);

  return useAppForm({
    ...onlineStoreFormOptions,
    validators: { onSubmit: schema },
    defaultValues,
    onSubmit,
    onSubmitInvalid,
  });
};

export type OnlineStoreForm = ReturnType<typeof useOnlineStoreForm>;

export interface OnlineStoreEditorContextValue {
  form: OnlineStoreForm;
  uploads: PendingImageUploads;
  /** The last saved values: what the row holds, what a reset goes back to. */
  savedValues: OnlineStoreFormValues;
  store: OnlineStoreEditorStore;
  device: OnlineStoreDevice;
  setDevice: (device: OnlineStoreDevice) => void;
}

const OnlineStoreEditorContext = createContext<OnlineStoreEditorContextValue | null>(null);

export const OnlineStoreEditorProvider = ({
  value,
  children,
}: {
  value: OnlineStoreEditorContextValue;
  children: ReactNode;
}) => (
  <OnlineStoreEditorContext.Provider value={value}>{children}</OnlineStoreEditorContext.Provider>
);

export const useOnlineStoreEditor = (): OnlineStoreEditorContextValue => {
  const context = useContext(OnlineStoreEditorContext);
  if (!context) {
    throw new Error("useOnlineStoreEditor must be used within OnlineStoreEditorProvider");
  }
  return context;
};
