"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useStore } from "@tanstack/react-form";
import { createORPCReactQueryUtils } from "@orpc/react-query";
import { useMutation } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";

import {
  type BrandingInput,
  createBrandingSchema,
  isValidImageUrlClient,
} from "@louez/validations";

import { orpcClientForStore } from "@/lib/orpc/client";
import {
  onboardingAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";

import { useAppForm } from "@/hooks/form/form";
import { useImageUpload } from "@/hooks/use-image-upload";

import { ONBOARDING_DEFAULT_COLOR, resolveDraftColor } from "../_lib/brand-colors";
import { useOnboardingErrorToast } from "../_lib/onboarding-error-toast";
import { useOnboardingPreview } from "../_lib/preview-context";
import { useOnboardingDraft } from "../_lib/use-onboarding-draft";
import { useStepNavigation } from "../_lib/use-step-navigation";
import {
  brandingDraftSchema,
  clearStepDraft,
  readStepDraft,
  writeStepDraft,
} from "../_lib/util.step-draft";

const HEX_COLOR_PATTERN = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const DEFAULT_BRANDING_VALUES: BrandingInput = {
  logoUrl: "",
  primaryColor: ONBOARDING_DEFAULT_COLOR,
  theme: "light",
};

// Values the step sets itself, never kept as the user's own choice.
const PROGRAMMATIC = { dontRunListeners: true };

type BrandingField = keyof BrandingInput;

interface UseBrandingStepParams {
  storeId: string;
  storeSlug: string;
  draftKey: string;
}

export const useBrandingStep = ({ storeId, storeSlug, draftKey }: UseBrandingStepParams) => {
  const { goToNextStep, isNavigating } = useStepNavigation("/onboarding/stripe");
  const tValidation = useTranslations("validation");
  const showError = useOnboardingErrorToast();
  const posthog = usePostHog();
  const { resolvedTheme } = useTheme();
  const { updatePreview } = useOnboardingPreview();

  const brandingSchema = createBrandingSchema(tValidation);

  const { uploadImage, deleteImage, isUploading } = useImageUpload("logo");
  const draftQuery = useOnboardingDraft({ storeId });
  // The store's look as it is now: read after this page opened (a cached one may
  // be outdated), and for this page's store. The draft is read for the session's
  // active store, which another tab may have changed meanwhile.
  const storeLook =
    draftQuery.isSuccess &&
    draftQuery.isFetchedAfterMount &&
    draftQuery.data.store.slug === storeSlug
      ? draftQuery.data
      : null;
  // The same write as the online store editor's look, for this page's store only.
  const updateBrandingMutation = useMutation(
    createORPCReactQueryUtils(
      orpcClientForStore(storeId),
    ).dashboard.onlineStore.updateAppearance.mutationOptions(),
  );

  const selectedLogoFile = useRef<File | null>(null);
  const localPreviewUrl = useRef<string | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);

  const releaseLocalPreview = useCallback(() => {
    if (!localPreviewUrl.current) return;
    URL.revokeObjectURL(localPreviewUrl.current);
    localPreviewUrl.current = null;
    setLogoPreviewUrl(null);
  }, []);

  useEffect(() => releaseLocalPreview, [releaseLocalPreview]);

  // The fields the user set, in this page or before a reload of the tab: the
  // store's saved look and the dashboard theme, which arrive later, leave them.
  const chosenFields = useRef(new Set<BrandingField>());
  // The store's saved logo was taken off, and no other was picked since.
  const isLogoRemoved = useRef(false);
  // The store's saved look reached the form: its logo, or its absence, is known.
  const hasHydratedDraft = useRef(false);

  // Only what the user chose is kept: the rest comes back from the store and the theme.
  const saveLocalDraft = useCallback(
    (values: BrandingInput) => {
      writeStepDraft(draftKey, brandingDraftSchema, {
        primaryColor: chosenFields.current.has("primaryColor") ? values.primaryColor : undefined,
        theme: chosenFields.current.has("theme") ? values.theme : undefined,
        logoRemoved: isLogoRemoved.current || undefined,
      });
    },
    [draftKey],
  );

  const form = useAppForm({
    defaultValues: DEFAULT_BRANDING_VALUES,
    validators: { onSubmit: brandingSchema },
    listeners: {
      onChange: ({ formApi, fieldApi }) => {
        chosenFields.current.add(fieldApi.name);
        saveLocalDraft(formApi.state.values);
      },
    },
    onSubmitMeta: { addLogoLater: false },
    onSubmit: async ({ value, meta }) => {
      let uploadedKey: string | null = null;

      try {
        const previousLogoUrl = storeLook?.branding.logoUrl || "";
        let logoUrl = value.logoUrl && isValidImageUrlClient(value.logoUrl) ? value.logoUrl : "";
        // The logo is sent only as the user set it: a file picked, or the saved
        // one kept or taken off once shown. Leaving it for later, or a store's
        // look that never arrived, sends none: the store's logo, even one saved
        // meanwhile, is never removed from here.
        const pickedFile = meta.addLogoLater ? null : selectedLogoFile.current;
        const setsLogo = pickedFile !== null || (!meta.addLogoLater && hasHydratedDraft.current);

        if (pickedFile) {
          const uploaded = await uploadImage(pickedFile);
          uploadedKey = uploaded.key;
          logoUrl = uploaded.url;
        }

        await updateBrandingMutation.mutateAsync({
          mode: value.theme,
          primaryColor: value.primaryColor,
          ...(setsLogo ? { logoUrl: logoUrl || null } : {}),
        });

        posthog.capture(productAnalyticsEvents.onboardingBrandingSaved, {
          ...onboardingAnalyticsBaseProperties,
          has_logo: Boolean(logoUrl),
          theme: value.theme,
          primary_color: value.primaryColor,
          is_default_primary_color: value.primaryColor === ONBOARDING_DEFAULT_COLOR,
        });

        clearStepDraft(draftKey);
        if (!setsLogo) {
          goToNextStep();
          return;
        }

        selectedLogoFile.current = null;
        releaseLocalPreview();
        form.setFieldValue("logoUrl", logoUrl, PROGRAMMATIC);

        if (previousLogoUrl && previousLogoUrl !== logoUrl) {
          void deleteImage(previousLogoUrl).catch(() => undefined);
        }

        goToNextStep();
      } catch (error) {
        if (uploadedKey) {
          void deleteImage(uploadedKey).catch(() => undefined);
        }
        showError(error);
      }
    },
  });

  const hasAppliedUserTheme = useRef(false);
  const hasReadLocalDraft = useRef(false);

  // Choices made before a reload of the tab come back first, after the first
  // render, which the server rendered without the tab's storage.
  useEffect(() => {
    if (hasReadLocalDraft.current) return;
    hasReadLocalDraft.current = true;

    const draft = readStepDraft(draftKey, brandingDraftSchema);
    if (draft?.primaryColor) {
      form.setFieldValue("primaryColor", draft.primaryColor, PROGRAMMATIC);
      chosenFields.current.add("primaryColor");
    }
    if (draft?.theme) {
      form.setFieldValue("theme", draft.theme, PROGRAMMATIC);
      chosenFields.current.add("theme");
    }
    isLogoRemoved.current = draft?.logoRemoved === true;
  }, [draftKey, form]);

  useEffect(() => {
    if (hasAppliedUserTheme.current || !resolvedTheme) return;
    hasAppliedUserTheme.current = true;
    if (chosenFields.current.has("theme")) return;

    form.setFieldValue("theme", resolvedTheme === "dark" ? "dark" : "light", PROGRAMMATIC);
  }, [form, resolvedTheme]);

  useEffect(() => {
    if (hasHydratedDraft.current) return;

    const draft = storeLook?.branding;
    if (!draft) return;

    const logoUrl =
      !isLogoRemoved.current && draft.logoUrl && isValidImageUrlClient(draft.logoUrl)
        ? draft.logoUrl
        : "";

    form.setFieldValue("logoUrl", logoUrl, PROGRAMMATIC);
    if (!chosenFields.current.has("primaryColor")) {
      form.setFieldValue("primaryColor", resolveDraftColor(draft.primaryColor), PROGRAMMATIC);
    }
    // The store draft has a database-level light default before this step is
    // completed, so it must not override the user's resolved dashboard theme.

    hasHydratedDraft.current = true;
  }, [storeLook, form]);

  // Keep the live preview in sync with the store draft and the form values
  useEffect(() => {
    const store = draftQuery.data?.store;
    if (!store) return;

    updatePreview({ storeName: store.name || "", slug: store.slug || "" });
  }, [draftQuery.data, updatePreview]);

  const brandingValues = useStore(form.store, (s) => s.values);

  useEffect(() => {
    updatePreview({
      logoUrl: logoPreviewUrl || brandingValues.logoUrl || null,
      theme: brandingValues.theme === "dark" ? "dark" : "light",
      ...(HEX_COLOR_PATTERN.test(brandingValues.primaryColor)
        ? { primaryColor: brandingValues.primaryColor }
        : {}),
    });
  }, [
    brandingValues.logoUrl,
    brandingValues.primaryColor,
    brandingValues.theme,
    logoPreviewUrl,
    updatePreview,
  ]);

  const handleLogoSelected = useCallback(
    (file: File) => {
      releaseLocalPreview();
      const previewUrl = URL.createObjectURL(file);
      localPreviewUrl.current = previewUrl;
      setLogoPreviewUrl(previewUrl);
      selectedLogoFile.current = file;
      // The picked file does not outlive a reload: the store's logo may come back then.
      isLogoRemoved.current = false;
      saveLocalDraft(form.state.values);
    },
    [form, releaseLocalPreview, saveLocalDraft],
  );

  // The logo can wait, only once the store is known to have none and none is picked.
  const canAddLogoLater =
    storeLook !== null && !storeLook.branding.logoUrl && !logoPreviewUrl && !brandingValues.logoUrl;

  const addLogoLater = useCallback(() => {
    void form.handleSubmit({ addLogoLater: true });
  }, [form]);

  const handleLogoRemove = useCallback(() => {
    selectedLogoFile.current = null;
    releaseLocalPreview();
    isLogoRemoved.current = Boolean(storeLook?.branding.logoUrl);
    // Runs the listener, which keeps the removal.
    form.setFieldValue("logoUrl", "");
  }, [form, releaseLocalPreview, storeLook]);

  const isSubmitting = useStore(form.store, (state) => state.isSubmitting);

  return {
    form,
    logoPreviewUrl,
    handleLogoSelected,
    handleLogoRemove,
    canAddLogoLater,
    addLogoLater,
    isUploading,
    isNavigating,
    isBusy: isSubmitting || updateBrandingMutation.isPending || isUploading || isNavigating,
  };
};
