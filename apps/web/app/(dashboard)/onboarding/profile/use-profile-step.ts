"use client";

import { useCallback, useEffect, useRef } from "react";

import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";

import {
  type BusinessType,
  type FleetSize,
  type ProductCategory,
  createProfileSchema,
} from "@louez/validations";

import { useAppForm } from "@/hooks/form/form";
import { useImageUpload } from "@/hooks/use-image-upload";
import { accountMutations } from "@/lib/queries/account.queries";

import { useOnboardingErrorToast } from "../_lib/onboarding-error-toast";
import { useOnboardingPreview } from "../_lib/preview-context";
import { useStepNavigation } from "../_lib/use-step-navigation";
import {
  clearStepDraft,
  profileDraftSchema,
  readStepDraft,
  writeStepDraft,
} from "../_lib/util.step-draft";

interface ProfileFormValues {
  name: string;
  businessType: BusinessType | null;
  productCategory: ProductCategory | null;
  fleetSize: FleetSize | null;
  // Local object URL for a new photo, null when removed, initialImage when untouched.
  image: string | null;
}

interface UseProfileStepParams {
  initialName: string;
  initialImage: string | null;
  initialBusinessType: BusinessType | null;
  initialProductCategory: ProductCategory | null;
  initialFleetSize: FleetSize | null;
  draftKey: string;
}

export const useProfileStep = ({
  initialName,
  initialImage,
  initialBusinessType,
  initialProductCategory,
  initialFleetSize,
  draftKey,
}: UseProfileStepParams) => {
  const { goToNextStep, isNavigating } = useStepNavigation("/onboarding");
  const tValidation = useTranslations("validation");
  const showError = useOnboardingErrorToast();
  const { updatePreview } = useOnboardingPreview();
  const { uploadImage, deleteImage, isUploading } = useImageUpload("avatar");
  const selectedImageFile = useRef<File | null>(null);
  const localPreviewUrl = useRef<string | null>(null);

  const releaseLocalPreview = useCallback(() => {
    if (!localPreviewUrl.current) return;
    URL.revokeObjectURL(localPreviewUrl.current);
    localPreviewUrl.current = null;
  }, []);

  useEffect(() => releaseLocalPreview, [releaseLocalPreview]);

  const profileSchema = createProfileSchema(tValidation).extend({
    image: z.string().nullable(),
  });

  const { mutateAsync: updateProfile } = useMutation(accountMutations.updateProfile());
  const mutation = useMutation({
    mutationFn: async (value: ProfileFormValues) => {
      let uploadedKey: string | null = null;

      try {
        // undefined keeps the current photo, null removes it, a key sets the upload.
        let imageKey: string | null | undefined = value.image === initialImage ? undefined : null;

        if (selectedImageFile.current) {
          const uploaded = await uploadImage(selectedImageFile.current);
          uploadedKey = uploaded.key;
          imageKey = uploaded.key;
        }

        // The onSubmit validator already rejects a missing status (ADR 010);
        // this only narrows the nullable form value for the procedure.
        if (value.businessType === null) {
          throw new Error("errors.invalidData");
        }

        await updateProfile({
          name: value.name,
          businessType: value.businessType,
          productCategory: value.productCategory,
          fleetSize: value.fleetSize,
          imageKey,
        });

        if (initialImage && imageKey !== undefined) {
          void deleteImage(initialImage).catch(() => undefined);
        }

        selectedImageFile.current = null;
        releaseLocalPreview();
      } catch (error) {
        if (uploadedKey) {
          void deleteImage(uploadedKey).catch(() => undefined);
        }
        throw error;
      }
    },
  });

  const form = useAppForm({
    defaultValues: {
      name: initialName,
      businessType: initialBusinessType as BusinessType | null,
      productCategory: initialProductCategory as ProductCategory | null,
      fleetSize: initialFleetSize as FleetSize | null,
      image: initialImage,
    } as ProfileFormValues,
    validationLogic: revalidateLogic({
      mode: "submit",
      modeAfterSubmission: "change",
    }),
    validators: { onSubmit: profileSchema },
    // Only what the user changes is kept: the saved answers come back from the server.
    listeners: {
      onChange: ({ formApi }) => writeStepDraft(draftKey, profileDraftSchema, formApi.state.values),
    },
    onSubmit: async ({ value }) => {
      try {
        await mutation.mutateAsync(value);
        clearStepDraft(draftKey);
        goToNextStep();
      } catch (error) {
        showError(error);
      }
    },
  });

  // After the first render, which the server rendered without the tab's storage.
  const hasRestoredDraft = useRef(false);

  useEffect(() => {
    if (hasRestoredDraft.current) return;
    hasRestoredDraft.current = true;

    const draft = readStepDraft(draftKey, profileDraftSchema);
    if (!draft) return;

    const restore = { dontRunListeners: true };
    if (draft.name !== undefined) form.setFieldValue("name", draft.name, restore);
    if (draft.businessType !== undefined) {
      form.setFieldValue("businessType", draft.businessType, restore);
    }
    if (draft.productCategory !== undefined) {
      form.setFieldValue("productCategory", draft.productCategory, restore);
    }
    if (draft.fleetSize !== undefined) form.setFieldValue("fleetSize", draft.fleetSize, restore);
  }, [draftKey, form]);

  const formValues = useStore(form.store, (s) => s.values);

  useEffect(() => {
    updatePreview({ userName: formValues.name, userImage: formValues.image });
  }, [formValues.name, formValues.image, updatePreview]);

  const handleImageSelected = useCallback(
    (file: File) => {
      releaseLocalPreview();
      const previewUrl = URL.createObjectURL(file);
      localPreviewUrl.current = previewUrl;
      selectedImageFile.current = file;
      form.setFieldValue("image", previewUrl);
    },
    [form, releaseLocalPreview],
  );

  const handleImageRemove = useCallback(() => {
    selectedImageFile.current = null;
    releaseLocalPreview();
    form.setFieldValue("image", null);
  }, [form, releaseLocalPreview]);

  return {
    form,
    handleImageSelected,
    handleImageRemove,
    isUploading,
    isNavigating,
  };
};
