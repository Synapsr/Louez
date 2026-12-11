'use client';

import { type CSSProperties, useEffect } from 'react';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { Button } from '@louez/ui';
import {
  ActionBar,
  ActionBarActions,
  ActionBarSeparator,
  ActionBarSpacer,
  ActionBarStatus,
} from '@louez/ui/components/action-bar';
import { Kbd } from '@louez/ui/components/kbd';
import { cn } from '@louez/utils';

import { UnsavedChangesDot } from '@/components/dashboard/unsaved-changes-dot';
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
      <ActionBar
        placement="floating"
        tone="inverse"
        open={isDirty}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        // Above the phone's tab bar, when there is one.
        style={{ '--action-bar-offset': 'var(--dashboard-tabbar-h, 0px)' } as CSSProperties}
        className={className}
      >
        {/* A phone has no room for the pill: the status takes its own line and the
            two actions share the width below it. */}
        <ActionBarStatus className="px-xs sm:px-zero">
          <UnsavedChangesDot />
          <span>{t('unsavedChanges')}</span>
        </ActionBarStatus>

        <ActionBarSeparator />

        <ActionBarActions>
          <Button
            type="button"
            variant="outline"
            onClick={onReset}
            disabled={isLoading}
            className={cn(
              'border-primary-foreground/25 bg-transparent text-primary-foreground/80 hover:border-primary-foreground/40 hover:bg-primary-foreground/10 hover:text-primary-foreground',
              'dark:border-primary-foreground/25 dark:bg-transparent dark:hover:bg-primary-foreground/10',
              // The back office's outline is a white pill with no border:
              // on the ink bar it keeps the stroke and lets the ink through.
              'in-[.theme-lagon]:edge-s in-[.theme-lagon]:bg-transparent in-[.theme-lagon]:hover:bg-primary-foreground/10 in-[.theme-lagon]:active:bg-primary-foreground/10 in-[.theme-lagon]:dark:bg-transparent in-[.theme-lagon]:dark:hover:bg-primary-foreground/10',
            )}
          >
            {t('cancel')}
          </Button>
          {/* The bar is the ink itself: the main action is its inverse (a
              light pill, an ink label), so it never melts into it. */}
          <Button
            type={onSubmit || formId ? 'button' : 'submit'}
            variant="inverse"
            form={formId}
            isPending={isLoading}
            data-keyboard-shortcut-save={isDirty ? '' : undefined}
            onClick={onSubmit}
          >
            {t('save')}
            <Kbd variant="inline" className="hidden sm:inline">
              {saveShortcut.label}
            </Kbd>
          </Button>
        </ActionBarActions>
      </ActionBar>

      {/* Room under the form, so the bar never covers its last field. */}
      <ActionBarSpacer active={isDirty && reserveSpace} />

      {leaveDialog}
    </>
  );
}
