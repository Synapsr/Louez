"use client";

import { useEffect, useState } from "react";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { Button, Separator } from "@louez/ui";
import { Kbd } from "@louez/ui/components/kbd";
import { ArrowLeftIcon, ExternalLinkIcon } from "@louez/ui/icons";

import { UnsavedChangesDot } from "@/components/dashboard/unsaved-changes-dot";
import { useKeyboardHotkey } from "@/components/shared/keyboard-shortcuts-provider";
import { getLastDashboardPathname } from "@/hooks/use-back-to";
import { useLeaveGuard } from "@/hooks/use-leave-guard";
import { useStorefrontUrl } from "@/hooks/use-storefront-url";
import { useStoreHasPermission } from "@/contexts/store-context";

import { useOnlineStoreEditor } from "../online-store-editor-context";
import type { OnlineStoreSection } from "../online-store.constants";
import { OnlineStoreDeviceToggle } from "./online-store-device-toggle";

interface OnlineStoreTopBarProps {
  section: OnlineStoreSection;
  isDirty: boolean;
  isSaving: boolean;
  onReset: () => void;
  onOpenPreview: () => void;
}

/**
 * The editor's one save: the button submits the form the whole editor
 * lives in, ⌘S finds it through `data-keyboard-shortcut-save`. While there
 * is something to save, leaving (the back link, any link of the app, closing
 * the tab) asks first, through the app's leave guard. The back link returns
 * to the dashboard page the editor was opened from, the home page when the
 * editor was opened directly.
 */
export const OnlineStoreTopBar = ({
  section,
  isDirty,
  isSaving,
  onReset,
  onOpenPreview,
}: OnlineStoreTopBarProps) => {
  const canManage = useStoreHasPermission("manage_settings");
  const t = useTranslations("dashboard.onlineStore");
  const tCommon = useTranslations("common");
  const { store, device, setDevice } = useOnlineStoreEditor();
  const { getAbsoluteUrl } = useStorefrontUrl(store.slug);
  const saveShortcut = useKeyboardHotkey("save");

  const { dialog: leaveDialog } = useLeaveGuard(isDirty);

  // Read after mount: the server has no history, so it renders the fallback.
  const [backHref, setBackHref] = useState("/dashboard");
  useEffect(() => {
    const from = getLastDashboardPathname();
    if (from) setBackHref(from);
  }, []);

  return (
    <>
      {/* On a phone the actions take a second row of their own (always, so the
          bar does not jump when Cancel appears): one row would crush the title. */}
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-m edge-b-s bg-background px-l py-m sm:h-14 sm:flex-nowrap sm:gap-l sm:px-xl sm:py-zero">
        <Link
          href={backHref}
          className="relative flex h-9 shrink-0 items-center gap-s corner-s px-m text-body-m pointer-coarse:h-11 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeftIcon className="size-4" />
          <span className="max-sm:sr-only">{tCommon("back")}</span>
        </Link>

        <Separator orientation="vertical" className="h-5 shrink-0" />

        <div className="min-w-0">
          <p className="truncate text-body-s leading-none text-muted-foreground">{t("title")}</p>
          <h1 className="truncate text-body-m font-heavy">{t(`sections.${section}.label`)}</h1>
        </div>

        <OnlineStoreDeviceToggle
          value={device}
          onChange={setDevice}
          className="mx-auto hidden lg:inline-grid"
        />

        <div className="ml-auto flex shrink-0 items-center gap-m max-sm:w-full max-sm:justify-end lg:ml-zero">
          {isDirty ? (
            // From lg only: on a tablet the four actions fill the bar, and the
            // Cancel button already says there is something to save.
            <span
              role="status"
              className="hidden items-center gap-m text-body-s text-muted-foreground lg:flex"
            >
              <UnsavedChangesDot />
              {tCommon("unsavedChanges")}
            </span>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="sm"
            touch
            className="lg:hidden"
            onClick={onOpenPreview}
          >
            {t("preview")}
          </Button>

          <Button
            variant="outline"
            size="sm"
            touch
            render={<a href={getAbsoluteUrl()} target="_blank" rel="noopener noreferrer" />}
          >
            <ExternalLinkIcon className="size-4" />
            <span className="max-sm:sr-only">{t("viewStore")}</span>
          </Button>

          {isDirty ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              touch
              onClick={onReset}
              disabled={isSaving}
            >
              {tCommon("cancel")}
            </Button>
          ) : null}

          {canManage && (
            <Button
              type="submit"
              size="sm"
              touch
              disabled={!isDirty}
              isPending={isSaving}
              data-keyboard-shortcut-save={isDirty ? "" : undefined}
            >
              {tCommon("save")}
              <Kbd variant="inline" className="hidden sm:inline">
                {saveShortcut.label}
              </Kbd>
            </Button>
          )}
        </div>
      </header>

      {leaveDialog}
    </>
  );
};
