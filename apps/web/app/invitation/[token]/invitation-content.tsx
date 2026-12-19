"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { ORPCError } from "@orpc/client";
import Link from "next/link";
import { CheckCircle, XCircle, Clock, Mail, AlertTriangle, LogIn, UserPlus } from "lucide-react";
import { toastManager } from "@louez/ui";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, AlertTitle } from "@louez/ui";
import { Button } from "@louez/ui";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@louez/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@louez/ui";
import { Input } from "@louez/ui";
import { Label } from "@louez/ui";
import { authClient } from "@louez/auth/client";
import { forgetNativePushDevice } from "@/lib/native/sign-out";

import { orpc } from "@/lib/orpc/react";

type InvitationType = "ready" | "login_required" | "email_mismatch" | "expired" | "used";

interface InvitationContentProps {
  type: InvitationType;
  storeName: string;
  storeLogoUrl?: string | null;
  inviterName?: string;
  invitedEmail?: string;
  currentEmail?: string;
  token?: string;
  needsName?: boolean;
}

export function InvitationContent({
  type,
  storeName,
  storeLogoUrl,
  inviterName,
  invitedEmail,
  currentEmail,
  token,
  needsName,
}: InvitationContentProps) {
  const router = useRouter();
  const t = useTranslations("invitation");
  const [name, setName] = useState("");

  const acceptMutation = useMutation(
    orpc.dashboard.team.acceptInvitation.mutationOptions({
      onSuccess: () => {
        toastManager.add({ title: t("joinedTeam"), type: "success" });
        router.push("/dashboard");
      },
      onError: (error) => {
        const data =
          error instanceof ORPCError
            ? (error.data as { code?: unknown; i18nKey?: unknown } | undefined)
            : undefined;
        // Signed out since the page opened: sign in again, as the page asks.
        if (data?.code === "UNAUTHENTICATED") {
          toastManager.add({ title: t("loginRequired"), type: "error" });
          router.refresh();
          return;
        }
        // The procedure names the page's own message (`invitation.errors.*`).
        const i18nKey = data?.i18nKey;
        const key =
          typeof i18nKey === "string" && i18nKey.startsWith("invitation.")
            ? i18nKey.slice("invitation.".length)
            : "errors.invalid";
        toastManager.add({ title: t.has(key) ? t(key) : t("errors.invalid"), type: "error" });
      },
    }),
  );
  const isPending = acceptMutation.isPending;

  const handleAccept = () => {
    if (!token) return;
    acceptMutation.mutate({ token, name: name || undefined });
  };

  const getInitial = (value: string) => value.charAt(0).toUpperCase();

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-xl">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-xl">
            <Avatar className="h-16 w-16">
              <AvatarImage src={storeLogoUrl || undefined} />
              <AvatarFallback className="bg-primary/10 text-primary text-body-xl font-heavy">
                {getInitial(storeName)}
              </AvatarFallback>
            </Avatar>
          </div>
          <CardTitle render={<h1 />} className="text-body-xl">
            {storeName}
          </CardTitle>
          {(type === "ready" || type === "login_required") && (
            <CardDescription>{t("inviteToJoin", { name: inviterName || "" })}</CardDescription>
          )}
        </CardHeader>

        <CardContent className="space-y-xl">
          {type === "ready" && (
            <div className="space-y-xl">
              <Alert variant="success">
                <CheckCircle />
                <AlertDescription>{t("readyToJoin", { storeName })}</AlertDescription>
              </Alert>
              {needsName && (
                <div className="space-y-m">
                  <Label htmlFor="name">{t("nameLabel")}</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t("namePlaceholder")}
                    disabled={isPending}
                    autoFocus
                  />
                </div>
              )}
              <p className="text-body-m text-muted-foreground text-center">
                {t("accessDescription")}
              </p>
            </div>
          )}

          {type === "login_required" && (
            <Alert variant="info">
              <Mail />
              <AlertTitle>{invitedEmail}</AlertTitle>
              <AlertDescription>{t("loginRequired")}</AlertDescription>
            </Alert>
          )}

          {type === "email_mismatch" && (
            <div className="space-y-xl">
              <Alert variant="warning">
                <AlertTriangle />
                <AlertTitle>{t("emailMismatchTitle")}</AlertTitle>
                <AlertDescription>
                  {t("emailMismatchDescription", {
                    invitedEmail: invitedEmail || "",
                    currentEmail: currentEmail || "",
                  })}
                </AlertDescription>
              </Alert>
              <p className="text-body-m text-muted-foreground text-center">
                {t("emailMismatchHint")}
              </p>
            </div>
          )}

          {type === "expired" && (
            <Alert variant="warning">
              <Clock />
              <AlertTitle>{t("expiredTitle")}</AlertTitle>
              <AlertDescription>{t("expiredDescription")}</AlertDescription>
            </Alert>
          )}

          {type === "used" && (
            <Alert variant="default">
              <XCircle />
              <AlertTitle>{t("usedTitle")}</AlertTitle>
              <AlertDescription>{t("usedDescription")}</AlertDescription>
            </Alert>
          )}
        </CardContent>

        <CardFooter className="flex flex-col gap-l">
          {type === "ready" && (
            <Button
              onClick={handleAccept}
              disabled={isPending || (needsName && !name.trim())}
              className="w-full"
              size="lg"
            >
              <UserPlus className="mr-m h-4 w-4" />
              {isPending ? t("accepting") : t("acceptInvitation")}
            </Button>
          )}

          {type === "login_required" && (
            <>
              <Button
                className="w-full"
                size="lg"
                render={<Link href={`/login?callbackUrl=/invitation/${token}`} />}
              >
                <LogIn className="mr-m h-4 w-4" />
                {t("login")}
              </Button>
              <p className="text-body-s text-center text-muted-foreground">{t("loginHint")}</p>
            </>
          )}

          {type === "email_mismatch" && (
            <Button
              variant="outline"
              className="w-full"
              onClick={async () => {
                // Inside the Louez app, this phone stops receiving the account's notifications.
                await forgetNativePushDevice();
                await authClient.signOut({
                  fetchOptions: {
                    onSuccess: () => {
                      window.location.href = "/login";
                    },
                  },
                });
              }}
            >
              {t("logout")}
            </Button>
          )}

          {(type === "expired" || type === "used") && (
            <Button variant="outline" className="w-full" render={<Link href="/" />}>
              {t("backToHome")}
            </Button>
          )}
        </CardFooter>
      </Card>
    </div>
  );
}
