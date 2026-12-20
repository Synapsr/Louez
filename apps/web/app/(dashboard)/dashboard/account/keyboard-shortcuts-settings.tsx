"use client";

import { useState, useSyncExternalStore } from "react";

import {
  detectPlatform,
  formatForDisplay,
  useHotkeyRecorder,
  useHotkeySequenceRecorder,
} from "@tanstack/react-hotkeys";
import { useMutation } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";

import {
  Button,
  Drawer,
  DrawerDescription,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  toastManager,
} from "@louez/ui";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import { Kbd, KbdGroup } from "@louez/ui/components/kbd";
import { cn } from "@louez/utils";

import { SettingsRow } from "@/components/dashboard/settings-section";

import {
  findKeyboardShortcutConflict,
  getDefaultKeyboardShortcutBinding,
  keyboardShortcutBindingsEqual,
  keyboardShortcutDefinitions,
  keyboardShortcutIds,
  resolveKeyboardShortcuts,
  type KeyboardShortcutBinding,
  type KeyboardShortcutId,
  type KeyboardShortcutOverrides,
  type ResolvedKeyboardShortcuts,
} from "@/lib/keyboard-shortcuts";
import {
  keyboardShortcutAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";

import { updateKeyboardShortcuts } from "./actions";

const subscribeToPlatform = () => () => undefined;
const getServerPlatform = () => "linux" as const;

/** A binding as keycaps: one cap per hotkey, a sequence reads cap by cap. */
const ShortcutKeys = ({
  binding,
  platform,
}: {
  binding: KeyboardShortcutBinding;
  platform: ReturnType<typeof detectPlatform>;
}) => (
  <KbdGroup className="flex">
    {(Array.isArray(binding) ? binding : [binding]).map((hotkey, index) => (
      // A sequence can repeat a key (G G): the position keeps each cap apart.
      <Kbd key={index} className="h-5 min-w-5">
        {formatForDisplay(hotkey, { platform })}
      </Kbd>
    ))}
  </KbdGroup>
);

export const KeyboardShortcutsSettings = ({
  initialShortcuts,
}: {
  initialShortcuts: KeyboardShortcutOverrides;
}) => {
  const [shortcuts, setShortcuts] = useState<ResolvedKeyboardShortcuts>(() =>
    resolveKeyboardShortcuts(initialShortcuts),
  );
  const [editingShortcutId, setEditingShortcutId] = useState<KeyboardShortcutId | null>(null);
  const router = useRouter();
  const posthog = usePostHog();
  const t = useTranslations("dashboard.settings.accountSettings.keyboardShortcuts");
  const tAccount = useTranslations("dashboard.settings.accountSettings");
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const tActions = useTranslations("dashboard.shortcuts.actions");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const platform = useSyncExternalStore(subscribeToPlatform, detectPlatform, getServerPlatform);

  const mutation = useMutation({
    mutationFn: async (nextShortcuts: KeyboardShortcutOverrides) => {
      const result = await updateKeyboardShortcuts(nextShortcuts);
      if (!result.success) {
        throw new Error(result.error);
      }
      return result.shortcuts;
    },
    onSuccess: (savedShortcuts, savedOverrides) => {
      setShortcuts(savedShortcuts);
      toastManager.add({ title: t("saved"), type: "success" });
      const customShortcutCount = keyboardShortcutIds.filter((shortcutId) => {
        const binding = savedOverrides[shortcutId];
        return (
          binding !== undefined &&
          !keyboardShortcutBindingsEqual(
            binding,
            keyboardShortcutDefinitions[shortcutId].defaultBinding,
          )
        );
      }).length;
      posthog.capture(productAnalyticsEvents.keyboardShortcutSettingsUpdated, {
        ...keyboardShortcutAnalyticsBaseProperties,
        custom_shortcut_count: customShortcutCount,
      });
      router.refresh();
    },
    onError: (error) => {
      const message =
        error instanceof Error && error.message.startsWith("errors.")
          ? tErrors(error.message.replace("errors.", ""))
          : tErrors("generic");
      toastManager.add({ title: message, type: "error" });
    },
  });

  const saveShortcut = (shortcutId: KeyboardShortcutId, binding: KeyboardShortcutBinding) => {
    const conflictId = findKeyboardShortcutConflict(shortcuts, shortcutId, binding);

    if (conflictId) {
      toastManager.add({
        title: t("conflict", { action: tActions(conflictId) }),
        type: "error",
      });
      setEditingShortcutId(null);
      return;
    }

    mutation.mutate({
      ...shortcuts,
      [shortcutId]: binding,
    });
    setEditingShortcutId(null);
  };

  const hotkeyRecorder = useHotkeyRecorder({
    ignoreInputs: false,
    onCancel: () => setEditingShortcutId(null),
    onRecord: (hotkey) => {
      if (editingShortcutId) {
        saveShortcut(editingShortcutId, hotkey);
      }
    },
  });

  const sequenceRecorder = useHotkeySequenceRecorder({
    ignoreInputs: false,
    onCancel: () => setEditingShortcutId(null),
    onRecord: (sequence) => {
      if (!editingShortcutId) {
        return;
      }

      if (sequence.length < 2) {
        toastManager.add({ title: t("sequenceTooShort"), type: "error" });
        setEditingShortcutId(null);
        return;
      }

      saveShortcut(editingShortcutId, sequence);
    },
  });

  const cancelActiveRecording = () => {
    if (hotkeyRecorder.isRecording) {
      hotkeyRecorder.cancelRecording();
    }
    if (sequenceRecorder.isRecording) {
      sequenceRecorder.cancelRecording();
    }
    setEditingShortcutId(null);
  };

  const resetShortcut = (shortcutId: KeyboardShortcutId) => {
    mutation.mutate({
      ...shortcuts,
      [shortcutId]: getDefaultKeyboardShortcutBinding(shortcutId),
    });
  };

  const hasCustomShortcuts = keyboardShortcutIds.some(
    (shortcutId) =>
      !keyboardShortcutBindingsEqual(
        shortcuts[shortcutId],
        keyboardShortcutDefinitions[shortcutId].defaultBinding,
      ),
  );

  // A row of « Preferences »: the list, long, opens in a drawer from its button.
  return (
    <SettingsRow
      layout="inline"
      label={t("title")}
      description={t("description")}
      control={
        <Button variant="outline" onClick={() => setOpen(true)}>
          {tAccount("customize")}
        </Button>
      }
    >
      <Drawer position={isMobile ? "bottom" : "right"} open={open} onOpenChange={setOpen}>
        <DrawerPopup
          className={isMobile ? "max-h-[85dvh]" : "max-w-lg"}
          showCloseButton
          variant={isMobile ? "default" : "inset"}
        >
          <DrawerHeader>
            <DrawerTitle>{t("title")}</DrawerTitle>
            <DrawerDescription>{t("description")}</DrawerDescription>
          </DrawerHeader>
          <DrawerPanel>
            <div className="space-y-xxl">
              {/* Rows split by hairlines, no box inside the card. */}
              <div className="divide-border/70 divide-y">
                {keyboardShortcutIds.map((shortcutId) => {
                  const definition = keyboardShortcutDefinitions[shortcutId];
                  const isEditing =
                    editingShortcutId === shortcutId &&
                    (definition.kind === "hotkey"
                      ? hotkeyRecorder.isRecording
                      : sequenceRecorder.isRecording);
                  const isCustom = !keyboardShortcutBindingsEqual(
                    shortcuts[shortcutId],
                    definition.defaultBinding,
                  );
                  const recordingBinding =
                    definition.kind === "sequence" && sequenceRecorder.steps.length > 0
                      ? sequenceRecorder.steps
                      : null;

                  return (
                    <div
                      key={shortcutId}
                      className="flex items-center justify-between gap-l py-l first:pt-zero last:pb-zero"
                    >
                      <span className="min-w-0 text-body-m font-medium">
                        {tActions(shortcutId)}
                      </span>
                      <div className="flex shrink-0 items-center gap-xs">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className={cn(
                            "min-w-28 justify-center",
                            isEditing && "border-primary text-primary ring-primary/20 ring-3",
                          )}
                          disabled={mutation.isPending}
                          onBlur={() => {
                            if (isEditing) {
                              cancelActiveRecording();
                            }
                          }}
                          onClick={() => {
                            cancelActiveRecording();
                            setEditingShortcutId(shortcutId);
                            if (definition.kind === "hotkey") {
                              hotkeyRecorder.startRecording();
                            } else {
                              sequenceRecorder.startRecording();
                            }
                          }}
                        >
                          {isEditing ? (
                            recordingBinding ? (
                              <ShortcutKeys binding={recordingBinding} platform={platform} />
                            ) : (
                              <span className="text-body-s">
                                {t(
                                  definition.kind === "sequence"
                                    ? "recordingSequence"
                                    : "recording",
                                )}
                              </span>
                            )
                          ) : (
                            <ShortcutKeys binding={shortcuts[shortcutId]} platform={platform} />
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground"
                          disabled={!isCustom || mutation.isPending}
                          aria-label={t("resetAction", {
                            action: tActions(shortcutId),
                          })}
                          onClick={() => resetShortcut(shortcutId)}
                        >
                          <RotateCcw className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Below the list, not in the header: there it would cut the description
            short on a phone. */}
              <div className="flex flex-col gap-l sm:flex-row sm:items-center sm:justify-between">
                <p className="text-muted-foreground text-body-s">{t("hint")}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="self-start sm:self-auto"
                  disabled={!hasCustomShortcuts || mutation.isPending}
                  onClick={() => mutation.mutate({})}
                >
                  <RotateCcw aria-hidden />
                  {tCommon("reset")}
                </Button>
              </div>
            </div>
          </DrawerPanel>
        </DrawerPopup>
      </Drawer>
    </SettingsRow>
  );
};
