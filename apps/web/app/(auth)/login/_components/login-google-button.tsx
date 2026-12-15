"use client";

import { useTranslations } from "next-intl";

import { Button, Separator } from "@louez/ui";
import { cn } from "@louez/utils";

import { GoogleIcon } from "@/components/shared/google-icon";

import { LoginLastUsedBadge } from "./login-last-used-badge";

interface LoginGoogleButtonProps {
  onClick: () => void;
  disabled: boolean;
  lastUsed: boolean;
  /** Restyles the button, as the sign-in opened from reeent does. */
  className?: string;
}

/** « ou », then « Continuer avec Google », under the form of an entry step. */
export const LoginGoogleButton = ({
  onClick,
  disabled,
  lastUsed,
  className,
}: LoginGoogleButtonProps) => {
  const t = useTranslations("auth");
  return (
    <>
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <Separator className="w-full" />
        </div>
        <div className="relative flex justify-center text-body-s uppercase">
          <span className="bg-card text-muted-foreground px-l">{t("or")}</span>
        </div>
      </div>

      <Button
        variant="outline"
        className={cn("h-12 w-full text-body-l font-medium", className)}
        onClick={onClick}
        disabled={disabled}
      >
        <GoogleIcon className="mr-l h-5 w-5" />
        {t("continueWithGoogle")}
        {lastUsed && (
          <span className="ml-m">
            <LoginLastUsedBadge />
          </span>
        )}
      </Button>
    </>
  );
};
