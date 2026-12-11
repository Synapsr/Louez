import type { Consequences } from "../../platform/approval-rule";
import { checkConfirmation, type ConfirmationPreview } from "../../platform/confirmation";
import { platformErrors } from "../../platform/errors";
import { allows, type ApiDomain, type ProcedureScope } from "../../platform/permissions";
import type { StoreActor } from "../../platform/actor";
import type { ActorStore } from "../../platform/procedures";
import type { ApiPorts } from "../../platform/ports";
import type { ApprovalPresentation } from "../../services/approval-display";
import type { ProductActor } from "../../services/products";

/**
 * What the products procedures share: the actor their services take, and the
 * confirmation they ask under the write's lock.
 */

export interface ProductContext {
  actor: StoreActor;
  store: ActorStore;
  ports: ApiPorts;
  headers: Headers;
}

export function productActor(context: ProductContext): ProductActor {
  return {
    storeId: context.actor.storeId,
    userId: context.actor.credential.userId,
    transport: context.actor.transport,
    store: {
      id: context.store.id,
      name: context.store.name,
      slug: context.store.slug,
      ownerUserId: context.store.userId,
      settings: context.store.settings ?? null,
    },
    afterCommit: context.ports.afterCommit,
  };
}

/** Whether the caller may read a domain: the member's role, cut down to the connection's scopes. */
export function mayRead(context: Pick<ProductContext, "actor">, domain: ApiDomain) {
  return allows(context.actor.role, context.actor.credential.scopes, { domain, level: "read" });
}

/** Whether the caller may change a domain: the member's role, cut down to the connection's scopes. */
export function mayWrite(context: Pick<ProductContext, "actor">, domain: ApiDomain) {
  return allows(context.actor.role, context.actor.credential.scopes, { domain, level: "write" });
}

/** Refuses an answer that shows reservations and their customers to a caller who may not read them. */
export function requireReservationsAndCustomers(context: ProductContext) {
  for (const domain of ["reservations", "customers"] as const) {
    if (!mayRead(context, domain)) throw platformErrors.permissionDenied(`${domain}:read`);
  }
}

/**
 * A confirmation asked under the write's lock, bound to what the preview
 * shows: `state`, and the summary and details themselves, so a name or a
 * date the caller was shown that changes since voids the token. `describe`
 * declares the consequences of the branch the preview shows. A branch a
 * person approves hands, with its preview, what the person reads first
 * (`presentation`): its display is stored with the approval, never bound,
 * and its identity facts, with `scope` (the right the procedure needs), are
 * what the approval is about (`ConfirmationCheck.approval`).
 */
export function confirmUnderLock<TPreview extends { summary: string }>(
  context: ProductContext,
  path: readonly string[],
  input: unknown,
  describe: (preview: TPreview) => {
    state: unknown;
    details: ConfirmationPreview["details"];
    consequences: Consequences;
  },
  scope?: ProcedureScope,
) {
  return (
    preview: TPreview,
    tx: Parameters<typeof checkConfirmation>[0]["executor"],
    presentation?: ApprovalPresentation | null,
  ) => {
    const { state, details, consequences } = describe(preview);
    return checkConfirmation({
      consequences,
      executor: tx,
      actor: context.actor,
      headers: context.headers,
      procedure: path.join("."),
      input,
      state: { state, summary: preview.summary, details: details ?? null },
      preview: { summary: preview.summary, details },
      display: presentation?.display,
      approval:
        presentation && scope
          ? { facts: presentation.facts, scope, urls: context.ports.urls }
          : undefined,
    });
  };
}
