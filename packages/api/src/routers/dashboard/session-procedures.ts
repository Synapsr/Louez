import { accountProcedure, storeProcedure } from "../../platform/procedures";
import type { ProcedureScope } from "../../platform/permissions";

/**
 * The dashboard's own actions, former server actions: only a person signed in
 * to the dashboard runs them, never an API key, an OAuth token or the in-app
 * assistant. They are recorded like any other write. To open one to agents or
 * to the API, give it its own `meta.mcp` and `.route()` and list it in
 * `EXPOSED_PROCEDURES` (docs/architecture/api-and-agents.md).
 */
export const DASHBOARD_ONLY = "a dashboard action, for a signed-in person";

/** An action on the current store. `scope.role` is the member permission it asks for. */
export const sessionStoreProcedure = (
  capability: string,
  scope: ProcedureScope,
  exclude: string = DASHBOARD_ONLY,
) => storeProcedure.meta({ capability, scope, actors: ["session"], mcp: { exclude } });

/** An action on the signed-in user's own account, whatever the store. */
export const sessionAccountProcedure = (capability: string, exclude: string = DASHBOARD_ONLY) =>
  accountProcedure.meta({ capability, account: true, actors: ["session"], mcp: { exclude } });
