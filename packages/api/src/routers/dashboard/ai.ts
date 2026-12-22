import { reportAiContentInput, reportAiContentOutput } from "../../contracts/ai-content-reports";
import { storeProcedure } from "../../platform/procedures";
import { reportAiContent } from "../../services/ai-content-reports";

/**
 * Reports AI-generated content the person saw in the dashboard (an assistant
 * answer, an AI photo, the advisor's test) to the team that runs Louez. A
 * person in a session reports what they saw: never a key, an OAuth or MCP
 * connection, nor the in-app assistant, and not exposed.
 */
const reportContent = storeProcedure
  .meta({
    capability: "ai.reportContent",
    actors: ["session"],
    // Every member who sees an AI answer may report it. Only a session calls
    // it, so no connection's scope is ever read: the domain is the store's.
    scope: { domain: "stores", level: "write", role: "read" },
    mcp: { exclude: "a person reports what an AI showed them in the dashboard" },
  })
  .input(reportAiContentInput)
  .output(reportAiContentOutput)
  .handler(({ context, input }) =>
    reportAiContent(
      {
        store: { id: context.store.id, name: context.store.name, slug: context.store.slug },
        userId: context.actor.credential.userId,
        email: context.actor.credential.email,
      },
      input,
      context.ports,
    ),
  );

export const dashboardAiRouter = {
  reportContent,
};
