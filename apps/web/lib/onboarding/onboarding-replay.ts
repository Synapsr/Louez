import { cookies } from "next/headers";

/**
 * Replaying the onboarding on an existing store, in development only: the team walks
 * through every step again (reeent intro, profile and source included) without
 * creating an account each time. Answers are saved like a real run, on the active store.
 * Set by /dev/onboarding-replay, for an hour.
 */
export const ONBOARDING_REPLAY_COOKIE = "louez-onboarding-replay";
export const ONBOARDING_REPLAY_MAX_AGE_S = 60 * 60;

export const isOnboardingReplayAvailable = () => process.env.NODE_ENV === "development";

export async function isOnboardingReplay(): Promise<boolean> {
  if (!isOnboardingReplayAvailable()) return false;
  const cookieStore = await cookies();
  return cookieStore.get(ONBOARDING_REPLAY_COOKIE)?.value === "1";
}
