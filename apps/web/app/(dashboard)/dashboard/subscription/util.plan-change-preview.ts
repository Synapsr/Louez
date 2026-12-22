import type { PlanChangePreviewAnswer } from "@louez/api/contracts/subscriptions";

/** What the plan change dialog shows while, and once, Stripe previews the change. */
export type PlanChangePreviewView =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly error: unknown }
  | { readonly status: "now"; readonly amountDue: number; readonly currency: string }
  | { readonly status: "at_period_end"; readonly at: Date }
  | { readonly status: "checkout" };

/** The dialog's view of the preview query, with the error of one that failed. */
export const planChangePreviewView = (query: {
  readonly data: PlanChangePreviewAnswer | undefined;
  readonly error: unknown;
}): PlanChangePreviewView => {
  if (query.error) return { status: "error", error: query.error };
  const answer = query.data;
  if (!answer) return { status: "loading" };
  switch (answer.kind) {
    case "now":
      return { status: "now", amountDue: answer.amountDue, currency: answer.currency };
    case "at_period_end":
      return { status: "at_period_end", at: answer.at };
    case "checkout":
      return { status: "checkout" };
  }
};

/** The owner confirms a change only once the dialog says what it does. */
export const canConfirmPlanChange = (view: PlanChangePreviewView): boolean =>
  view.status !== "loading" && view.status !== "error";
