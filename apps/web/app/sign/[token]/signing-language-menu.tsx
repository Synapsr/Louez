"use client";

import { useRouter } from "next/navigation";

import { Button, Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@louez/ui";

import { localeNames, locales, type Locale } from "@/i18n/config";

import { SigningLanguageFlag } from "./signing-language-flag";

interface SigningLanguageMenuProps {
  /** The link's page, opened again in the language chosen. */
  path: string;
  locale: Locale;
  label: string;
}

/** The page's language, chosen by the customer: the document follows it. */
export const SigningLanguageMenu = ({ path, locale, label }: SigningLanguageMenuProps) => {
  const router = useRouter();
  return (
    <Menu>
      <MenuTrigger render={<Button variant="ghost" className="gap-m" aria-label={label} />}>
        <SigningLanguageFlag locale={locale} />
        <span className="text-body-s uppercase">{locale}</span>
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuRadioGroup
          value={locale}
          onValueChange={(value) => router.replace(`${path}?lang=${value}`)}
        >
          {locales.map((option) => (
            <MenuRadioItem key={option} value={option} closeOnClick className="gap-m">
              <SigningLanguageFlag locale={option} />
              {localeNames[option]}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
};
