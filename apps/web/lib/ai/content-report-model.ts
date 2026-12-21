import type { AiContentOrigin } from "@louez/api/contracts/ai-content-reports";

import { isImageBackgroundRemovalEnabled } from "@/lib/ai/image/background-removal";
import { describeImageModel } from "@/lib/ai/image/provider";
import { describeAdvisorModel, describeChatModel } from "@/lib/ai/provider";
import { getLiveModel, getPhoneBackendModel, isLiveConfigured } from "@/lib/voice/config";

/**
 * `ApiPorts.aiModel`: the model behind reported AI content, as this instance
 * is configured when the report is made.
 * - A photo's background is cut out by rembg, the instance's own service
 *   (AI_IMAGE_BACKGROUND_REMOVAL_URL), not by a provider's model; an
 *   enhanced photo is made by GPT Image, then cut out by rembg.
 * - A call is answered by the voice relay's live model, which hands its
 *   tools to a backend model.
 */
export function aiModelOf(origin: AiContentOrigin): string | null {
  switch (origin.surface) {
    case "assistant_chat":
      return describeChatModel();
    case "advisor_test":
      return describeAdvisorModel();
    case "advisor_conversation":
      if (origin.channel === "web") return describeAdvisorModel();
      if (origin.channel === "phone") return describePhoneModel();
      return null;
    case "product_photo": {
      const rembg = isImageBackgroundRemovalEnabled() ? "rembg" : null;
      if (origin.operation === "remove-background") return rembg;
      const enhancer = describeImageModel();
      return enhancer && rembg ? `${enhancer}, then ${rembg}` : enhancer;
    }
  }
}

function describePhoneModel(): string | null {
  if (!isLiveConfigured()) return null;
  return `${getLiveModel()} (voice), ${getPhoneBackendModel()} (tools)`;
}
