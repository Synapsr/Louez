import { ORPCError } from '@orpc/server';

import {
  dashboardIntegrationsConnectTulipInputSchema,
  dashboardIntegrationsCreateTulipProductInputSchema,
  dashboardIntegrationsDisconnectGoogleCalendarInputSchema,
  dashboardIntegrationsDisconnectTulipInputSchema,
  dashboardIntegrationsGetCalendarStateInputSchema,
  dashboardIntegrationsGetDetailInputSchema,
  dashboardIntegrationsGetTulipProductStateInputSchema,
  dashboardIntegrationsGetTulipStateInputSchema,
  dashboardIntegrationsListCatalogInputSchema,
  dashboardIntegrationsListCategoryInputSchema,
  dashboardIntegrationsPushTulipProductUpdateInputSchema,
  dashboardIntegrationsResyncGoogleCalendarInputSchema,
  dashboardIntegrationsSetEnabledInputSchema,
  dashboardIntegrationsUpdateGoogleCalendarSettingsInputSchema,
  dashboardIntegrationsUpdateTulipConfigurationInputSchema,
  dashboardIntegrationsUpsertTulipProductMappingInputSchema,
} from '@louez/validations';

import { dashboardProcedure, requirePermission } from '../../procedures';
import { toORPCError } from '../../utils/orpc-error';
import {
  getCalendarSyncState,
  getIcsToken,
  regenerateIcsToken,
} from './calendar-feed';
import { requestIntegration } from './integration-requests';

type ActionErrorResult = {
  error: string;
  details?: string;
};

function readActionErrorDetails(result: unknown): string | undefined {
  if (
    typeof result === 'object' &&
    result !== null &&
    'details' in result &&
    typeof result.details === 'string'
  ) {
    const normalized = result.details.trim();
    return normalized || undefined;
  }

  return undefined;
}

function throwActionError(result: ActionErrorResult): never {
  throw new ORPCError('BAD_REQUEST', {
    message: result.error,
    data: result.details ? { details: result.details } : undefined,
  });
}

function throwResultError(result: { error?: string }): never {
  throwActionError({
    error: result.error ?? 'errors.generic',
    details: readActionErrorDetails(result),
  });
}

