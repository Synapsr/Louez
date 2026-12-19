import { authClient } from "@louez/auth/client";
import { SUPERSEDED, runPasskeyCeremony } from "@/components/auth/util.passkey-ceremony";
import { forgetNativePushDevice } from "@/lib/native/sign-out";
import { createAuthMutationError, getAuthErrorCode } from "@/lib/utils/util.auth-error";

const assertSuccess = (result: { data?: unknown; error?: unknown }): void => {
  if (result.error || !result.data) {
    throw createAuthMutationError(getAuthErrorCode(result.error));
  }
};

export const passkeyMutations = {
  register: () => ({
    mutationFn: async () => {
      // Let the browser choose its passkey provider; the account email labels the credential.
      const result = await authClient.passkey.addPasskey();
      assertSuccess(result);
    },
  }),
  signIn: () => ({
    mutationFn: async () => {
      // Queued behind the passkey offered in the e-mail field (components/auth/util.passkey-ceremony.ts).
      const { result } = runPasskeyCeremony(() => authClient.signIn.passkey());
      const outcome = await result;
      if (outcome === SUPERSEDED) throw createAuthMutationError("ERROR_CEREMONY_ABORTED");
      assertSuccess(outcome);
    },
  }),
  remove: () => ({
    mutationFn: async (id: string) => {
      assertSuccess(await authClient.passkey.deletePasskey({ id }));
    },
  }),
  reauthenticate: () => ({
    mutationFn: async () => {
      await forgetNativePushDevice();
      assertSuccess(await authClient.signOut());
      window.location.assign("/login?callbackUrl=%2Fdashboard%2Faccount");
    },
  }),
};
