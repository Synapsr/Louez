// Countries and their names

export interface Country {
  code: string; // ISO 3166-1 alpha-2
}

/**
 * Every country and territory a store, a customer or a pickup point can be in, by code.
 * The overseas territories whose companies are registered in France (Guadeloupe, Réunion…)
 * are France here: its company number, legal notices and invoices are theirs. Their time
 * zones are in `COUNTRY_TIMEZONES` (country-timezones.ts). Where an instance takes stores is
 * narrower on Louez Cloud (`storeRegions`, store-regions.ts).
 */
export const SUPPORTED_COUNTRIES: Country[] = [
  { code: "AD" }, // Andorra
  { code: "AE" }, // United Arab Emirates
  { code: "AF" }, // Afghanistan
  { code: "AG" }, // Antigua & Barbuda
  { code: "AI" }, // Anguilla
  { code: "AL" }, // Albania
  { code: "AM" }, // Armenia
  { code: "AO" }, // Angola
  { code: "AR" }, // Argentina
  { code: "AS" }, // American Samoa
  { code: "AT" }, // Austria
  { code: "AU" }, // Australia
  { code: "AW" }, // Aruba
  { code: "AX" }, // Åland Islands
  { code: "AZ" }, // Azerbaijan
  { code: "BA" }, // Bosnia & Herzegovina
  { code: "BB" }, // Barbados
  { code: "BD" }, // Bangladesh
  { code: "BE" }, // Belgium
  { code: "BF" }, // Burkina Faso
  { code: "BG" }, // Bulgaria
  { code: "BH" }, // Bahrain
  { code: "BI" }, // Burundi
  { code: "BJ" }, // Benin
  { code: "BM" }, // Bermuda
  { code: "BN" }, // Brunei
  { code: "BO" }, // Bolivia
  { code: "BQ" }, // Caribbean Netherlands
  { code: "BR" }, // Brazil
  { code: "BS" }, // Bahamas
  { code: "BT" }, // Bhutan
  { code: "BW" }, // Botswana
  { code: "BY" }, // Belarus
  { code: "BZ" }, // Belize
  { code: "CA" }, // Canada
  { code: "CC" }, // Cocos (Keeling) Islands
  { code: "CD" }, // Congo - Kinshasa
  { code: "CF" }, // Central African Republic
  { code: "CG" }, // Congo - Brazzaville
  { code: "CH" }, // Switzerland
  { code: "CI" }, // Côte d’Ivoire
  { code: "CK" }, // Cook Islands
  { code: "CL" }, // Chile
  { code: "CM" }, // Cameroon
  { code: "CN" }, // China
  { code: "CO" }, // Colombia
  { code: "CR" }, // Costa Rica
  { code: "CU" }, // Cuba
  { code: "CV" }, // Cape Verde
  { code: "CW" }, // Curaçao
  { code: "CX" }, // Christmas Island
  { code: "CY" }, // Cyprus
  { code: "CZ" }, // Czechia
  { code: "DE" }, // Germany
  { code: "DJ" }, // Djibouti
  { code: "DK" }, // Denmark
  { code: "DM" }, // Dominica
  { code: "DO" }, // Dominican Republic
  { code: "DZ" }, // Algeria
  { code: "EC" }, // Ecuador
  { code: "EE" }, // Estonia
  { code: "EG" }, // Egypt
  { code: "EH" }, // Western Sahara
  { code: "ER" }, // Eritrea
  { code: "ES" }, // Spain
  { code: "ET" }, // Ethiopia
  { code: "FI" }, // Finland
  { code: "FJ" }, // Fiji
  { code: "FK" }, // Falkland Islands
  { code: "FM" }, // Micronesia
  { code: "FO" }, // Faroe Islands
  { code: "FR" }, // France
  { code: "GA" }, // Gabon
  { code: "GB" }, // United Kingdom
  { code: "GD" }, // Grenada
  { code: "GE" }, // Georgia
  { code: "GG" }, // Guernsey
  { code: "GH" }, // Ghana
  { code: "GI" }, // Gibraltar
  { code: "GL" }, // Greenland
  { code: "GM" }, // Gambia
  { code: "GN" }, // Guinea
  { code: "GQ" }, // Equatorial Guinea
  { code: "GR" }, // Greece
  { code: "GT" }, // Guatemala
  { code: "GU" }, // Guam
  { code: "GW" }, // Guinea-Bissau
  { code: "GY" }, // Guyana
  { code: "HK" }, // Hong Kong SAR China
  { code: "HN" }, // Honduras
  { code: "HR" }, // Croatia
  { code: "HT" }, // Haiti
  { code: "HU" }, // Hungary
  { code: "ID" }, // Indonesia
  { code: "IE" }, // Ireland
  { code: "IL" }, // Israel
  { code: "IM" }, // Isle of Man
  { code: "IN" }, // India
  { code: "IO" }, // British Indian Ocean Territory
  { code: "IQ" }, // Iraq
  { code: "IR" }, // Iran
  { code: "IS" }, // Iceland
  { code: "IT" }, // Italy
  { code: "JE" }, // Jersey
  { code: "JM" }, // Jamaica
  { code: "JO" }, // Jordan
  { code: "JP" }, // Japan
  { code: "KE" }, // Kenya
  { code: "KG" }, // Kyrgyzstan
  { code: "KH" }, // Cambodia
  { code: "KI" }, // Kiribati
  { code: "KM" }, // Comoros
  { code: "KN" }, // St. Kitts & Nevis
  { code: "KP" }, // North Korea
  { code: "KR" }, // South Korea
  { code: "KW" }, // Kuwait
  { code: "KY" }, // Cayman Islands
  { code: "KZ" }, // Kazakhstan
  { code: "LA" }, // Laos
  { code: "LB" }, // Lebanon
  { code: "LC" }, // St. Lucia
  { code: "LI" }, // Liechtenstein
  { code: "LK" }, // Sri Lanka
  { code: "LR" }, // Liberia
  { code: "LS" }, // Lesotho
  { code: "LT" }, // Lithuania
  { code: "LU" }, // Luxembourg
  { code: "LV" }, // Latvia
  { code: "LY" }, // Libya
  { code: "MA" }, // Morocco
  { code: "MC" }, // Monaco
  { code: "MD" }, // Moldova
  { code: "ME" }, // Montenegro
  { code: "MG" }, // Madagascar
  { code: "MH" }, // Marshall Islands
  { code: "MK" }, // North Macedonia
  { code: "ML" }, // Mali
  { code: "MM" }, // Myanmar (Burma)
  { code: "MN" }, // Mongolia
  { code: "MO" }, // Macao SAR China
  { code: "MP" }, // Northern Mariana Islands
  { code: "MR" }, // Mauritania
  { code: "MS" }, // Montserrat
  { code: "MT" }, // Malta
  { code: "MU" }, // Mauritius
  { code: "MV" }, // Maldives
  { code: "MW" }, // Malawi
  { code: "MX" }, // Mexico
  { code: "MY" }, // Malaysia
  { code: "MZ" }, // Mozambique
  { code: "NA" }, // Namibia
  { code: "NC" }, // New Caledonia
  { code: "NE" }, // Niger
  { code: "NF" }, // Norfolk Island
  { code: "NG" }, // Nigeria
  { code: "NI" }, // Nicaragua
  { code: "NL" }, // Netherlands
  { code: "NO" }, // Norway
  { code: "NP" }, // Nepal
  { code: "NR" }, // Nauru
  { code: "NU" }, // Niue
  { code: "NZ" }, // New Zealand
  { code: "OM" }, // Oman
  { code: "PA" }, // Panama
  { code: "PE" }, // Peru
  { code: "PF" }, // French Polynesia
  { code: "PG" }, // Papua New Guinea
  { code: "PH" }, // Philippines
  { code: "PK" }, // Pakistan
  { code: "PL" }, // Poland
  { code: "PR" }, // Puerto Rico
  { code: "PS" }, // Palestinian Territories
  { code: "PT" }, // Portugal
  { code: "PW" }, // Palau
  { code: "PY" }, // Paraguay
  { code: "QA" }, // Qatar
  { code: "RO" }, // Romania
  { code: "RS" }, // Serbia
  { code: "RU" }, // Russia
  { code: "RW" }, // Rwanda
  { code: "SA" }, // Saudi Arabia
  { code: "SB" }, // Solomon Islands
  { code: "SC" }, // Seychelles
  { code: "SD" }, // Sudan
  { code: "SE" }, // Sweden
  { code: "SG" }, // Singapore
  { code: "SH" }, // St. Helena
  { code: "SI" }, // Slovenia
  { code: "SJ" }, // Svalbard & Jan Mayen
  { code: "SK" }, // Slovakia
  { code: "SL" }, // Sierra Leone
  { code: "SM" }, // San Marino
  { code: "SN" }, // Senegal
  { code: "SO" }, // Somalia
  { code: "SR" }, // Suriname
  { code: "SS" }, // South Sudan
  { code: "ST" }, // São Tomé & Príncipe
  { code: "SV" }, // El Salvador
  { code: "SX" }, // Sint Maarten
  { code: "SY" }, // Syria
  { code: "SZ" }, // Eswatini
  { code: "TC" }, // Turks & Caicos Islands
  { code: "TD" }, // Chad
  { code: "TG" }, // Togo
  { code: "TH" }, // Thailand
  { code: "TJ" }, // Tajikistan
  { code: "TK" }, // Tokelau
  { code: "TL" }, // Timor-Leste
  { code: "TM" }, // Turkmenistan
  { code: "TN" }, // Tunisia
  { code: "TO" }, // Tonga
  { code: "TR" }, // Türkiye
  { code: "TT" }, // Trinidad & Tobago
  { code: "TV" }, // Tuvalu
  { code: "TW" }, // Taiwan
  { code: "TZ" }, // Tanzania
  { code: "UA" }, // Ukraine
  { code: "UG" }, // Uganda
  { code: "US" }, // United States
  { code: "UY" }, // Uruguay
  { code: "UZ" }, // Uzbekistan
  { code: "VA" }, // Vatican City
  { code: "VC" }, // St. Vincent & Grenadines
  { code: "VE" }, // Venezuela
  { code: "VG" }, // British Virgin Islands
  { code: "VI" }, // U.S. Virgin Islands
  { code: "VN" }, // Vietnam
  { code: "VU" }, // Vanuatu
  { code: "WF" }, // Wallis & Futuna
  { code: "WS" }, // Samoa
  { code: "XK" }, // Kosovo
  { code: "YE" }, // Yemen
  { code: "ZA" }, // South Africa
  { code: "ZM" }, // Zambia
  { code: "ZW" }, // Zimbabwe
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
