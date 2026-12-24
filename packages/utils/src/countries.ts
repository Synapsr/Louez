// The countries a store can be set up in

export interface Country {
  code: string; // ISO 3166-1 alpha-2
}

// Sorted alphabetically by country code for easy lookup
export const SUPPORTED_COUNTRIES: Country[] = [
  // Europe
  { code: "AT" },
  { code: "BE" },
  { code: "CH" },
  { code: "CZ" },
  { code: "DE" },
  { code: "DK" },
  { code: "ES" },
  { code: "FI" },
  { code: "FR" },
  { code: "GB" },
  { code: "GR" },
  { code: "HR" },
  { code: "HU" },
  { code: "IE" },
  { code: "IT" },
  { code: "LU" },
  { code: "MC" },
  { code: "NL" },
  { code: "NO" },
  { code: "PL" },
  { code: "PT" },
  { code: "RO" },
  { code: "SE" },

  // North America
  { code: "CA" },
  { code: "MX" },
  { code: "US" },

  // South America
  { code: "AR" },
  { code: "BR" },
  { code: "CL" },
  { code: "CO" },

  // Asia Pacific
  { code: "AU" },
  { code: "CN" },
  { code: "HK" },
  { code: "IN" },
  { code: "JP" },
  { code: "KR" },
  { code: "MY" },
  { code: "NZ" },
  { code: "PH" },
  { code: "SG" },
  { code: "TH" },
  { code: "TW" },
  { code: "VN" },

  // Middle East & Africa
  { code: "AE" },
  { code: "IL" },
  { code: "MA" },
  { code: "SA" },
  { code: "ZA" },
];

// Sort by translated name for display (will be sorted at runtime)
export function getCountriesSortedByName(locale: string = "fr"): Country[] {
  return [...SUPPORTED_COUNTRIES].sort((a, b) => {
    const nameA = getCountryName(a.code, locale);
    const nameB = getCountryName(b.code, locale);
    return nameA.localeCompare(nameB, locale);
  });
}

export function getCountryByCode(code: string): Country | undefined {
  return SUPPORTED_COUNTRIES.find((c) => c.code === code);
}

export function getCountryName(code: string, locale: string = "fr"): string {
  try {
    const regionNames = new Intl.DisplayNames([locale], { type: "region" });
    return regionNames.of(code) || code;
  } catch {
    // Fallback to code if Intl API fails
    return code;
  }
}