const listCatalog = dashboardProcedure
  .input(dashboardIntegrationsListCatalogInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardIntegrationActions?.listIntegrationsCatalog;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.listIntegrationsCatalog not provided',
        });
      }

      const result = await fn(input);
      if ('error' in result && result.error) {
        throwResultError(result);
      }

      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const listCategory = dashboardProcedure
  .input(dashboardIntegrationsListCategoryInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardIntegrationActions?.listIntegrationsCategory;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.listIntegrationsCategory not provided',
        });
      }

      const result = await fn(input);
      if ('error' in result && result.error) {
        throwResultError(result);
      }

      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const getDetail = dashboardProcedure
  .input(dashboardIntegrationsGetDetailInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardIntegrationActions?.getIntegrationDetail;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.getIntegrationDetail not provided',
        });
      }

      const result = await fn(input);
      if ('error' in result && result.error) {
        throwResultError(result);
      }

      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const setEnabled = requirePermission('manage_settings')
  .input(dashboardIntegrationsSetEnabledInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardIntegrationActions?.setIntegrationEnabled;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.setIntegrationEnabled not provided',
        });
      }

      const result = await fn(input);
      if (result.error) {
        throwResultError(result);
      }

      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const getTulipState = dashboardProcedure
  .input(dashboardIntegrationsGetTulipStateInputSchema)
  .handler(async ({ context }) => {
    try {
      const fn = context.dashboardIntegrationActions?.getTulipIntegrationState;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.getTulipIntegrationState not provided',
        });
      }

      const result = await fn();
      if ('error' in result && result.error) {
        throwResultError(result);
      }

      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const getTulipProductState = dashboardProcedure
  .input(dashboardIntegrationsGetTulipProductStateInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardIntegrationActions?.getTulipProductState;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.getTulipProductState not provided',
        });
      }

      const result = await fn(input);
      if ('error' in result && result.error) {
        throwResultError(result);
      }

      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const connectTulip = requirePermission('manage_settings')
  .input(dashboardIntegrationsConnectTulipInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardIntegrationActions?.connectTulipApiKey;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.connectTulipApiKey not provided',
        });
      }

      const result = await fn(input);
      if (result.error) {
        throwResultError(result);
      }

      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const updateTulipConfiguration = requirePermission('manage_settings')
  .input(dashboardIntegrationsUpdateTulipConfigurationInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardIntegrationActions?.updateTulipConfiguration;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.updateTulipConfiguration not provided',
        });
      }

      const result = await fn(input);
      if (result.error) {
        throwResultError(result);
      }

      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const upsertTulipProductMapping = requirePermission('manage_settings')
  .input(dashboardIntegrationsUpsertTulipProductMappingInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardIntegrationActions?.upsertTulipProductMapping;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.upsertTulipProductMapping not provided',
        });
      }

      const result = await fn(input);
      if (result.error) {
        throwResultError(result);
      }

      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const pushTulipProductUpdate = requirePermission('manage_settings')
  .input(dashboardIntegrationsPushTulipProductUpdateInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardIntegrationActions?.pushTulipProductUpdate;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.pushTulipProductUpdate not provided',
        });
      }

      const result = await fn(input);
      if (result.error) {
        console.error(
          '[orpc][dashboard.integrations.pushTulipProductUpdate] action failed',
          {
            storeId: context.store.id,
            productId: input.productId,
            error: result.error,
            details: readActionErrorDetails(result),
          },
        );
        throwResultError(result);
      }

      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const createTulipProduct = requirePermission('manage_settings')
  .input(dashboardIntegrationsCreateTulipProductInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardIntegrationActions?.createTulipProduct;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.createTulipProduct not provided',
        });
      }

      const result = await fn(input);
      if (result.error) {
        console.error(
          '[orpc][dashboard.integrations.createTulipProduct] action failed',
          {
            storeId: context.store.id,
            productId: input.productId,
            error: result.error,
            details: readActionErrorDetails(result),
          },
        );
        throwResultError(result);
      }

      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const disconnectTulip = requirePermission('manage_settings')
  .input(dashboardIntegrationsDisconnectTulipInputSchema)
  .handler(async ({ context }) => {
    try {
      const fn = context.dashboardIntegrationActions?.disconnectTulip;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message: 'dashboardIntegrationActions.disconnectTulip not provided',
        });
      }

      const result = await fn();
      if (result.error) {
        throwResultError(result);
      }

      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const getCalendarState = dashboardProcedure
  .input(dashboardIntegrationsGetCalendarStateInputSchema)
  .handler(async ({ context }) => {
    try {
      const fn =
        context.dashboardIntegrationActions?.getCalendarIntegrationState;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.getCalendarIntegrationState not provided',
        });
      }

      const result = await fn();
      if ('error' in result && result.error) {
        throwResultError(result);
      }

      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const updateGoogleCalendarSettings = requirePermission('manage_settings')
  .input(dashboardIntegrationsUpdateGoogleCalendarSettingsInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn =
        context.dashboardIntegrationActions?.updateGoogleCalendarSettings;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.updateGoogleCalendarSettings not provided',
        });
      }

      const result = await fn(input);
      if (result.error) {
        throwResultError(result);
      }

      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

const resyncGoogleCalendar = requirePermission('manage_settings')
  .input(dashboardIntegrationsResyncGoogleCalendarInputSchema)
  .handler(async ({ context }) => {
    try {
      const fn = context.dashboardIntegrationActions?.resyncGoogleCalendar;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.resyncGoogleCalendar not provided',
        });
      }

      const result = await fn();
      if ('error' in result && result.error) {
        throwResultError(result);
      }

      return result;
    } catch (error) {
      throw toORPCError(error);
    }
  });

const disconnectGoogleCalendar = requirePermission('manage_settings')
  .input(dashboardIntegrationsDisconnectGoogleCalendarInputSchema)
  .handler(async ({ context, input }) => {
    try {
      const fn = context.dashboardIntegrationActions?.disconnectGoogleCalendar;

      if (!fn) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {
          message:
            'dashboardIntegrationActions.disconnectGoogleCalendar not provided',
        });
      }

      const result = await fn(input);
      if (result.error) {
        throwResultError(result);
      }

      return { success: true as const };
    } catch (error) {
      throw toORPCError(error);
    }
  });

export const dashboardIntegrationsRouter = {
  listCatalog,
  listCategory,
  getDetail,
  setEnabled,
  getCalendarState,
  updateGoogleCalendarSettings,
  resyncGoogleCalendar,
  disconnectGoogleCalendar,
  getTulipState,
  getTulipProductState,
  connectTulip,
  disconnectTulip,
  updateTulipConfiguration,
  upsertTulipProductMapping,
  pushTulipProductUpdate,
  createTulipProduct,
  // The store's calendar feed (calendar-feed.ts): the dashboard only.
  getCalendarSyncState,
  getIcsToken,
  regenerateIcsToken,
  // A message to the Louez team (integration-requests.ts): the dashboard only.
  request: requestIntegration,
};
