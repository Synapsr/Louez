'use client';

import { useSearchParams } from 'next/navigation';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CalendarCheck, RefreshCw, Unplug } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';

import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Switch,
  toastManager,
} from '@louez/ui';
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from '@louez/ui/components/description-list';

import {
  SettingsRow,
  SettingsSection,
} from '@/components/dashboard/settings-section';
import { orpc } from '@/lib/orpc/react';

export const GoogleCalendarConfigurationPanel = () => {
  const t = useTranslations(
    'dashboard.settings.integrationsHub.providers.googleCalendar',
  );
  const tErrors = useTranslations('errors');
  const format = useFormatter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const stateQuery = useQuery(
    orpc.dashboard.integrations.getCalendarState.queryOptions({ input: {} }),
  );
  const oauthError = searchParams.get('error');

  const calendarState =
    stateQuery.data && !('error' in stateQuery.data)
      ? stateQuery.data.google
      : null;

  const invalidate = async () => {
    await queryClient.invalidateQueries({
      queryKey: orpc.dashboard.integrations.getCalendarState.key({
        input: {},
      }),
    });
    await queryClient.invalidateQueries({
      queryKey: orpc.dashboard.integrations.listCatalog.key({ input: {} }),
    });
    await queryClient.invalidateQueries({
      queryKey: orpc.dashboard.integrations.getDetail.key({
        input: { integrationId: 'google-calendar' },
      }),
    });
  };

  const updateSettingsMutation = useMutation(
    orpc.dashboard.integrations.updateGoogleCalendarSettings.mutationOptions({
      onSuccess: async () => {
        toastManager.add({
          type: 'success',
          title: t('panel.toasts.settingsSaved'),
        });
        await invalidate();
      },
      onError: () => {
        toastManager.add({ type: 'error', title: tErrors('generic') });
      },
    }),
  );

  const resyncMutation = useMutation(
    orpc.dashboard.integrations.resyncGoogleCalendar.mutationOptions({
      onSuccess: async () => {
        toastManager.add({
          type: 'success',
          title: t('panel.toasts.resyncStarted'),
        });
        await invalidate();
      },
      onError: () => {
        toastManager.add({ type: 'error', title: tErrors('generic') });
      },
    }),
  );

  const disconnectMutation = useMutation(
    orpc.dashboard.integrations.disconnectGoogleCalendar.mutationOptions({
      onSuccess: async () => {
        toastManager.add({
          type: 'success',
          title: t('panel.toasts.disconnected'),
        });
        await invalidate();
      },
      onError: () => {
        toastManager.add({ type: 'error', title: tErrors('generic') });
      },
    }),
  );

  if (stateQuery.isLoading) {
    return (
      <SettingsSection>
        <p className="text-muted-foreground text-body-m">{t('panel.loading')}</p>
      </SettingsSection>
    );
  }

  // Not connected yet: the one thing to do is the first thing on the page.
  if (!calendarState?.connected) {
    return (
      <SettingsSection>
        <SettingsRow
          layout="stack"
          label={t('panel.connectTitle')}
          description={t('panel.connectDescription')}
        >
          {oauthError === 'googleCalendarNotConfigured' && (
            <Alert variant="error">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{t('panel.oauthNotConfigured')}</AlertDescription>
            </Alert>
          )}
          <div>
            <Button
              type="button"
              className="w-full sm:w-auto"
              onClick={() => {
                window.location.assign(
                  '/api/integrations/google-calendar/oauth/start',
                );
              }}
            >
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              {t('panel.connectAction')}
            </Button>
          </div>
        </SettingsRow>
      </SettingsSection>
    );
  }

  return (
    <div className="space-y-xl sm:space-y-xxl">
      {/* The connection: which account, which calendar, how fresh. */}
      <SettingsSection>
        <SettingsRow
          layout="inline"
          label={t('panel.connectionTitle')}
          description={
            <span className="break-all">
              {calendarState.accountEmail || t('panel.accountFallback')}
            </span>
          }
          control={
            <Badge
              variant={
                calendarState.status === 'active' ? 'success' : 'expired'
              }
            >
              {t(`panel.status.${calendarState.status}`)}
            </Badge>
          }
        >
          {/* Two columns once the section, not the window, has the room. */}
          <DescriptionList
            layout="grid"
            className="gap-l sm:grid-cols-1 @md/section:grid-cols-2"
          >
            <DescriptionItem className="min-w-0 gap-zero">
              <DescriptionTerm>{t('panel.calendarLabel')}</DescriptionTerm>
              <DescriptionDetails className="font-medium break-words">
                {calendarState.calendarName || t('panel.calendarFallback')}
              </DescriptionDetails>
            </DescriptionItem>
            <DescriptionItem className="min-w-0 gap-zero">
              <DescriptionTerm>{t('panel.lastSyncLabel')}</DescriptionTerm>
              <DescriptionDetails className="font-medium">
                {calendarState.lastSyncAt
                  ? format.dateTime(new Date(calendarState.lastSyncAt), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })
                  : t('panel.neverSynced')}
              </DescriptionDetails>
            </DescriptionItem>
          </DescriptionList>

          {calendarState.lastError && (
            <Alert variant="error">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="break-words">
                {calendarState.lastError}
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-m sm:flex-row sm:flex-wrap">
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              disabled={resyncMutation.isPending}
              onClick={() => resyncMutation.mutate({})}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {t('panel.resyncAction')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              disabled={disconnectMutation.isPending}
              onClick={() => disconnectMutation.mutate({ deleteEvents: false })}
            >
              <Unplug className="h-4 w-4" aria-hidden="true" />
              {t('panel.disconnectAction')}
            </Button>
          </div>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection
        title={t('panel.syncRulesTitle')}
        description={t('panel.syncRulesDescription')}
      >
        <SettingsRow
          layout="inline"
          label={t('panel.syncPendingLabel')}
          description={t('panel.syncPendingDescription')}
          htmlFor="google-calendar-sync-pending"
          control={
            <Switch
              id="google-calendar-sync-pending"
              checked={calendarState.syncPendingReservations}
              onCheckedChange={(checked) =>
                updateSettingsMutation.mutate({
                  syncPendingReservations: checked,
                  cancelledReservationBehavior:
                    calendarState.cancelledReservationBehavior,
                })
              }
            />
          }
        />
        <SettingsRow
          layout="inline"
          label={t('panel.showCancelledLabel')}
          description={t('panel.showCancelledDescription')}
          htmlFor="google-calendar-show-cancelled"
          control={
            <Switch
              id="google-calendar-show-cancelled"
              checked={calendarState.cancelledReservationBehavior === 'show'}
              onCheckedChange={(checked) =>
                updateSettingsMutation.mutate({
                  syncPendingReservations:
                    calendarState.syncPendingReservations,
                  cancelledReservationBehavior: checked ? 'show' : 'hide',
                })
              }
            />
          }
        />
      </SettingsSection>
    </div>
  );
};
