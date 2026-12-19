"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { authClient } from "@louez/auth/client";
import { forgetNativePushDevice } from "@/lib/native/sign-out";
import { LogOut, Store, ChevronDown, Shield } from "lucide-react";

import { Button } from "@louez/ui";
import { Logo, LogoIcon } from "@louez/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@louez/ui";
import { ThemeToggle } from "@/components/dashboard/theme-toggle";
import { useInstanceConfig } from "@/components/instance-provider";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@louez/ui";
import { setCurrentStoreAction } from "../actions";

interface StoreWithRole {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  role: "owner" | "member" | "platform_admin";
}

interface MultiStoreHeaderProps {
  stores: StoreWithRole[];
  userEmail: string;
  userImage?: string | null;
  isPlatformAdmin?: boolean;
  readOnly?: boolean;
}

export function MultiStoreHeader({
  stores,
  userEmail,
  userImage,
  isPlatformAdmin,
  readOnly = false,
}: MultiStoreHeaderProps) {
  const t = useTranslations("dashboard.multiStore");
  const tAuth = useTranslations("auth");
  const tSettings = useTranslations("dashboard.settings.accountSettings");
  // The platform admin area is billing only (app/admin): absent when billing is off.
  const { billingEnabled } = useInstanceConfig();
  const router = useRouter();
  const initials = userEmail.slice(0, 2).toUpperCase();

  const handleStoreSelect = async (storeId: string) => {
    if (readOnly) return;
    await setCurrentStoreAction(storeId);
    router.push("/dashboard");
    router.refresh();
  };

  return (
    // Sits on the page's blue ground, like the dashboard's sidebar brand row.
    <header className="bg-sidebar/85 supports-[backdrop-filter]:bg-sidebar/70 sticky top-0 z-50 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-m px-l sm:px-xxl lg:px-[calc(var(--space-xxl)*4/3)]">
        {/* Logo */}
        <div className="flex min-w-0 items-center gap-xl sm:gap-xxl">
          <Link
            href="/multi-store"
            aria-label={t("title")}
            prefetch={readOnly ? false : undefined}
            onClick={readOnly ? (event) => event.preventDefault() : undefined}
            className="focus-visible:ring-ring/40 flex shrink-0 items-center gap-m corner-m outline-hidden focus-visible:ring-[3px]"
          >
            {/* Phones get the monogram, as in the dashboard's top bar. */}
            <LogoIcon size={26} className="size-[26px] sm:hidden" />
            <Logo className="hidden h-6 w-auto sm:block" />
          </Link>
          <span className="text-muted-foreground hidden truncate text-body-m font-medium sm:inline">
            {t("title")}
          </span>
        </div>

        {/* Right side */}
        <div className="flex shrink-0 items-center gap-xs sm:gap-m" inert={readOnly || undefined}>
          {/* Quick store access */}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  aria-label={t("goToAStore")}
                  className="gap-xs max-sm:in-[.theme-lagon]:gap-xs max-sm:in-[.theme-lagon]:px-l"
                />
              }
            >
              <Store className="h-4 w-4" />
              <span className="hidden sm:inline">{t("goToAStore")}</span>
              <ChevronDown className="h-3 w-3 opacity-50" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {stores.map((store) => (
                <DropdownMenuItem
                  key={store.id}
                  onClick={() => handleStoreSelect(store.id)}
                  className="cursor-pointer"
                >
                  <Avatar className="mr-m h-6 w-6">
                    <AvatarImage src={store.logoUrl || undefined} alt={store.name} />
                    <AvatarFallback className="text-body-s">
                      {store.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <span className="truncate">{store.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Theme toggle */}
          <ThemeToggle />

          {/* Language */}
          <LanguageSwitcher
            variant="compact"
            className="max-sm:in-[.theme-lagon]:gap-s max-sm:in-[.theme-lagon]:px-m"
          />

          {/* User menu */}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon" className="corner-full" />}
            >
              <Avatar className="h-8 w-8">
                <AvatarImage src={userImage || undefined} />
                <AvatarFallback className="bg-primary/10 text-primary text-body-s font-medium">
                  {initials}
                </AvatarFallback>
              </Avatar>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <div className="px-m py-s">
                <p className="text-body-m font-medium truncate">{userEmail}</p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                render={<Link href="/dashboard/account" className="cursor-pointer" />}
              >
                {tSettings("title")}
              </DropdownMenuItem>
              {isPlatformAdmin && billingEnabled && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem render={<Link href="/admin" className="cursor-pointer" />}>
                    <Shield className="mr-m h-4 w-4" />
                    {tSettings("administration")}
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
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
                className="text-destructive cursor-pointer"
              >
                <LogOut className="h-4 w-4 mr-m" />
                {tAuth("logout")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
