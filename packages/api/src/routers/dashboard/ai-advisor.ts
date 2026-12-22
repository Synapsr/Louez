import { db } from "@louez/db";
import {
  advisorConversationByReservationInputSchema,
  advisorConversationGetInputSchema,
  advisorConversationsListInputSchema,
  advisorConversationsListOutputSchema,
  advisorConversationTranscriptSchema,
} from "@louez/validations";

import { aiWriteOutput, updateAdvisorSettingsInput } from "../../contracts/ai";
import { dashboardProcedure } from "../../procedures";
import {
  getAdvisorConversation,
  getAdvisorConversationByReservation,
  listAdvisorConversations,
} from "../../services";
import { toORPCError } from "../../utils/orpc-error";
import { aiPort } from "./ai";
import { sessionStoreProcedure } from "./session-procedures";

const listConversations = dashboardProcedure
  .input(advisorConversationsListInputSchema)
  .output(advisorConversationsListOutputSchema)
  .handler(async ({ context, input }) => {
    try {
      return await listAdvisorConversations({
        db,
        storeId: context.store.id,
        filter: input.filter,
        search: input.search,
        sort: input.sort,
        desc: input.desc,
        page: input.page,
        pageSize: input.pageSize,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const getConversation = dashboardProcedure
  .input(advisorConversationGetInputSchema)
  .output(advisorConversationTranscriptSchema)
  .handler(async ({ context, input }) => {
    try {
      return await getAdvisorConversation({
        db,
        storeId: context.store.id,
        conversationId: input.conversationId,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const getByReservation = dashboardProcedure
  .input(advisorConversationByReservationInputSchema)
  .output(advisorConversationTranscriptSchema.nullable())
  .handler(async ({ context, input }) => {
    try {
      return await getAdvisorConversationByReservation({
        db,
        storeId: context.store.id,
        reservationId: input.reservationId,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

/** What the storefront's advisor says and when it shows, saved as a whole. */
const updateSettings = sessionStoreProcedure("ai.updateAdvisorSettings", {
  domain: "settings",
  level: "write",
  role: "manage_settings",
})
  .input(updateAdvisorSettingsInput)
  .output(aiWriteOutput)
  .handler(async ({ context, input }) => {
    await aiPort(context.ports).updateAdvisorSettings({
      store: { id: context.store.id, slug: context.store.slug },
      settings: input,
    });
    return { ok: true as const };
  });

export const dashboardAiAdvisorRouter = {
  listConversations,
  getConversation,
  getByReservation,
  updateSettings,
};
