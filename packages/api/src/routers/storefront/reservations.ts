import { reservationSignInputSchema, reservationSignOutputSchema } from "@louez/validations";
import { ORPCError } from "@orpc/server";
import { storefrontAuthProcedure } from "../../procedures";
import { signReservationAsCustomer } from "../../services";
import { toORPCError } from "../../utils/orpc-error";

const sign = storefrontAuthProcedure
  .input(reservationSignInputSchema)
  .output(reservationSignOutputSchema)
  .handler(async ({ context, input }) => {
    if (!context.customer) {
      throw new ORPCError("UNAUTHORIZED", {
        message: "errors.customerNotAuthenticated",
      });
    }

    const documents = context.ports?.signedDocuments;
    if (!documents) {
      throw new ORPCError("INTERNAL_SERVER_ERROR", {
        message: "errors.contractGenerationFailed",
      });
    }

    try {
      return await signReservationAsCustomer({
        reservationId: input.reservationId,
        storeId: context.store.id,
        customerId: context.customer.id,
        headers: context.headers,
        documents,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

export const storefrontReservationsRouter = {
  sign,
};
