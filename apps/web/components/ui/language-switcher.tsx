"use client";

import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { useState, useEffect } from "react";
import { locales, localeCountries, localeNames, Locale } from "@/i18n/config";
import { cn } from "@louez/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@louez/ui";
import { Button } from "@louez/ui";
import { CheckIcon, GlobeIcon } from "@louez/ui/icons";
import { CountryFlag } from "@louez/ui/icons/flags";
import { useTranslations } from "next-intl";

interface LanguageSwitcherProps {
  /** The only variant left; callers still name it. Defaults to "compact". */
  variant?: "compact";
  className?: string;
}

function LanguageFlag({ locale }: { locale: Locale }) {
  return (
    <CountryFlag
      country={localeCountries[locale]}
      countryName={localeNames[locale]}
      className="h-4 w-6 shrink-0 [&_img]:size-full [&_svg]:size-full"
    />
  );
}

function setLocaleCookie(locale: Locale) {
  document.cookie = `NEXT_LOCALE=${locale};path=/;max-age=31536000;samesite=lax`;
}

export function LanguageSwitcher({ className }: LanguageSwitcherProps) {
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleLocaleChange = (newLocale: Locale) => {
    if (newLocale === locale) return;
    setLocaleCookie(newLocale);
    router.refresh();
  };

  if (!mounted) {
    return (
      <Button variant="ghost" className={cn("gap-m", className)}>
        <LanguageFlag locale={locale} />
        <span className="text-body-s uppercase">{locale}</span>
      </Button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" className={cn("gap-m", className)} />}>
        <LanguageFlag locale={locale} />
        <span className="text-body-s uppercase">{locale}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {locales.map((loc) => (
          <DropdownMenuItem
            key={loc}
            onClick={() => handleLocaleChange(loc)}
            className={cn("gap-m cursor-pointer", locale === loc && "bg-accent")}
          >
            <LanguageFlag locale={loc} />
            <span>{localeNames[loc]}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function LanguageMenuSub() {
  const locale = useLocale() as Locale;
  const router = useRouter();
  const t = useTranslations("common.language");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleLocaleChange = (newLocale: Locale) => {
    if (newLocale === locale) return;
    setLocaleCookie(newLocale);
    router.refresh();
  };

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <GlobeIcon />
        <span className="flex-1">{t("label")}</span>
        {/* The current language, read without opening the submenu. */}
        <span className="text-muted-foreground text-body-m font-regular">
          {localeNames[locale]}
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-48">
        {locales.map((loc) => (
          <DropdownMenuItem
            key={loc}
            aria-label={localeNames[loc]}
            aria-pressed={locale === loc}
            onClick={() => handleLocaleChange(loc)}
            className="cursor-pointer"
          >
            <LanguageFlag locale={loc} />
            <span>{localeNames[loc]}</span>
            {mounted && locale === loc && <CheckIcon className="ml-auto h-4 w-4" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
