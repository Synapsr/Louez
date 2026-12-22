/**
 * What `/api/rpc` answers to a procedure this build does not have
 * (`data.code`): a tab older than the server called it. Its own module, as the
 * route and the browser both read it.
 */
export const UNKNOWN_PROCEDURE_CODE = "UNKNOWN_PROCEDURE";

/** The refusal, in the envelope the oRPC client decodes. */
export const unknownProcedureResponse = (): Response =>
  Response.json(
    {
      json: {
        defined: false,
        code: "NOT_FOUND",
        status: 404,
        message: "This version of Louez has no such procedure.",
        data: { code: UNKNOWN_PROCEDURE_CODE },
      },
    },
    { status: 404 },
  );
