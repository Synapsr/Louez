import type { AiContentSurface } from "@louez/api/contracts/ai-content-reports";

import { describeImageModel } from "@/lib/ai/image/provider";
import { describeAdvisorModel, describeChatModel } from "@/lib/ai/provider";

/**
 * `ApiPorts.aiModel`: the model behind each AI surface a member can report,
 * as this instance is configured when the report is made.
 */
export function aiModelOf(surface: AiContentSurface): string | null {
  switch (surface) {
    case "assistant_chat":
      return describeChatModel();
    case "advisor_test":
      return describeAdvisorModel();
    case "product_photo":
      return describeImageModel();
  }
}
