import { authClient } from "@louez/auth/client";

import { forgetNativePushDevice } from "@/lib/native/sign-out";

/**
 * Ends the session, then a full load of the login page: nothing of the store
 * stays in memory. Inside the Louez app, this phone first stops receiving the
 * account's notifications.
 */
export const signOutToLogin = async () => {
  await forgetNativePushDevice();
  return authClient.signOut({
    fetchOptions: {
      onSuccess: () => {
        window.location.href = "/login";
      },
    },
  });
};
