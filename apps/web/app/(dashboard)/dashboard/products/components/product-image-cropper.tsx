"use client";

import { useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { CropperContext, useCropperState, useZoom } from "@zriz/react";
import type { CommitDetails, Cropper as CropperApi, CropValue } from "@zriz/react";
import * as Cropper from "@zriz/react/cropper";
import {
  ImageOffIcon,
  RotateCcwSquareIcon,
  Undo2Icon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import {
  Button,
  Slider,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@louez/ui";
import { cn } from "@louez/utils";

import {
  PRODUCT_IMAGE_ASPECT_RATIO,
  PRODUCT_IMAGE_MAX_ZOOM,
  dataUrlToBlob,
} from "../utils/product-image-crop";

const HANDLES = [
  "top-left",
  "top",
  "top-right",
  "right",
  "bottom-right",
  "bottom",
  "bottom-left",
  "left",
] as const;

/** One press of a zoom button: the same 1.25× either way, on a log scale. */
const ZOOM_STEP_FACTOR = 1.25;
/** The slider runs on a log scale, like the zoom itself: each notch feels alike. */
const ZOOM_SLIDER_STEPS = 1000;

function formatAngle(angle: number): string {
  // Never « -0° »: a level photo reads 0.
  return `${Math.sign(angle) * Math.round(Math.abs(angle))}°`;
}

interface ProductImageCropperProps {
  /** The photo as a data URL. The parent keys this component by photo. */
  src: string;
  /** The crop saved for this photo, restored once on mount. */
  crop: CropValue | null;
  alt: string;
  disabled?: boolean;
  onCropCommit: (crop: CropValue) => void;
  /** Trailing toolbar controls (swapping the photo). */
  toolbarEnd?: ReactNode;
}

/**
 * The photo editor of the crop step: zriz's headless cropper, painted on the
 * stage. The frame is locked to the storefront's 4:3; the photo pans, zooms
 * (slider, wheel, pinch, keys), straightens on the dial and turns by quarters.
 */
export function ProductImageCropper({
  src,
  crop,
  alt,
  disabled,
  onCropCommit,
  toolbarEnd,
}: ProductImageCropperProps) {
  const t = useTranslations("dashboard.products.form");
  const locale = useLocale();
  const cropperRef = useRef<CropperApi>(null);
  // A Blob, not the data URL: zriz fetches a string source, and connect-src
  // blocks `data:` in production.
  const source = useMemo(() => dataUrlToBlob(src), [src]);
  // Read once: a new `value` would move the crop, and every commit writes the
  // queue item back.
  const [savedCrop] = useState(crop);
  const [loadFailed, setLoadFailed] = useState(false);

  const handleCommit = useCallback(
    (value: CropValue, details: CommitDetails) => {
      // A quarter turn hands a locked ratio its inverse (4:3 becomes 3:4).
      // The storefront frame stays landscape: put it back, which commits again.
      if (details.reason === "rotate-90" && value.aspect !== PRODUCT_IMAGE_ASPECT_RATIO) {
        cropperRef.current?.setAspect(PRODUCT_IMAGE_ASPECT_RATIO);
        return;
      }
      onCropCommit(value);
    },
    [onCropCommit],
  );

  return (
    <Cropper.Root
      src={source}
      value={savedCrop ?? undefined}
      aspect={PRODUCT_IMAGE_ASPECT_RATIO}
      maxZoom={PRODUCT_IMAGE_MAX_ZOOM}
      disabled={disabled}
      // The dial speaks its angle in the dashboard's language, not the browser's.
      locale={locale}
      actionsRef={cropperRef}
      onValueCommit={handleCommit}
      onError={() => setLoadFailed(true)}
      className="product-image-cropper flex flex-col"
    >
      <div className="flex flex-col items-center gap-m bg-stage px-l pt-s pb-l sm:px-xl">
        <div className="relative w-full">
          <Cropper.Viewport
            wheel="zoom"
            className="h-[38vh] min-h-56 w-full p-xl sm:h-[44vh] lg:h-[50vh]"
          >
            <Cropper.Image
              alt={alt}
              className="transition-opacity duration-200 not-data-ready:opacity-0"
            />
            <Cropper.Mask />
            <Cropper.Area aria-label={t("cropArea")}>
              <Cropper.Grid />
              {HANDLES.map((position) => (
                <Cropper.Handle key={position} position={position} />
              ))}
            </Cropper.Area>
          </Cropper.Viewport>

          {loadFailed && (
            <div
              role="alert"
              className="absolute inset-0 flex flex-col items-center justify-center gap-s text-body-s text-stage-foreground/70"
            >
              <ImageOffIcon className="size-5" />
              {t("cropLoadError")}
            </div>
          )}
        </div>

        {/* The ruler sits on the stage, under the photo it levels. */}
        <div className="flex w-full max-w-[361px] flex-col items-center gap-xs">
          <Cropper.DialValue
            format={formatAngle}
            className="text-body-xs font-medium text-stage-foreground/70 tabular-nums"
          />
          <Cropper.Dial aria-label={t("cropStraighten")} className="w-full">
            <Cropper.DialTicks />
          </Cropper.Dial>
        </div>
      </div>

      <Cropper.Instructions>{t("cropInstructions")}</Cropper.Instructions>

      <ProductImageCropperToolbar disabled={disabled} end={toolbarEnd} />
    </Cropper.Root>
  );
}

function ProductImageCropperToolbar({ disabled, end }: { disabled?: boolean; end?: ReactNode }) {
  const t = useTranslations("dashboard.products.form");
  const format = useFormatter();
  const cropper = useContext(CropperContext);
  const zoom = useZoom();
  const pristine = useCropperState((snapshot) => snapshot.pristine);

  const logMax = Math.log(zoom.max);
  const sliderValue =
    logMax > 0 ? Math.round((Math.log(zoom.value) / logMax) * ZOOM_SLIDER_STEPS) : 0;
  const zoomText = format.number(zoom.value, { style: "percent", maximumFractionDigits: 0 });
  const canZoomOut = zoom.value > zoom.min + 0.001;
  const canZoomIn = zoom.value < zoom.max - 0.001;

  const stepZoom = (factor: number) => {
    if (!cropper) return;
    const next = Math.min(zoom.max, Math.max(zoom.min, zoom.value * factor));
    cropper.setZoom(next, { reason: "zoom-control" });
  };

  return (
    <TooltipProvider>
      <div className={cn("flex items-center gap-s", "edge-t-s px-l py-m", "sm:gap-m sm:px-xl")}>
        <ToolbarIconButton
          label={t("cropZoomOut")}
          onClick={() => stepZoom(1 / ZOOM_STEP_FACTOR)}
          disabled={disabled || !canZoomOut}
        >
          <ZoomOutIcon className="size-3.5" />
        </ToolbarIconButton>

        {/* The DS slider keeps an 11rem floor: on a phone it would push the
            photo swap out of the bar. */}
        <div className="min-w-0 flex-1 [&_[data-slot=slider-control]]:min-w-0">
          <Slider
            // On the thumb's input, where a screen reader looks: the root's
            // label stays on the wrapper. The value is a log step, so it is
            // spoken as the zoom it stands for.
            getAriaLabel={() => t("cropZoom")}
            getAriaValueText={() => zoomText}
            value={sliderValue}
            min={0}
            max={ZOOM_SLIDER_STEPS}
            step={1}
            disabled={disabled}
            onValueChange={(value) => {
              const next = Array.isArray(value) ? value[0] : value;
              if (typeof next !== "number") return;
              zoom.onValueChange(Math.exp((next / ZOOM_SLIDER_STEPS) * logMax));
            }}
            onValueCommitted={zoom.onValueCommitted}
          />
        </div>

        <ToolbarIconButton
          label={t("cropZoomIn")}
          onClick={() => stepZoom(ZOOM_STEP_FACTOR)}
          disabled={disabled || !canZoomIn}
        >
          <ZoomInIcon className="size-3.5" />
        </ToolbarIconButton>

        <span className="hidden w-11 text-right text-body-s font-medium text-muted-foreground tabular-nums sm:inline">
          {zoomText}
        </span>

        <div className="mx-xxs hidden h-5 w-px bg-border sm:block" />

        <ToolbarIconButton
          label={t("cropRotate")}
          onClick={() => cropper?.rotate90("ccw")}
          disabled={disabled}
        >
          <RotateCcwSquareIcon className="size-3.5" />
        </ToolbarIconButton>
        <ToolbarIconButton
          label={t("cropReset")}
          onClick={() => cropper?.reset()}
          disabled={disabled || pristine}
        >
          <Undo2Icon className="size-3.5" />
        </ToolbarIconButton>

        {end}
      </div>
    </TooltipProvider>
  );
}

function ToolbarIconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
