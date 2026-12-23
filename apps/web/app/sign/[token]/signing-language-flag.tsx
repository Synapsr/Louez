import { CountryFlag } from "@louez/ui/icons/flags";

import { localeCountries, localeNames, type Locale } from "@/i18n/config";

/** A language's flag, named for screen readers. */
export const SigningLanguageFlag = ({ locale }: { locale: Locale }) => (
  <CountryFlag
    country={localeCountries[locale]}
    countryName={localeNames[locale]}
    className="h-4 w-6 shrink-0 [&_img]:size-full [&_svg]:size-full"
  />
);
