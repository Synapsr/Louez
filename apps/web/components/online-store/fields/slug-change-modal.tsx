"use client";

import { useDebounce } from "@/hooks/use-debounce";
import { WarningIcon } from "@louez/ui/icons";
import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { useMutation } from "@tanstack/react-query";

import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Input,
  Label,
  Spinner,
} from "@louez/ui";
import { LinkFillIcon } from "@louez/ui/icons/fill";
import { InfoCallout } from "@/components/dashboard/info-callout";
import { orpcClient } from "@/lib/orpc/client";
import { apiErrorKey } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";

interface SlugChangeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentSlug: string;
  domain: string;
}

type AvailabilityStatus = "idle" | "checking" | "available" | "unavailable" | "invalid" | "same";

export function SlugChangeModal({ open, onOpenChange, currentSlug, domain }: SlugChangeModalProps) {
  const router = useRouter();
  const t = useTranslations();
  const updateSlug = useMutation(orpc.dashboard.onlineStore.updateSlug.mutationOptions());
  const isPending = updateSlug.isPending;

  const [slug, setSlug] = useState(currentSlug);
  const [status, setStatus] = useState<AvailabilityStatus>("idle");
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const debouncedSlug = useDebounce(slug, 400);

  // Reset state when modal opens
  useEffect(() => {
    if (open) {
      setSlug(currentSlug);
      setStatus("idle");
      setShowConfirmation(false);
      setError(null);
    }
  }, [open, currentSlug]);

  // Check availability when slug changes
  const checkAvailability = useCallback(
    async (slugToCheck: string) => {
      // Same as current
      if (slugToCheck === currentSlug) {
        setStatus("same");
        return;
      }

      // Validate format locally first
      const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
      if (
        !slugToCheck ||
        slugToCheck.length < 3 ||
        slugToCheck.length > 50 ||
        !slugRegex.test(slugToCheck)
      ) {
        setStatus("invalid");
        return;
      }

      setStatus("checking");
      try {
        const result = await orpcClient.dashboard.onlineStore.checkSlugAvailability({
          slug: slugToCheck,
        });
        setStatus(
          result.available
            ? "available"
            : result.reason === "taken"
              ? "unavailable"
              : result.current
                ? "same"
                : "invalid",
        );
      } catch {
        setStatus("invalid");
      }
    },
    [currentSlug],
  );

  useEffect(() => {
    if (debouncedSlug && debouncedSlug !== currentSlug) {
      checkAvailability(debouncedSlug);
    } else if (debouncedSlug === currentSlug) {
      setStatus("same");
    }
  }, [debouncedSlug, currentSlug, checkAvailability]);

  const handleSlugChange = (value: string) => {
    // Normalize: lowercase, replace spaces with hyphens, remove invalid chars
    const normalized = value
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");

    setSlug(normalized);
    setStatus("idle");
    setError(null);
    setShowConfirmation(false);
  };

  const handleSubmit = () => {
    if (status !== "available") return;
    setShowConfirmation(true);
  };

  const handleConfirm = async () => {
    try {
      await updateSlug.mutateAsync({ slug });
    } catch (mutationError) {
      const key = apiErrorKey(mutationError);
      setError(key && t.has(`errors.${key}`) ? t(`errors.${key}`) : t("errors.generic"));
      setShowConfirmation(false);
      return;
    }
    onOpenChange(false);
    router.refresh();
  };

  const getStatusIcon = () => {
    switch (status) {
      case "checking":
        return <Spinner className="h-4 w-4 text-muted-foreground" />;
      case "available":
        return <Check className="h-4 w-4 text-success" />;
      case "unavailable":
        return <X className="h-4 w-4 text-destructive" />;
      case "invalid":
        return <X className="h-4 w-4 text-destructive" />;
      default:
        return null;
    }
  };

  const getStatusMessage = () => {
    switch (status) {
      case "checking":
        return t("dashboard.settings.slugChange.checking");
      case "available":
        return t("dashboard.settings.slugChange.available");
      case "unavailable":
        return t("dashboard.settings.slugChange.unavailable");
      case "invalid":
        return t("dashboard.settings.slugChange.invalid");
      case "same":
        return t("dashboard.settings.slugChange.same");
      default:
        return null;
    }
  };

  const canSubmit = status === "available" && !isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-[500px]">
        <DialogHeader sky="lagon" layout="hero" heroKey={<LinkFillIcon />}>
          <DialogTitle>{t("dashboard.settings.slugChange.title")}</DialogTitle>
          <DialogDescription>{t("dashboard.settings.slugChange.description")}</DialogDescription>
        </DialogHeader>

        <DialogPanel>
          {!showConfirmation ? (
            <>
              <div className="space-y-m">
                <Label htmlFor="slug">{t("dashboard.settings.slugChange.label")}</Label>
                <div className="flex items-center gap-m">
                  <div className="relative flex-1">
                    <Input
                      id="slug"
                      value={slug}
                      onChange={(e) => handleSlugChange(e.target.value)}
                      placeholder={t("dashboard.settings.slugChange.placeholder")}
                      className="pr-[calc(var(--space-xxl)*5/3)]"
                      autoComplete="off"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      {getStatusIcon()}
                    </div>
                  </div>
                </div>
                <p className="text-body-m text-muted-foreground">
                  {slug ? `${slug}.${domain}` : `votre-boutique.${domain}`}
                </p>
                {status !== "idle" && status !== "checking" && (
                  <p
                    className={`text-body-m ${
                      status === "available"
                        ? "text-success"
                        : status === "same"
                          ? "text-muted-foreground"
                          : "text-destructive"
                    }`}
                  >
                    {getStatusMessage()}
                  </p>
                )}
              </div>

              <InfoCallout>{t("dashboard.settings.slugChange.formatHelp")}</InfoCallout>

              {error && (
                <Alert variant="error">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
            </>
          ) : (
            <div className="flex flex-col gap-m">
              <Alert variant="warning">
                <WarningIcon className="h-4 w-4" />
                <AlertDescription>
                  <p className="font-medium">{t("dashboard.settings.slugChange.warning.title")}</p>
                  <ul className="mt-m list-disc pl-xl space-y-xs text-body-m">
                    <li>{t("dashboard.settings.slugChange.warning.point1")}</li>
                    <li>{t("dashboard.settings.slugChange.warning.point2")}</li>
                    <li>{t("dashboard.settings.slugChange.warning.point3")}</li>
                  </ul>
                </AlertDescription>
              </Alert>

              <div className="corner-m edge-s bg-muted p-xl space-y-m">
                <div className="flex items-center justify-between text-body-m">
                  <span className="text-muted-foreground">
                    {t("dashboard.settings.slugChange.currentUrl")}
                  </span>
                  <span className="font-data line-through text-muted-foreground">
                    {currentSlug}.{domain}
                  </span>
                </div>
                <div className="flex items-center justify-between text-body-m">
                  <span className="text-muted-foreground">
                    {t("dashboard.settings.slugChange.newUrl")}
                  </span>
                  <span className="font-data font-medium text-foreground">
                    {slug}.{domain}
                  </span>
                </div>
              </div>
            </div>
          )}
        </DialogPanel>

        <DialogFooter>
          {!showConfirmation ? (
            <>
              <Button
                data-dismiss
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                {t("common.cancel")}
              </Button>
              <Button type="button" onClick={handleSubmit} disabled={!canSubmit}>
                {t("dashboard.settings.slugChange.continue")}
              </Button>
            </>
          ) : (
            <>
              <Button
                data-dismiss
                type="button"
                variant="outline"
                onClick={() => setShowConfirmation(false)}
                disabled={isPending}
              >
                {t("common.back")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={handleConfirm}
                disabled={isPending}
                isPending={isPending}
              >
                {t("dashboard.settings.slugChange.confirmChange")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
