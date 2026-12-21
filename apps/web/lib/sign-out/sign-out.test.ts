import assert from "node:assert/strict";
import { test } from "node:test";

import type { NativePushRelease } from "@/lib/native/sign-out";

import { endAccountSessionWith } from "./sign-out";

const recorder = (release: NativePushRelease | null = null) => {
  const steps: string[] = [];
  const end = endAccountSessionWith({
    releaseNativePush: async () => {
      steps.push("release");
      return release;
    },
    settleNativePush: (_release, signedOut) => {
      steps.push(signedOut ? "forget push records" : "keep push choices");
    },
    clearBrowserState: () => {
      steps.push("clear browser");
    },
  });
  return { steps, end };
};

test("the phone is released first; once signed out, the device forgets the account", async () => {
  const { steps, end } = recorder();
  const result = await end(
    async () => {
      steps.push("sign out");
      return { error: null };
    },
    (answer) => !answer.error,
  );
  assert.deepEqual(result, { error: null });
  assert.deepEqual(steps, ["release", "sign out", "forget push records", "clear browser"]);
});

test("a failed sign-out keeps the push choices and the browser's state", async () => {
  const { steps, end } = recorder();
  const result = await end(
    async () => ({ error: { message: "offline" } }),
    (answer) => !answer.error,
  );
  assert.deepEqual(result, { error: { message: "offline" } });
  assert.deepEqual(steps, ["release", "keep push choices"]);
});

test("a sign-out that throws keeps them too, and the error reaches the caller", async () => {
  const { steps, end } = recorder();
  await assert.rejects(
    end(
      async () => {
        throw new Error("network");
      },
      () => true,
    ),
    /network/,
  );
  assert.deepEqual(steps, ["release", "keep push choices"]);
});
