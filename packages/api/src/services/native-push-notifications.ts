import type { Database } from "@louez/db";
import type { RegisterNativePushInput } from "@louez/validations";

// Contract only: the storage and the Expo sender are implemented next.

/** Upserts the push token of one phone for the current user and store. */
export async function registerNativePushToken(_params: {
  db: Database;
  userId: string;
  storeId: string;
  input: RegisterNativePushInput;
}): Promise<{ success: true }> {
  throw new Error("Native push registration is not implemented yet");
}

/** Removes every token of one phone for the current user. */
export async function unregisterNativePushToken(_params: {
  db: Database;
  userId: string;
  installationId: string;
}): Promise<{ success: true }> {
  throw new Error("Native push registration is not implemented yet");
}
