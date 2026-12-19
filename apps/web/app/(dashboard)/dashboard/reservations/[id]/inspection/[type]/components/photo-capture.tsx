"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Camera, Plus, ImageIcon, Trash2 } from "lucide-react";
import { toastManager } from "@louez/ui";
import { cn } from "@louez/utils";
import { Button, MediaLightbox, Spinner } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { useImageUpload } from "@/hooks/use-image-upload";
import { isDemoPath } from "@/lib/landing-demos/policy";
import { IMAGE_UPLOAD_MIME_TYPES } from "@/lib/uploads/image-upload";

const DEFAULT_PHOTO_ASPECT_RATIO = 4 / 3;

export interface CapturedPhoto {
  id: string;
  key: string;
  url: string;
  thumbnailUrl?: string;
  caption?: string;
  isUploading?: boolean;
}

interface PhotoCaptureProps {
  photos: CapturedPhoto[];
  onPhotosChange: (photos: CapturedPhoto[]) => void;
  maxPhotos?: number;
  disabled?: boolean;
  readOnly?: boolean;
  /** Smaller tiles, for photos inside an item's row. */
  compact?: boolean;
  /**
   * Set by the parent to open the camera or file picker from its own button, in
   * that button's click (the browser only opens a picker on a user gesture).
   */
  pickerRef?: { current: (() => void) | null };
  /** Opens the picker as soon as it shows (the row's camera opened it). */
  openOnMount?: boolean;
}

/**
 * Generate a unique ID for photos
 */
