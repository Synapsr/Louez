"use client";

import { useState } from "react";

import { ImageIcon, Upload } from "lucide-react";

import { Button, Spinner, buttonVariants, toastManager } from "@louez/ui";
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@louez/ui/components/field";
import { cn } from "@louez/utils";

import {
  IMAGE_UPLOAD_MIME_TYPES,
  type ImageUploadIssue,
  type ImageUploadKind,
  getImageUploadIssue,
} from "@/lib/uploads/image-upload";

import { getFieldError, useFieldContext } from "@/hooks/form/form-context";

interface FormImageUploadProps {
  label?: string;
  /** A quiet action on the label's row, such as leaving the field for later. */
  labelAction?: React.ReactNode;
  description?: string;
  uploadLabel: string;
  removeLabel: string;
  kind: ImageUploadKind;
  /** Toast messages shown when the selected file is rejected or unreadable. */
  messages: Record<ImageUploadIssue, string>;
  /** Rendered in the preview slot when the field is empty. */
  fallback?: React.ReactNode;
  /** Local-only preview that must not be written to the validated form value. */
  previewUrl?: string | null;
  shape?: "circle" | "square";
  /** Show a spinner in the preview slot (e.g. while an async upload runs). */
  isUploading?: boolean;
  /**
   * `dropzone` turns the field into a drop area that also opens the file
   * picker on click; `dropzoneTitle` is its call to action.
   */
  variant?: "inline" | "dropzone";
  dropzoneTitle?: React.ReactNode;
  onFileSelected: (file: File) => void | Promise<void>;
  /** Override removal (default: set the field to null). */
  onRemove?: () => void;
}

export function FormImageUpload({
  label,
  labelAction,
  description,
  uploadLabel,
  removeLabel,
  kind,
  messages,
  fallback,
  previewUrl,
  shape = "square",
  isUploading = false,
  variant = "inline",
  dropzoneTitle,
  onFileSelected,
  onRemove,
}: FormImageUploadProps) {
  const field = useFieldContext<string | null>();
  const [isDragging, setIsDragging] = useState(false);
  const value = field.state.value || null;
  const displayValue = previewUrl || value;
  const errors = field.state.meta.errors;
  const error = errors[0];

  const handleFile = async (file: File | undefined) => {
    if (!file) return;

    const issue = getImageUploadIssue(file, kind);
    if (issue) {
      toastManager.add({ title: messages[issue], type: "error" });
      return;
    }

    await onFileSelected(file);
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    await handleFile(file);
  };

  const handleRemove = onRemove ?? (() => field.handleChange(null));

  // The field's label names the file input too (next to the button's own
  // text), and its hint and error are read with it.
  const fileInput = (
    <FieldControl
      render={
        <input
          type="file"
          accept={IMAGE_UPLOAD_MIME_TYPES.join(",")}
          disabled={isUploading}
          className="sr-only"
          onChange={handleFileChange}
        />
      }
    />
  );
  // `self-start`: a full-width label would open the picker from the empty row.
  const labelElement = label && <FieldLabel className="self-start">{label}</FieldLabel>;
  const labelRow = labelAction ? (
    <div className="flex items-center justify-between gap-l">
      {labelElement}
      {labelAction}
    </div>
  ) : (
    labelElement
  );

  const previewSlot = (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden",
        variant === "dropzone"
          ? "bg-card shadow-card size-11 corner-l"
          : cn("edge-s", shape === "circle" ? "size-12 corner-full" : "bg-muted size-10 corner-m"),
      )}
    >
      {isUploading ? (
        <Spinner className="text-muted-foreground size-4" />
      ) : displayValue ? (
        <img src={displayValue} alt="" className="size-full object-cover" />
      ) : variant === "dropzone" ? (
        <Upload className="text-primary size-5" />
      ) : (
        (fallback ?? <ImageIcon className="text-muted-foreground size-4" />)
      )}
    </div>
  );

  if (variant === "dropzone") {
    return (
      <Field id={field.name} invalid={errors.length > 0}>
        {labelRow}
        <div
          onDragEnter={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            if (!isUploading) void handleFile(event.dataTransfer.files[0]);
          }}
          className={cn(
            "flex items-center gap-xl",
            "corner-xl edge-m p-xl",
            "ease-lagon transition-[border-color,background-color,scale] duration-200",
            displayValue
              ? "bg-card border-border border-solid"
              : "bg-muted border-input hover:border-foreground/30 hover:bg-accent border-dashed",
            isDragging && "border-primary bg-accent scale-[1.01]",
          )}
        >
          {previewSlot}
          <label
            aria-disabled={isUploading}
            className={cn(
              "flex min-w-0 flex-1 cursor-pointer flex-col gap-xxs text-body-m",
              isUploading && "pointer-events-none",
            )}
          >
            <span className="font-heavy">{displayValue ? uploadLabel : dropzoneTitle}</span>
            {description && (
              <span className="text-muted-foreground text-body-s">{description}</span>
            )}
            {fileInput}
          </label>
          {displayValue && !isUploading && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={handleRemove}
            >
              {removeLabel}
            </Button>
          )}
        </div>
        <FieldError>{error ? getFieldError(error) : null}</FieldError>
      </Field>
    );
  }

  return (
    <Field id={field.name} invalid={errors.length > 0}>
      {labelRow}
      <div className="flex items-center gap-l">
        {previewSlot}
        <label
          aria-disabled={isUploading}
          className={cn(
            buttonVariants({ size: "lg", variant: "outline" }),
            isUploading && "pointer-events-none opacity-50",
          )}
        >
          <Upload className="size-3.5" />
          {uploadLabel}
          {fileInput}
        </label>
        {displayValue && !isUploading && (
          <Button
            variant="ghost"
            size="lg"
            className="text-muted-foreground"
            onClick={handleRemove}
          >
            {removeLabel}
          </Button>
        )}
      </div>
      {description && <FieldDescription className="text-body-s">{description}</FieldDescription>}
      <FieldError>{error ? getFieldError(error) : null}</FieldError>
    </Field>
  );
}
