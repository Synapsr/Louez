'use client';

import { useEffect } from 'react';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { Button } from '@louez/ui';
import { cn } from '@louez/utils';

import { useKeyboardHotkey } from '@/components/shared/keyboard-shortcuts-provider';
import { useLeaveGuard } from '@/hooks/use-leave-guard';
import { setSaveBarVisible } from '@/hooks/use-save-bar';
import { isDemoPath } from '@/lib/landing-demos/policy';

interface FloatingSaveBarProps {
  /** Whether the form has unsaved changes */
  isDirty: boolean;
  /** Whether the form is currently submitting */
  isLoading: boolean;
  /** Callback to reset the form to its initial state */
  onReset: () => void;
  /** Optional callback for forms without a wrapping <form> element */
  onSubmit?: () => void;
  /** Optional form ID for external submit button */
  formId?: string;
  /** Optional additional className */
  className?: string;
  /**
   * Leaves room under the form so the bar never covers its last field. Off
   * when the form is not the end of the page (a card among others).
   */
  reserveSpace?: boolean;
}

/**
 * A floating save bar that appears at the bottom of the screen when there are unsaved changes.
 * Features a pulsing indicator, cancel and save buttons with smooth slide-up animation.
 *
 * While it shows, leaving the page asks first (useLeaveGuard): closing or
 * reloading the tab through the browser's dialog, a link inside the app
 * (menu, breadcrumb…) through the online store editor's question. A page
 * that keeps its own guard gets a single question: the first listener to
 * stop the click wins. A landing demo (louez.io, in a frame) plays settings
 * forms dirty on its own: it never asks there.
 *
 * Usage with React Hook Form (inside <Form>):
 * ```tsx
 * <FloatingSaveBar
 *   isDirty={form.formState.isDirty}
 *   isLoading={isPending}
 *   onReset={() => form.reset()}
 * />
 * ```
 *
 * Usage with useState (outside form or with onSubmit):
 * ```tsx
 * <FloatingSaveBar
 *   isDirty={isDirty}
 *   isLoading={isLoading}
 *   onReset={handleReset}
 *   onSubmit={handleSubmit}
 * />
 * ```
 */
export function FloatingSaveBar({
  isDirty,
  isLoading,
  onReset,
  onSubmit,
  formId,
  className,
  reserveSpace = true,
}: FloatingSaveBarProps) {
  const t = useTranslations('common');
  const saveShortcut = useKeyboardHotkey('save');
  const inLandingDemo = isDemoPath(usePathname() ?? '');
  const { dialog: leaveDialog } = useLeaveGuard(isDirty && !inLandingDemo);

  // Let other bottom-fixed UI (the PWA install banner) yield while the save bar
  // can be on screen, so it never covers the Save/Cancel actions.
  useEffect(() => {
    setSaveBarVisible(isDirty);
    return () => setSaveBarVisible(false);
  }, [isDirty]);

  return (
    <>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={cn(
          'pointer-events-none fixed inset-x-0 bottom-[var(--dashboard-tabbar-h,0px)] z-40 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-all duration-300 ease-out sm:px-4 sm:pb-6',
          isDirty ? 'translate-y-0 opacity-100' : 'translate-y-8 opacity-0',
          className,
        )}
      >
        {/* A phone has no room for the pill: the status takes its own line and the
            two actions share the width below it. */}
        <div className="pointer-events-auto relative flex w-full flex-col gap-2.5 rounded-2xl bg-zinc-900/90 p-3 shadow-lg sm:w-auto sm:flex-row sm:items-center sm:gap-4 sm:rounded-full sm:px-5 sm:py-2.5 ring-1 shadow-black/20 ring-white/10 backdrop-blur-xl dark:bg-zinc-800/90">
          {/* Status indicator with pulsing animation (respects reduced motion) */}
          <div className="flex items-center gap-2 px-1 text-sm text-zinc-200 sm:px-0">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-badge-warning-foreground opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-badge-warning-foreground" />
            </span>
            <span>{t('unsavedChanges')}</span>
          </div>

          {/* Divider */}
          <div className="hidden h-4 w-px bg-zinc-700 sm:block" />

          {/* Action buttons */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <Button
              type="button"
              variant="outline"
              onClick={onReset}
              disabled={isLoading}
              className="border-zinc-600 bg-transparent text-zinc-300 hover:border-zinc-500 hover:bg-zinc-800 hover:text-white"
            >
              {t('cancel')}
            </Button>
            <Button
              type={onSubmit || formId ? 'button' : 'submit'}
              form={formId}
              isPending={isLoading}
              data-keyboard-shortcut-save={isDirty ? '' : undefined}
              onClick={onSubmit}
            >
              {t('save')}
              <kbd className="hidden font-mono text-[10px] text-current/70 sm:inline">
                {saveShortcut.label}
              </kbd>
            </Button>
          </div>
        </div>
      </div>

      {/* Spacer to prevent content from being hidden behind the bar */}
      {isDirty && reserveSpace && <div className="h-32 sm:h-20" />}

      {leaveDialog}
    </>
  );
}
