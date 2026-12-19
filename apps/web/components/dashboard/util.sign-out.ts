import { authClient } from "@louez/auth/client";

/** Ends the session, then a full load of the login page: nothing of the store stays in memory. */
export const signOutToLogin = () =>
  authClient.signOut({
    fetchOptions: {
      onSuccess: () => {
        window.location.href = "/login";
      },
    },
  });
