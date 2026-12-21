/** Which limit the API answered, if the error is one. */
export type ChatLimitKind = "upgrade" | "minute" | "hour" | "day";

/** The limit the chat API's error code names, or null for any other failure. */
export function chatLimitKindOf(errorCode: string): ChatLimitKind | null {
  if (errorCode === "upgrade_required") return "upgrade";
  if (errorCode === "rate_limit:minute") return "minute";
  if (errorCode === "rate_limit:hour") return "hour";
  if (errorCode === "rate_limit:day") return "day";
  return null;
}

/**
 * The `dashboard.aiChat` key of a failed request's message. A limit's message
 * names the upgrade that lifts it, except inside the Louez app, where it only
 * states the limit (lib/native/purchases.ts).
 */
export function chatErrorMessageKey(
  errorCode: string,
  { purchasesAllowed }: { purchasesAllowed: boolean },
) {
  switch (chatLimitKindOf(errorCode)) {
    case "upgrade":
      return purchasesAllowed ? "limits.upgradeRequired" : "limits.upgradeRequiredInApp";
    case "minute":
      return "limits.rate_limit_minute";
    case "hour":
      return purchasesAllowed ? "limits.rate_limit_hour" : "limits.rate_limit_hourInApp";
    case "day":
      return purchasesAllowed ? "limits.rate_limit_day" : "limits.rate_limit_dayInApp";
    case null:
      return "error";
  }
}