function generatePhotoId(): string {
  return `photo_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Compress an image file for local preview
 */
async function compressImage(
  file: File,
  maxWidth: number = 1200,
  quality: number = 0.8,
): Promise<File> {
  return new Promise((resolve, reject) => {
    const img = document.createElement("img");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    img.onload = () => {
      URL.revokeObjectURL(img.src);

      let { width, height } = img;

      // Scale down if needed
      if (width > maxWidth) {
        height = (height * maxWidth) / width;
        width = maxWidth;
      }

      canvas.width = width;
      canvas.height = height;

      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("Failed to compress image"));
              return;
            }
            resolve(
              new File([blob], `inspection-${crypto.randomUUID()}.webp`, { type: "image/webp" }),
            );
          },
          "image/webp",
          quality,
        );
      } else {
        reject(new Error("Failed to get canvas context"));
      }
    };

    img.onerror = () => reject(new Error("Failed to load image"));
    img.src = URL.createObjectURL(file);
  });
}

export function PhotoCapture({
  photos,
  onPhotosChange,
  maxPhotos = 10,
  disabled = false,
  readOnly = false,
  compact = false,
  pickerRef,
  openOnMount = false,
}: PhotoCaptureProps) {
  const t = useTranslations("dashboard.settings.inspection");
  const tCommon = useTranslations("common");
  const inLandingDemo = isDemoPath(usePathname() ?? "");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { uploadImage, deleteImage } = useImageUpload("inspection");
  // The viewer keeps its own copy of the list: deleting a photo closes it, and
  // the closing animation still needs the photo it was showing.
  const [viewer, setViewer] = useState<{ photos: CapturedPhoto[]; index: number } | null>(null);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [aspectRatios, setAspectRatios] = useState<Record<string, number>>({});
  const thumbnailsRef = useRef(new Map<string, HTMLElement>());
  const [isCapturing, setIsCapturing] = useState(false);

  const canAddMore = photos.length < maxPhotos;

  const handleFileSelect = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      if (readOnly) return;
      const files = event.target.files;
      if (!files || files.length === 0) return;

      const remainingSlots = maxPhotos - photos.length;
      const filesToProcess = Array.from(files).slice(0, remainingSlots);

      setIsCapturing(true);

      const newPhotos: CapturedPhoto[] = [];

      for (const file of filesToProcess) {
        // Validate file type
        if (!file.type.startsWith("image/")) {
          toastManager.add({ title: t("wizard.photoInvalidType"), type: "error" });
          continue;
        }

        // Validate file size (max 20MB before compression)
        if (file.size > 20 * 1024 * 1024) {
          toastManager.add({ title: t("wizard.photoTooLarge"), type: "error" });
          continue;
        }

        try {
          const compressedFile = await compressImage(file);
          const uploaded = await uploadImage(compressedFile);

          newPhotos.push({
            id: generatePhotoId(),
            key: uploaded.key,
            url: uploaded.url,
            isUploading: false,
          });
        } catch {
          toastManager.add({ title: t("wizard.photoError"), type: "error" });
        }
      }

      if (newPhotos.length > 0) {
        onPhotosChange([...photos, ...newPhotos]);
      }

      setIsCapturing(false);

      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    },
    [maxPhotos, onPhotosChange, photos, t, uploadImage, readOnly],
  );

  const handleRemovePhoto = useCallback(
    (photoId: string) => {
      if (readOnly) return;
      const photo = photos.find((candidate) => candidate.id === photoId);
      if (photo) {
        void deleteImage(photo.key).catch(() => undefined);
      }
      onPhotosChange(photos.filter((p) => p.id !== photoId));
      setIsViewerOpen(false);
    },
    [deleteImage, onPhotosChange, photos, readOnly],
  );

  const handleTriggerCapture = useCallback(() => {
    if (!readOnly) fileInputRef.current?.click();
  }, [readOnly]);

  useEffect(() => {
    if (!pickerRef) return;
    pickerRef.current = handleTriggerCapture;
    return () => {
      pickerRef.current = null;
    };
  }, [pickerRef, handleTriggerCapture]);

  // Shown by the row's camera: the picker opens with it, in the click's activation.
  const openedOnMount = useRef(false);
  useEffect(() => {
    if (!openOnMount || openedOnMount.current) return;
    openedOnMount.current = true;
    handleTriggerCapture();
  }, [openOnMount, handleTriggerCapture]);

  const resolveViewerSource = useCallback(
    (_index: number, photo: CapturedPhoto) => thumbnailsRef.current.get(photo.id) ?? null,
    [],
  );

  const getViewerAspectRatio = useCallback(
    (photo: CapturedPhoto) => aspectRatios[photo.url] ?? DEFAULT_PHOTO_ASPECT_RATIO,
    [aspectRatios],
  );

  const rememberAspectRatio = (url: string, node: HTMLImageElement) => {
    if (!node.naturalWidth || !node.naturalHeight) return;
    setAspectRatios((current) =>
      current[url] ? current : { ...current, [url]: node.naturalWidth / node.naturalHeight },
    );
  };

  return (
    <div className="space-y-l">
      {/* Photo grid */}
      <div
        className={cn(
          "grid gap-m",
          compact ? "grid-cols-4 sm:grid-cols-6" : "grid-cols-3 gap-m sm:grid-cols-4 sm:gap-l",
        )}
      >
        {photos.map((photo, index) => (
          <button
            key={photo.id}
            type="button"
            ref={(node) => {
              if (node) thumbnailsRef.current.set(photo.id, node);
              else thumbnailsRef.current.delete(photo.id);
            }}
            onClick={() => {
              setViewer({ photos, index });
              setIsViewerOpen(true);
            }}
            disabled={photo.isUploading}
            className={cn(
              "group relative aspect-square overflow-hidden corner-l edge-s bg-muted",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
              photo.isUploading && "cursor-wait",
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.thumbnailUrl || photo.url}
              alt=""
              onLoad={
                photo.thumbnailUrl
                  ? undefined
                  : (event) => rememberAspectRatio(photo.url, event.currentTarget)
              }
              className="h-full w-full object-cover"
            />

            {/* Uploading overlay */}
            {photo.isUploading && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/60">
                <Spinner className="h-6 w-6 text-foreground" />
              </div>
            )}

            {/* Hover overlay */}
            {!photo.isUploading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all group-hover:bg-black/30 group-hover:opacity-100">
                <ImageIcon className="h-6 w-6 text-white" />
              </div>
            )}
          </button>
        ))}

        {/* Add photo button */}
        {canAddMore && (
          <button
            type="button"
            onClick={handleTriggerCapture}
            disabled={readOnly || disabled || isCapturing}
            className={cn(
              "flex aspect-square flex-col items-center justify-center gap-m corner-l edge-m border-dashed",
              "transition-colors hover:border-foreground/30 hover:bg-muted",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
              (readOnly || disabled || isCapturing) && "cursor-not-allowed opacity-50",
            )}
          >
            {isCapturing ? (
              <Spinner className="h-6 w-6 text-muted-foreground" />
            ) : (
              <>
                <IconTile size={compact ? "sm" : "lg"} shape="round" tone="neutral">
                  <Plus />
                </IconTile>
                <span className="text-body-s text-muted-foreground">
                  {photos.length}/{maxPhotos}
                </span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        disabled={readOnly}
        accept={IMAGE_UPLOAD_MIME_TYPES.join(",")}
        capture="environment"
        multiple
        onChange={handleFileSelect}
        className="hidden"
        aria-label={t("wizard.addPhoto")}
      />

      {/* Quick capture button for mobile */}
      {canAddMore && !compact && (
        <Button
          type="button"
          variant="outline"
          onClick={handleTriggerCapture}
          disabled={readOnly || disabled || isCapturing}
          className="w-full sm:hidden"
        >
          <Camera className="mr-m h-4 w-4" />
          {t("wizard.takePhoto")}
        </Button>
      )}

      {/* Photo viewer */}
      {viewer && (
        <MediaLightbox
          // In a landing demo the page around stays live: no focus trap.
          modal={!inLandingDemo}
          items={viewer.photos}
          initialIndex={viewer.index}
          open={isViewerOpen}
          getItemKey={(photo) => photo.id}
          getAspectRatio={getViewerAspectRatio}
          resolveSource={resolveViewerSource}
          onOpenChange={(next) => {
            if (!next) setIsViewerOpen(false);
          }}
          onClosed={() => setViewer(null)}
          labels={{
            dialog: t("wizard.photoPreview"),
            close: tCommon("close"),
            previous: tCommon("previous"),
            next: tCommon("next"),
          }}
          renderItem={({ item }) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.url}
              alt=""
              draggable={false}
              onLoad={(event) => rememberAspectRatio(item.url, event.currentTarget)}
              className="h-full w-full object-contain"
            />
          )}
          renderToolbar={({ item }) => (
            <Button
              variant="destructive"
              disabled={readOnly}
              onClick={() => handleRemovePhoto(item.id)}
              className="gap-m"
            >
              <Trash2 className="h-4 w-4" />
              {t("wizard.deletePhoto")}
            </Button>
          )}
        />
      )}
    </div>
  );
}
