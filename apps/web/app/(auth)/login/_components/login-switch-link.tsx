"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { useTranslations } from "next-intl";

import { type AuthMode, authDoorHref } from "./util.auth-door";

/** « Pas encore de compte ? Créer ma boutique » and back, with the query kept. */
export const LoginSwitchLink = ({ mode }: { mode: AuthMode }) => {
  const t = useTranslations("auth");
  const searchParams = useSearchParams();
  const href = authDoorHref(
    mode === "login" ? "/signup" : "/login",
    new URLSearchParams(searchParams.toString()),
  );

  return (
    <p className="text-muted-foreground text-center text-body-m">
      {t(mode === "login" ? "noAccountYet" : "alreadyHaveAccount")}{" "}
      <Link
        href={href}
        // A 44px tap area on a touch screen, without moving the line.
        className="text-foreground hover:text-primary relative font-medium underline underline-offset-4 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-3.5"
      >
        {t(mode === "login" ? "signupLink" : "login")}
      </Link>
    </p>
  );
};
