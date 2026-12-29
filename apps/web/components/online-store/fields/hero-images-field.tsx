"use client";

import { useControlsDisabled } from "@louez/ui";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { Button, Label, Spinner, toastManager } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { ImageIcon, PlusIcon } from "@louez/ui/icons";
import { X } from "lucide-react";

import { ImageUploadValidationError } from "@/hooks/use-image-upload";
import { IMAGE_UPLOAD_MIME_TYPES } from "@/lib/uploads/image-upload";

import type { PendingImageUploads } from "../use-pending-image-uploads";
import { MAX_HERO_IMAGES } from "../util.online-store-form";

const INPUT_ID = "hero-images-upload";
const LABEL_ID = `${INPUT_ID}-label`;
const ERROR_ID = `${INPUT_ID}-error`;

interface HeroImagesFieldProps {
  value: string[];
  /** The saved images: never deleted from storage before the form is saved. */
  savedValue: string[];
  uploads: PendingImageUploads;
  onChange: (next: string[]) => void;
  /** The form's error for the photos, already translated. */
  error?: string;
}

/**
 * Up to five photos as a grid of tiles; the first one is the one the page
 * loads first. An error marks the whole group, whose first control takes
 * the focus when the save sends the merchant here.
 */
export const HeroImagesField = ({
  value,
  savedValue,
  uploads,
  onChange,
  error,
}: HeroImagesFieldProps) => {
  const controlsDisabled = useControlsDisabled();
  const t = useTranslations("dashboard.settings.appearanceSettings");
  const tHome = useTranslations("dashboard.onlineStore.home");
  const tErrors = useTranslations("errors");
  const [isUploading, setIsUploading] = useState(false);
  const canAdd = value.length < MAX_HERO_IMAGES && !isUploading;

  const handleFiles = async (fileList: FileList | null) => {
    const files = [...(fileList ?? [])].slice(0, MAX_HERO_IMAGES - value.length);
    if (files.length === 0) return;

    setIsUploading(true);
    const results = await Promise.all(
      files.map((file) =>
        uploads.upload("hero", file).catch((error: unknown) => {
          toastManager.add({
            title:
              error instanceof ImageUploadValidationError
                ? error.issue === "tooLarge"
                  ? t("fileTooLarge")
                  : t("fileNotImage")
                : tErrors("generic"),
            type: "error",
          });
          return null;
        }),
      ),
    );
    setIsUploading(false);

    const urls = results.filter((url): url is string => url !== null);
    if (urls.length > 0) onChange([...value, ...urls]);
  };

  const remove = (image: string) => {
    if (!savedValue.includes(image)) uploads.discard(image);
    onChange(value.filter((current) => current !== image));
  };

  const input = (
    <input
      id={INPUT_ID}
      type="file"
      accept={IMAGE_UPLOAD_MIME_TYPES.join(",")}
      multiple
      className="sr-only"
      disabled={controlsDisabled || !canAdd}
      onChange={(event) => {
        void handleFiles(event.target.files);
        event.target.value = "";
      }}
    />
  );

  return (
    <div
      role="group"
      aria-labelledby={LABEL_ID}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? ERROR_ID : undefined}
      className="flex flex-col gap-m"
    >
      <div className="flex items-center justify-between gap-l">
        <Label id={LABEL_ID} htmlFor={INPUT_ID} data-error={error ? true : undefined}>
          {tHome("photos")}
        </Label>
        <span className="text-muted-foreground text-body-s tabular-nums">
          {value.length}/{MAX_HERO_IMAGES}
        </span>
      </div>

      {value.length === 0 && !isUploading ? (
        <label
          htmlFor={INPUT_ID}
          className="relative flex h-24 cursor-pointer flex-col items-center justify-center gap-s corner-m edge-s border-dashed transition-colors hover:border-foreground/30 hover:bg-muted/40"
        >
          <ImageIcon aria-hidden className="size-5 text-muted-foreground" />
          <span className="font-medium text-body-m">{t("addHeroImages")}</span>
          {input}
        </label>
      ) : (
        <div className="grid grid-cols-3 gap-m">
          {value.map((image, index) => (
            <div key={image} className="group relative aspect-4/3 overflow-hidden corner-m edge-s">
              <img src={image} alt="" className="h-full w-full object-cover" />
              {index === 0 ? (
                <span className="absolute bottom-1 left-1 corner-s bg-background/90 px-s py-xxs font-medium text-body-xs">
                  {t("heroImagesFirst")}
                </span>
              ) : null}
              <Button
                type="button"
                variant="destructive"
                size="icon-xs"
                aria-label={t("removeImage")}
                className="absolute top-1 right-1 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
                onClick={() => remove(image)}
              >
                <X aria-hidden />
              </Button>
            </div>
          ))}
          {isUploading ? (
            <div className="flex aspect-4/3 items-center justify-center corner-m edge-s border-dashed border-primary/50 bg-primary/5">
              <Spinner className="size-5 text-primary" />
            </div>
          ) : null}
          {canAdd ? (
            <label
              htmlFor={INPUT_ID}
              className="relative flex aspect-4/3 cursor-pointer items-center justify-center corner-m edge-s border-dashed transition-colors hover:border-foreground/30 hover:bg-muted/40"
            >
              <PlusIcon aria-hidden className="size-4 text-muted-foreground" />
              <span className="sr-only">{t("addHeroImages")}</span>
              {input}
            </label>
          ) : null}
        </div>
      )}
      <FieldError id={ERROR_ID}>{error}</FieldError>
    </div>
  );
};
