"use client";

import { useEffect, useState } from "react";

import type { SignupOrigin } from "@/lib/utils/signup-origin";

import { LoginEmailStep } from "./login-email-step";
import { LoginNewPasswordStep } from "./login-new-password-step";
import { LoginOtpStep } from "./login-otp-step";
import { LoginPasswordStep } from "./login-password-step";
import { LoginResetRequestStep } from "./login-reset-request-step";
import type { SignInMethods } from "./sign-in-methods";
import type { AuthMode } from "./util.auth-door";
import { type LastSignInMethod, resolveInitialLoginStep } from "./util.last-sign-in-method";
import {
  forgetPendingSignInCode,
  pendingSignInCodeStorage,
  readPendingSignInCode,
  rememberPendingSignInCode,
} from "./util.pending-sign-in-code";

type LoginStep =
  | { name: "password" | "email" }
  | { name: "otp"; email: string }
  // Forgot password: e-mail → 6-digit code → new password → signed in.
  | { name: "resetRequest" }
  | { name: "resetCode"; email: string }
  | { name: "resetPassword"; email: string; otp: string };

interface LoginFormProps {
  mode: AuthMode;
  methods: SignInMethods;
  /** Read on the server from Better Auth's last-used cookie: the first render already knows it. */
  lastMethod: LastSignInMethod | null;
  passkeyOrigin: string | null;
  /** Only the entry step is co-branded; later steps stay focused on the code. */
  signupOrigin: SignupOrigin | null;
}

export const LoginForm = ({
  mode,
  methods,
  lastMethod,
  passkeyOrigin,
  signupOrigin,
}: LoginFormProps) => {
  // Null until the visitor navigates: the entry step follows the door and the last method.
  const [selectedStep, setSelectedStep] = useState<LoginStep | null>(null);
  const step = selectedStep ?? { name: resolveInitialLoginStep(mode, methods, lastMethod) };
  const entry = { mode, methods, lastMethod, passkeyOrigin, signupOrigin };

  // A code already sent outlives a reload, or the phone closing the app while the person
  // reads their e-mail: the form opens on it again instead of asking for a new one.
  useEffect(() => {
    if (!methods.emailOtp) return;
    const email = readPendingSignInCode(pendingSignInCodeStorage());
    if (email) setSelectedStep((current) => current ?? { name: "otp", email });
  }, [methods.emailOtp]);

  if (step.name === "otp") {
    return (
      <LoginOtpStep
        email={step.email}
        onUseDifferentEmail={() => {
          forgetPendingSignInCode(pendingSignInCodeStorage());
          setSelectedStep({ name: "email" });
        }}
      />
    );
  }

  if (step.name === "resetRequest") {
    return (
      <LoginResetRequestStep
        emailDelivery={methods.emailOtp}
        onCodeSent={(email) => setSelectedStep({ name: "resetCode", email })}
        onBack={() => setSelectedStep({ name: "password" })}
      />
    );
  }

  if (step.name === "resetCode") {
    const { email } = step;

    return (
      <LoginOtpStep
        email={email}
        flow={{
          purpose: "forget-password",
          onVerified: (otp) => setSelectedStep({ name: "resetPassword", email, otp }),
        }}
        onUseDifferentEmail={() => setSelectedStep({ name: "resetRequest" })}
      />
    );
  }

  if (step.name === "resetPassword") {
    return (
      <LoginNewPasswordStep
        email={step.email}
        otp={step.otp}
        onRequestNewCode={() => setSelectedStep({ name: "resetRequest" })}
      />
    );
  }

  if (step.name === "password") {
    return (
      <LoginPasswordStep
        {...entry}
        passwordMode={mode === "signup" && methods.password === "primary" ? "signUp" : "signIn"}
        onForgotPassword={() => setSelectedStep({ name: "resetRequest" })}
        onUseEmailCode={methods.emailOtp ? () => setSelectedStep({ name: "email" }) : undefined}
      />
    );
  }

  return (
    <LoginEmailStep
      {...entry}
      onUsePassword={methods.password ? () => setSelectedStep({ name: "password" }) : undefined}
      onOtpSent={(email) => {
        rememberPendingSignInCode(pendingSignInCodeStorage(), email);
        setSelectedStep({ name: "otp", email });
      }}
    />
  );
};
