'use client';

import { useEffect, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button, Input, toastManager } from '@louez/ui';

import {
  SettingsRow,
  SettingsSection,
} from '@/components/dashboard/settings-section';
import { orpc } from '@/lib/orpc/react';

import {
  getIcsToken,
  regenerateIcsToken,
} from '@/app/(dashboard)/dashboard/reservations/calendar/actions';

export const IcsCalendarConfigurationPanel = () => {
  const t = useTranslations(
    'dashboard.settings.integrationsHub.providers.icsCalendar',
  );
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const stateQuery = useQuery(
    orpc.dashboard.integrations.getCalendarState.queryOptions({ input: {} }),
  );
  const storeId =
    stateQuery.data && !('error' in stateQuery.data)
      ? stateQuery.data.storeId
      : null;

  useEffect(() => {
    let mounted = true;

    const loadToken = async () => {
      const result = await getIcsToken();
      if (mounted && result.success && result.token) {
        setToken(result.token);
      }
      if (mounted) setLoading(false);
    };

    void loadToken();
    return () => {
      mounted = false;
    };
  }, []);

  const url =
    typeof window !== 'undefined' && token && storeId
      ? `${window.location.origin}/api/calendar/ics?store=${storeId}&token=${token}`
      : '';

  const copyUrl = async () => {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const regenerate = async () => {
    setRegenerating(true);
    const result = await regenerateIcsToken();
    if (result.success && result.token) {
      setToken(result.token);
      toastManager.add({
        type: 'success',
        title: t('panel.toasts.regenerated'),
      });
    }
    setRegenerating(false);
  };

  return (
    <SettingsSection>
      {/* The link is the whole integration: it comes first, ready to copy. */}
      <SettingsRow
        layout="stack"
        label={t('panel.urlLabel')}
        description={t('panel.description')}
        htmlFor="ics-url"
        control={
          <div className="flex gap-2">
            <Input
              id="ics-url"
              readOnly
              value={loading ? t('panel.loading') : url}
              className="min-w-0 font-mono text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="shrink-0"
              aria-label={t('panel.copyAction')}
              title={t('panel.copyAction')}
              disabled={!url}
              onClick={copyUrl}
            >
              {copied ? (
                <Check className="text-success h-4 w-4" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </Button>
          </div>
        }
      >
        <p className="text-muted-foreground text-sm">
          {t('panel.refreshNote')}
        </p>
      </SettingsRow>

      <SettingsRow
        layout="stack"
        label={t('panel.regenerateLabel')}
        description={t('panel.regenerateDescription')}
      >
        <div>
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            disabled={regenerating}
            onClick={regenerate}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t('panel.regenerateAction')}
          </Button>
        </div>
      </SettingsRow>
    </SettingsSection>
  );
};
