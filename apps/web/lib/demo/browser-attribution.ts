import { z } from "zod";
import { DEMO_VERTICAL_KEYS } from "./verticals/types";

// Only an explicit signup click can attribute a new account. No account or store ID
// comes from the browser. The short window covers the email or Google round trip.
export const DEMO_SIGNUP_COOKIE = "louez_demo_signup";
export const DEMO_SIGNUP_TTL = 30 * 60;
export const demoRunId = z.uuid();
const signup = z.object({
  demo_run_id: demoRunId,
  demo_vertical: z.enum(DEMO_VERTICAL_KEYS),
  demo_signup_placement: z.enum(["banner", "completed", "create", "contract", "page"]),
  clicked_at: z.number().int().positive(),
});

export type DemoSignupPlacement = z.infer<typeof signup>["demo_signup_placement"];

export function demoSignupProperties(value: string | undefined, now = Date.now()) {
  if (!value || value.length > 512) return {};
  try {
    const { clicked_at, ...attributes } = signup.parse(JSON.parse(decodeURIComponent(value)));
    const elapsed = now - clicked_at;
    if (elapsed < 0 || elapsed > DEMO_SIGNUP_TTL * 1000) return {};
    return { demo_version: "browser", ...attributes };
  } catch {
    return {};
  }
}
