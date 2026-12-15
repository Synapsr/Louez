import { z } from 'zod'
import type { AiAdvisorSettings } from '@louez/types'

export const AI_ADVISOR_STORE_CONTEXT_MAX_LENGTH = 4000
export const AI_ADVISOR_PRODUCT_CONTEXT_MAX_LENGTH = 2000
export const AI_ADVISOR_MESSAGE_MAX_LENGTH = 2000
export const AI_ADVISOR_WELCOME_MESSAGE_MAX_LENGTH = 500
export const AI_ADVISOR_DISPLAY_NAME_MAX_LENGTH = 60

/**
 * Hidden control turn the storefront sends to auto-start the required-mode
 * checkout verification, so the advisor opens directly on its first
 * verification question. Recognised by the required-mode system prompt and
 * filtered from every customer- and merchant-facing transcript. Shared here so
 * the storefront client and the API/server agree on the exact string.
 */
export const VERIFICATION_KICKOFF_PROMPT = '[BEGIN_VERIFICATION]'

export const aiAdvisorModeSchema = z.enum([
  'optional',
  'recommended',
  'required',
])

export const aiAdvisorSettingsSchema = z.object({
  enabled: z.boolean(),
  mode: aiAdvisorModeSchema,
  storeContext: z.string().max(AI_ADVISOR_STORE_CONTEXT_MAX_LENGTH),
  welcomeMessage: z
    .string()
    .max(AI_ADVISOR_WELCOME_MESSAGE_MAX_LENGTH)
    .optional(),
  displayName: z.string().max(AI_ADVISOR_DISPLAY_NAME_MAX_LENGTH).optional(),
  launcherStyle: z.enum(['label', 'icon']).optional(),
})

export type AiAdvisorSettingsInput = z.infer<typeof aiAdvisorSettingsSchema>

// Default settings when enabling the AI advisor
export const defaultAiAdvisorSettings: AiAdvisorSettings = {
  enabled: false,
  mode: 'optional',
  storeContext: '',
}

// Cart snapshot sent by the storefront widget with each chat request so the
// advisor is aware of what the customer is about to rent.
export const advisorCartSnapshotSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().length(21),
        quantity: z.number().int().min(1).max(999),
      }),
    )
    .max(50),
  startDate: z.string().datetime({ offset: true }).optional(),
  endDate: z.string().datetime({ offset: true }).optional(),
})

export type AdvisorCartSnapshot = z.infer<typeof advisorCartSnapshotSchema>

// ============================================================================
// oRPC input/output schemas
// ============================================================================

export const advisorConversationFilterSchema = z.enum([
  'all',
  'converted',
  'not_converted',
])

export type AdvisorConversationFilter = z.infer<
  typeof advisorConversationFilterSchema
>

/** The columns the conversations list sorts by, across every page. */
export const advisorConversationSortSchema = z.enum([
  'date',
  'channel',
  'exchange',
  'credits',
  'status',
])

export type AdvisorConversationSort = z.infer<typeof advisorConversationSortSchema>

export const advisorConversationsListInputSchema = z.object({
  filter: advisorConversationFilterSchema.optional(),
  /** Words found in the messages, the customer's name or the reservation number. */
  search: z.string().trim().max(120).optional(),
  sort: advisorConversationSortSchema.optional(),
  /** Descending when true; the newest first when no sort is given. */
  desc: z.boolean().optional(),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(50).optional(),
})

export const advisorConversationGetInputSchema = z.object({
  conversationId: z.string().length(21),
})

export const advisorConversationByReservationInputSchema = z.object({
  reservationId: z.string().length(21),
})

export const advisorConversationStatusInputSchema = z.object({
  conversationId: z.string().length(21),
})

const advisorConversationListItemSchema = z.object({
  id: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  customerId: z.string().nullable(),
  customerName: z.string().nullable(),
  reservationId: z.string().nullable(),
  reservationNumber: z.string().nullable(),
  validatedAt: z.date().nullable(),
  locale: z.string().nullable(),
  messageCount: z.number(),
  firstUserMessage: z.string().nullable(),
  // 'web' = storefront chat, 'phone' = AI receptionist call.
  channel: z.enum(['web', 'phone']),
  durationSeconds: z.number().nullable(),
  hasRecording: z.boolean(),
  // AI credits billed to the store for this conversation (calls + messages).
  creditsUsed: z.number(),
})

export const advisorConversationsListOutputSchema = z.object({
  conversations: z.array(advisorConversationListItemSchema),
  totalCount: z.number(),
  page: z.number(),
  pageSize: z.number(),
})

export const advisorConversationTranscriptSchema = z.object({
  id: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  customerId: z.string().nullable(),
  customerName: z.string().nullable(),
  reservationId: z.string().nullable(),
  reservationNumber: z.string().nullable(),
  validatedAt: z.date().nullable(),
  collectedData: z.record(z.string(), z.string()).nullable(),
  locale: z.string().nullable(),
  // 'web' = storefront chat, 'phone' = AI receptionist call.
  channel: z.enum(['web', 'phone']),
  durationSeconds: z.number().nullable(),
  // Recording metadata (phone + opt-in only); hasRecording gates the player.
  hasRecording: z.boolean(),
  recordingDurationSeconds: z.number().nullable(),
  // AI credits billed to the store for this conversation (calls + messages).
  creditsUsed: z.number(),
  messages: z.array(
    z.object({
      id: z.string(),
      role: z.enum(['user', 'assistant']),
      content: z.string(),
      createdAt: z.date(),
    }),
  ),
})

export const advisorValidatedCartSchema = z.object({
  items: z.array(
    z.object({ productId: z.string(), quantity: z.number().int().min(1) }),
  ),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
})

export const advisorConversationStatusOutputSchema = z.object({
  validated: z.boolean(),
  validatedCart: advisorValidatedCartSchema.nullable(),
})

export const advisorConversationMessagesInputSchema = z.object({
  conversationId: z.string().length(21),
})

export const advisorConversationMessagesOutputSchema = z.object({
  messages: z.array(
    z.object({
      id: z.string(),
      role: z.enum(['user', 'assistant']),
      content: z.string(),
    }),
  ),
})

export type AdvisorConversationsListInput = z.infer<
  typeof advisorConversationsListInputSchema
>
export type AdvisorConversationsListOutput = z.infer<
  typeof advisorConversationsListOutputSchema
>
export type AdvisorConversationTranscript = z.infer<
  typeof advisorConversationTranscriptSchema
>
