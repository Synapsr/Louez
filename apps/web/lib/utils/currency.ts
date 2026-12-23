import type { SupportedCurrencyCode } from "@louez/utils";

import { resolveFormatLocale } from "@/lib/i18n/format-locale";

// Currency utilities for multi-currency support

/** The codes Louez counts in (`SUPPORTED_CURRENCY_CODES` of @louez/utils). */
export type CurrencyCode = SupportedCurrencyCode;

export interface Currency {
  code: CurrencyCode;
  symbol: string;
  name: string;
  locale: string; // Primary locale for formatting
}

// Supported currencies with their display properties, one per code of
// SUPPORTED_CURRENCY_CODES (lib/utils/currency.test.ts checks it)
export const SUPPORTED_CURRENCIES: Currency[] = [
  // Europe
  { code: "EUR", symbol: "€", name: "Euro", locale: "fr-FR" },
  { code: "GBP", symbol: "£", name: "British Pound", locale: "en-GB" },
  { code: "CHF", symbol: "CHF", name: "Swiss Franc", locale: "de-CH" },
  { code: "SEK", symbol: "kr", name: "Swedish Krona", locale: "sv-SE" },
  { code: "NOK", symbol: "kr", name: "Norwegian Krone", locale: "nb-NO" },
  { code: "DKK", symbol: "kr", name: "Danish Krone", locale: "da-DK" },
  { code: "PLN", symbol: "zł", name: "Polish Zloty", locale: "pl-PL" },
  { code: "CZK", symbol: "Kč", name: "Czech Koruna", locale: "cs-CZ" },
  { code: "HUF", symbol: "Ft", name: "Hungarian Forint", locale: "hu-HU" },
  { code: "RON", symbol: "lei", name: "Romanian Leu", locale: "ro-RO" },

  // North America
  { code: "USD", symbol: "$", name: "US Dollar", locale: "en-US" },
  { code: "CAD", symbol: "CA$", name: "Canadian Dollar", locale: "en-CA" },
  { code: "MXN", symbol: "MX$", name: "Mexican Peso", locale: "es-MX" },

  // South America
  { code: "BRL", symbol: "R$", name: "Brazilian Real", locale: "pt-BR" },
  { code: "ARS", symbol: "AR$", name: "Argentine Peso", locale: "es-AR" },
  { code: "CLP", symbol: "CL$", name: "Chilean Peso", locale: "es-CL" },
  { code: "COP", symbol: "CO$", name: "Colombian Peso", locale: "es-CO" },

  // Asia Pacific
  { code: "AUD", symbol: "A$", name: "Australian Dollar", locale: "en-AU" },
  { code: "NZD", symbol: "NZ$", name: "New Zealand Dollar", locale: "en-NZ" },
  { code: "JPY", symbol: "¥", name: "Japanese Yen", locale: "ja-JP" },
  { code: "CNY", symbol: "¥", name: "Chinese Yuan", locale: "zh-CN" },
  { code: "INR", symbol: "₹", name: "Indian Rupee", locale: "en-IN" },
  { code: "SGD", symbol: "S$", name: "Singapore Dollar", locale: "en-SG" },
  { code: "HKD", symbol: "HK$", name: "Hong Kong Dollar", locale: "zh-HK" },
  { code: "KRW", symbol: "₩", name: "South Korean Won", locale: "ko-KR" },
  { code: "TWD", symbol: "NT$", name: "New Taiwan Dollar", locale: "zh-TW" },
  { code: "THB", symbol: "฿", name: "Thai Baht", locale: "th-TH" },
  { code: "MYR", symbol: "RM", name: "Malaysian Ringgit", locale: "ms-MY" },
  { code: "PHP", symbol: "₱", name: "Philippine Peso", locale: "fil-PH" },
  { code: "VND", symbol: "₫", name: "Vietnamese Dong", locale: "vi-VN" },

  // Middle East & Africa
  { code: "AED", symbol: "د.إ", name: "UAE Dirham", locale: "ar-AE" },
  { code: "SAR", symbol: "﷼", name: "Saudi Riyal", locale: "ar-SA" },
  { code: "ILS", symbol: "₪", name: "Israeli Shekel", locale: "he-IL" },
  { code: "ZAR", symbol: "R", name: "South African Rand", locale: "en-ZA" },
  { code: "MAD", symbol: "د.م.", name: "Moroccan Dirham", locale: "ar-MA" },

  // Everywhere else, by code
  { code: "AFN", symbol: "؋", name: "Afghan Afghani", locale: "fa-AF" },
  { code: "ALL", symbol: "ALL", name: "Albanian Lek", locale: "sq-AL" },
  { code: "AMD", symbol: "֏", name: "Armenian Dram", locale: "hy-AM" },
  { code: "AOA", symbol: "Kz", name: "Angolan Kwanza", locale: "pt-AO" },
  { code: "AWG", symbol: "AWG", name: "Aruban Florin", locale: "nl-AW" },
  { code: "AZN", symbol: "₼", name: "Azerbaijani Manat", locale: "az-AZ" },
  { code: "BAM", symbol: "KM", name: "Bosnia-Herzegovina Convertible Mark", locale: "bs-BA" },
  { code: "BBD", symbol: "BBD", name: "Barbadian Dollar", locale: "en-BB" },
  { code: "BDT", symbol: "৳", name: "Bangladeshi Taka", locale: "bn-BD" },
  { code: "BHD", symbol: "BHD", name: "Bahraini Dinar", locale: "ar-BH" },
  { code: "BIF", symbol: "BIF", name: "Burundian Franc", locale: "rn-BI" },
  { code: "BMD", symbol: "BMD", name: "Bermudan Dollar", locale: "en-BM" },
  { code: "BND", symbol: "BND", name: "Brunei Dollar", locale: "ms-BN" },
  { code: "BOB", symbol: "Bs", name: "Bolivian Boliviano", locale: "es-BO" },
  { code: "BSD", symbol: "BSD", name: "Bahamian Dollar", locale: "en-BS" },
  { code: "BTN", symbol: "BTN", name: "Bhutanese Ngultrum", locale: "dz-BT" },
  { code: "BWP", symbol: "P", name: "Botswanan Pula", locale: "en-BW" },
  { code: "BYN", symbol: "BYN", name: "Belarusian Ruble", locale: "ru-BY" },
  { code: "BZD", symbol: "BZD", name: "Belize Dollar", locale: "en-BZ" },
  { code: "CDF", symbol: "CDF", name: "Congolese Franc", locale: "fr-CD" },
  { code: "CRC", symbol: "₡", name: "Costa Rican Colón", locale: "es-CR" },
  { code: "CUP", symbol: "CUP", name: "Cuban Peso", locale: "es-CU" },
  { code: "CVE", symbol: "CVE", name: "Cape Verdean Escudo", locale: "pt-CV" },
  { code: "DJF", symbol: "DJF", name: "Djiboutian Franc", locale: "fr-DJ" },
  { code: "DOP", symbol: "DOP", name: "Dominican Peso", locale: "es-DO" },
  { code: "DZD", symbol: "DZD", name: "Algerian Dinar", locale: "ar-DZ" },
  { code: "EGP", symbol: "E£", name: "Egyptian Pound", locale: "ar-EG" },
  { code: "ERN", symbol: "ERN", name: "Eritrean Nakfa", locale: "ti-ER" },
  { code: "ETB", symbol: "ETB", name: "Ethiopian Birr", locale: "am-ET" },
  { code: "FJD", symbol: "FJD", name: "Fijian Dollar", locale: "en-FJ" },
  { code: "FKP", symbol: "FKP", name: "Falkland Islands Pound", locale: "en-FK" },
  { code: "GEL", symbol: "₾", name: "Georgian Lari", locale: "ka-GE" },
  { code: "GHS", symbol: "GH₵", name: "Ghanaian Cedi", locale: "ak-GH" },
  { code: "GIP", symbol: "GIP", name: "Gibraltar Pound", locale: "en-GI" },
  { code: "GMD", symbol: "GMD", name: "Gambian Dalasi", locale: "en-GM" },
  { code: "GNF", symbol: "FG", name: "Guinean Franc", locale: "fr-GN" },
  { code: "GTQ", symbol: "Q", name: "Guatemalan Quetzal", locale: "es-GT" },
  { code: "GYD", symbol: "GYD", name: "Guyanaese Dollar", locale: "en-GY" },
  { code: "HNL", symbol: "L", name: "Honduran Lempira", locale: "es-HN" },
  { code: "HTG", symbol: "HTG", name: "Haitian Gourde", locale: "ht-HT" },
  { code: "IDR", symbol: "Rp", name: "Indonesian Rupiah", locale: "id-ID" },
  { code: "IQD", symbol: "IQD", name: "Iraqi Dinar", locale: "ar-IQ" },
  { code: "IRR", symbol: "IRR", name: "Iranian Rial", locale: "fa-IR" },
  { code: "ISK", symbol: "ISK", name: "Icelandic Króna", locale: "is-IS" },
  { code: "JMD", symbol: "JMD", name: "Jamaican Dollar", locale: "en-JM" },
  { code: "JOD", symbol: "JOD", name: "Jordanian Dinar", locale: "ar-JO" },
  { code: "KES", symbol: "KES", name: "Kenyan Shilling", locale: "sw-KE" },
  { code: "KGS", symbol: "⃀", name: "Kyrgyz Som", locale: "ky-KG" },
  { code: "KHR", symbol: "៛", name: "Cambodian Riel", locale: "km-KH" },
  { code: "KMF", symbol: "CF", name: "Comorian Franc", locale: "ar-KM" },
  { code: "KPW", symbol: "KPW", name: "North Korean Won", locale: "ko-KP" },
  { code: "KWD", symbol: "KWD", name: "Kuwaiti Dinar", locale: "ar-KW" },
  { code: "KYD", symbol: "KYD", name: "Cayman Islands Dollar", locale: "en-KY" },
  { code: "KZT", symbol: "₸", name: "Kazakhstani Tenge", locale: "ru-KZ" },
  { code: "LAK", symbol: "₭", name: "Laotian Kip", locale: "lo-LA" },
  { code: "LBP", symbol: "L£", name: "Lebanese Pound", locale: "ar-LB" },
  { code: "LKR", symbol: "Rs", name: "Sri Lankan Rupee", locale: "si-LK" },
  { code: "LRD", symbol: "LRD", name: "Liberian Dollar", locale: "en-LR" },
  { code: "LYD", symbol: "LYD", name: "Libyan Dinar", locale: "ar-LY" },
  { code: "MDL", symbol: "MDL", name: "Moldovan Leu", locale: "ro-MD" },
  { code: "MGA", symbol: "Ar", name: "Malagasy Ariary", locale: "mg-MG" },
  { code: "MKD", symbol: "MKD", name: "Macedonian Denar", locale: "mk-MK" },
  { code: "MMK", symbol: "K", name: "Myanmar Kyat", locale: "my-MM" },
  { code: "MNT", symbol: "₮", name: "Mongolian Tugrik", locale: "mn-MN" },
  { code: "MOP", symbol: "MOP", name: "Macanese Pataca", locale: "zh-MO" },
  { code: "MRU", symbol: "MRU", name: "Mauritanian Ouguiya", locale: "ar-MR" },
  { code: "MUR", symbol: "Rs", name: "Mauritian Rupee", locale: "fr-MU" },
  { code: "MVR", symbol: "MVR", name: "Maldivian Rufiyaa", locale: "dv-MV" },
  { code: "MWK", symbol: "MWK", name: "Malawian Kwacha", locale: "en-MW" },
  { code: "MZN", symbol: "MZN", name: "Mozambican Metical", locale: "pt-MZ" },
  { code: "NAD", symbol: "NAD", name: "Namibian Dollar", locale: "af-NA" },
  { code: "NGN", symbol: "₦", name: "Nigerian Naira", locale: "en-NG" },
  { code: "NIO", symbol: "C$", name: "Nicaraguan Córdoba", locale: "es-NI" },
  { code: "NPR", symbol: "Rs", name: "Nepalese Rupee", locale: "ne-NP" },
  { code: "OMR", symbol: "OMR", name: "Omani Rial", locale: "ar-OM" },
  { code: "PAB", symbol: "PAB", name: "Panamanian Balboa", locale: "es-PA" },
  { code: "PEN", symbol: "PEN", name: "Peruvian Sol", locale: "es-PE" },
  { code: "PGK", symbol: "PGK", name: "Papua New Guinean Kina", locale: "tpi-PG" },
  { code: "PKR", symbol: "Rs", name: "Pakistani Rupee", locale: "ur-PK" },
  { code: "PYG", symbol: "₲", name: "Paraguayan Guarani", locale: "gn-PY" },
  { code: "QAR", symbol: "QAR", name: "Qatari Riyal", locale: "ar-QA" },
  { code: "RSD", symbol: "RSD", name: "Serbian Dinar", locale: "sr-RS" },
  { code: "RUB", symbol: "₽", name: "Russian Ruble", locale: "ru-RU" },
  { code: "RWF", symbol: "RF", name: "Rwandan Franc", locale: "rw-RW" },
  { code: "SBD", symbol: "SBD", name: "Solomon Islands Dollar", locale: "en-SB" },
  { code: "SCR", symbol: "SCR", name: "Seychellois Rupee", locale: "fr-SC" },
  { code: "SDG", symbol: "SDG", name: "Sudanese Pound", locale: "ar-SD" },
  { code: "SHP", symbol: "SHP", name: "St. Helena Pound", locale: "en-SH" },
  { code: "SLE", symbol: "SLE", name: "Sierra Leonean Leone", locale: "en-SL" },
  { code: "SOS", symbol: "SOS", name: "Somali Shilling", locale: "so-SO" },
  { code: "SRD", symbol: "SRD", name: "Surinamese Dollar", locale: "nl-SR" },
  { code: "SSP", symbol: "SSP", name: "South Sudanese Pound", locale: "ar-SS" },
  { code: "STN", symbol: "Db", name: "São Tomé & Príncipe Dobra", locale: "pt-ST" },
  { code: "SYP", symbol: "SYP", name: "Syrian Pound", locale: "ar-SY" },
  { code: "SZL", symbol: "SZL", name: "Swazi Lilangeni", locale: "en-SZ" },
  { code: "TJS", symbol: "TJS", name: "Tajikistani Somoni", locale: "tg-TJ" },
  { code: "TMT", symbol: "TMT", name: "Turkmenistani Manat", locale: "tk-TM" },
  { code: "TND", symbol: "TND", name: "Tunisian Dinar", locale: "ar-TN" },
  { code: "TOP", symbol: "T$", name: "Tongan Paʻanga", locale: "to-TO" },
  { code: "TRY", symbol: "₺", name: "Turkish Lira", locale: "tr-TR" },
  { code: "TTD", symbol: "TTD", name: "Trinidad & Tobago Dollar", locale: "en-TT" },
  { code: "TZS", symbol: "TZS", name: "Tanzanian Shilling", locale: "sw-TZ" },
  { code: "UAH", symbol: "₴", name: "Ukrainian Hryvnia", locale: "uk-UA" },
  { code: "UGX", symbol: "UGX", name: "Ugandan Shilling", locale: "sw-UG" },
  { code: "UYU", symbol: "UYU", name: "Uruguayan Peso", locale: "es-UY" },
  { code: "UZS", symbol: "UZS", name: "Uzbekistani Som", locale: "uz-UZ" },
  { code: "VES", symbol: "VES", name: "Venezuelan Bolívar", locale: "es-VE" },
  { code: "VUV", symbol: "VUV", name: "Vanuatu Vatu", locale: "bi-VU" },
  { code: "WST", symbol: "WST", name: "Samoan Tala", locale: "sm-WS" },
  { code: "XAF", symbol: "XAF", name: "Central African CFA Franc", locale: "fr-CM" },
  { code: "XCD", symbol: "XCD", name: "East Caribbean Dollar", locale: "en-AG" },
  { code: "XCG", symbol: "Cg.", name: "Caribbean guilder", locale: "pap-CW" },
  { code: "XOF", symbol: "XOF", name: "West African CFA Franc", locale: "wo-SN" },
  { code: "XPF", symbol: "XPF", name: "CFP Franc", locale: "fr-PF" },
  { code: "YER", symbol: "YER", name: "Yemeni Rial", locale: "ar-YE" },
  { code: "ZMW", symbol: "ZK", name: "Zambian Kwacha", locale: "en-ZM" },
  { code: "ZWG", symbol: "ZWG", name: "Zimbabwean Gold", locale: "sn-ZW" },
];

// Default currency for each country (ISO 3166-1 alpha-2 -> Currency code)
export const COUNTRY_DEFAULT_CURRENCY: Record<string, CurrencyCode> = {
  AD: "EUR", // Andorra
  AE: "AED", // United Arab Emirates
  AF: "AFN", // Afghanistan
  AG: "XCD", // Antigua & Barbuda
  AI: "XCD", // Anguilla
  AL: "ALL", // Albania
  AM: "AMD", // Armenia
  AO: "AOA", // Angola
  AR: "ARS", // Argentina
  AS: "USD", // American Samoa
  AT: "EUR", // Austria
  AU: "AUD", // Australia
  AW: "AWG", // Aruba
  AX: "EUR", // Åland Islands
  AZ: "AZN", // Azerbaijan
  BA: "BAM", // Bosnia & Herzegovina
  BB: "BBD", // Barbados
  BD: "BDT", // Bangladesh
  BE: "EUR", // Belgium
  BF: "XOF", // Burkina Faso
  BG: "EUR", // Bulgaria
  BH: "BHD", // Bahrain
  BI: "BIF", // Burundi
  BJ: "XOF", // Benin
  BM: "BMD", // Bermuda
  BN: "BND", // Brunei
  BO: "BOB", // Bolivia
  BQ: "USD", // Caribbean Netherlands
  BR: "BRL", // Brazil
  BS: "BSD", // Bahamas
  BT: "BTN", // Bhutan
  BW: "BWP", // Botswana
  BY: "BYN", // Belarus
  BZ: "BZD", // Belize
  CA: "CAD", // Canada
  CC: "AUD", // Cocos (Keeling) Islands
  CD: "CDF", // Congo - Kinshasa
  CF: "XAF", // Central African Republic
  CG: "XAF", // Congo - Brazzaville
  CH: "CHF", // Switzerland
  CI: "XOF", // Côte d’Ivoire
  CK: "NZD", // Cook Islands
  CL: "CLP", // Chile
  CM: "XAF", // Cameroon
  CN: "CNY", // China
  CO: "COP", // Colombia
  CR: "CRC", // Costa Rica
  CU: "CUP", // Cuba
  CV: "CVE", // Cape Verde
  CW: "XCG", // Curaçao
  CX: "AUD", // Christmas Island
  CY: "EUR", // Cyprus
  CZ: "CZK", // Czechia
  DE: "EUR", // Germany
  DJ: "DJF", // Djibouti
  DK: "DKK", // Denmark
  DM: "XCD", // Dominica
  DO: "DOP", // Dominican Republic
  DZ: "DZD", // Algeria
  EC: "USD", // Ecuador
  EE: "EUR", // Estonia
  EG: "EGP", // Egypt
  EH: "MAD", // Western Sahara
  ER: "ERN", // Eritrea
  ES: "EUR", // Spain
  ET: "ETB", // Ethiopia
  FI: "EUR", // Finland
  FJ: "FJD", // Fiji
  FK: "FKP", // Falkland Islands
  FM: "USD", // Micronesia
  FO: "DKK", // Faroe Islands
  FR: "EUR", // France
  GA: "XAF", // Gabon
  GB: "GBP", // United Kingdom
  GD: "XCD", // Grenada
  GE: "GEL", // Georgia
  GG: "GBP", // Guernsey
  GH: "GHS", // Ghana
  GI: "GIP", // Gibraltar
  GL: "DKK", // Greenland
  GM: "GMD", // Gambia
  GN: "GNF", // Guinea
  GQ: "XAF", // Equatorial Guinea
  GR: "EUR", // Greece
  GT: "GTQ", // Guatemala
  GU: "USD", // Guam
  GW: "XOF", // Guinea-Bissau
  GY: "GYD", // Guyana
  HK: "HKD", // Hong Kong SAR China
  HN: "HNL", // Honduras
  HR: "EUR", // Croatia
  HT: "HTG", // Haiti
  HU: "HUF", // Hungary
  ID: "IDR", // Indonesia
  IE: "EUR", // Ireland
  IL: "ILS", // Israel
  IM: "GBP", // Isle of Man
  IN: "INR", // India
  IO: "USD", // British Indian Ocean Territory
  IQ: "IQD", // Iraq
  IR: "IRR", // Iran
  IS: "ISK", // Iceland
  IT: "EUR", // Italy
  JE: "GBP", // Jersey
  JM: "JMD", // Jamaica
  JO: "JOD", // Jordan
  JP: "JPY", // Japan
  KE: "KES", // Kenya
  KG: "KGS", // Kyrgyzstan
  KH: "KHR", // Cambodia
  KI: "AUD", // Kiribati
  KM: "KMF", // Comoros
  KN: "XCD", // St. Kitts & Nevis
  KP: "KPW", // North Korea
  KR: "KRW", // South Korea
  KW: "KWD", // Kuwait
  KY: "KYD", // Cayman Islands
  KZ: "KZT", // Kazakhstan
  LA: "LAK", // Laos
  LB: "LBP", // Lebanon
  LC: "XCD", // St. Lucia
  LI: "CHF", // Liechtenstein
  LK: "LKR", // Sri Lanka
  LR: "LRD", // Liberia
  LS: "ZAR", // Lesotho
  LT: "EUR", // Lithuania
  LU: "EUR", // Luxembourg
  LV: "EUR", // Latvia
  LY: "LYD", // Libya
  MA: "MAD", // Morocco
  MC: "EUR", // Monaco
  MD: "MDL", // Moldova
  ME: "EUR", // Montenegro
  MG: "MGA", // Madagascar
  MH: "USD", // Marshall Islands
  MK: "MKD", // North Macedonia
  ML: "XOF", // Mali
  MM: "MMK", // Myanmar (Burma)
  MN: "MNT", // Mongolia
  MO: "MOP", // Macao SAR China
  MP: "USD", // Northern Mariana Islands
  MR: "MRU", // Mauritania
  MS: "XCD", // Montserrat
  MT: "EUR", // Malta
  MU: "MUR", // Mauritius
  MV: "MVR", // Maldives
  MW: "MWK", // Malawi
  MX: "MXN", // Mexico
  MY: "MYR", // Malaysia
  MZ: "MZN", // Mozambique
  NA: "NAD", // Namibia
  NC: "XPF", // New Caledonia
  NE: "XOF", // Niger
  NF: "AUD", // Norfolk Island
  NG: "NGN", // Nigeria
  NI: "NIO", // Nicaragua
  NL: "EUR", // Netherlands
  NO: "NOK", // Norway
  NP: "NPR", // Nepal
  NR: "AUD", // Nauru
  NU: "NZD", // Niue
  NZ: "NZD", // New Zealand
  OM: "OMR", // Oman
  PA: "PAB", // Panama
  PE: "PEN", // Peru
  PF: "XPF", // French Polynesia
  PG: "PGK", // Papua New Guinea
  PH: "PHP", // Philippines
  PK: "PKR", // Pakistan
  PL: "PLN", // Poland
  PR: "USD", // Puerto Rico
  PS: "ILS", // Palestinian Territories
  PT: "EUR", // Portugal
  PW: "USD", // Palau
  PY: "PYG", // Paraguay
  QA: "QAR", // Qatar
  RO: "RON", // Romania
  RS: "RSD", // Serbia
  RU: "RUB", // Russia
  RW: "RWF", // Rwanda
  SA: "SAR", // Saudi Arabia
  SB: "SBD", // Solomon Islands
  SC: "SCR", // Seychelles
  SD: "SDG", // Sudan
  SE: "SEK", // Sweden
  SG: "SGD", // Singapore
  SH: "SHP", // St. Helena
  SI: "EUR", // Slovenia
  SJ: "NOK", // Svalbard & Jan Mayen
  SK: "EUR", // Slovakia
  SL: "SLE", // Sierra Leone
  SM: "EUR", // San Marino
  SN: "XOF", // Senegal
  SO: "SOS", // Somalia
  SR: "SRD", // Suriname
  SS: "SSP", // South Sudan
  ST: "STN", // São Tomé & Príncipe
  SV: "USD", // El Salvador
  SX: "XCG", // Sint Maarten
  SY: "SYP", // Syria
  SZ: "SZL", // Eswatini
  TC: "USD", // Turks & Caicos Islands
  TD: "XAF", // Chad
  TG: "XOF", // Togo
  TH: "THB", // Thailand
  TJ: "TJS", // Tajikistan
  TK: "NZD", // Tokelau
  TL: "USD", // Timor-Leste
  TM: "TMT", // Turkmenistan
  TN: "TND", // Tunisia
  TO: "TOP", // Tonga
  TR: "TRY", // Türkiye
  TT: "TTD", // Trinidad & Tobago
  TV: "AUD", // Tuvalu
  TW: "TWD", // Taiwan
  TZ: "TZS", // Tanzania
  UA: "UAH", // Ukraine
  UG: "UGX", // Uganda
  US: "USD", // United States
  UY: "UYU", // Uruguay
  UZ: "UZS", // Uzbekistan
  VA: "EUR", // Vatican City
  VC: "XCD", // St. Vincent & Grenadines
  VE: "VES", // Venezuela
  VG: "USD", // British Virgin Islands
  VI: "USD", // U.S. Virgin Islands
  VN: "VND", // Vietnam
  VU: "VUV", // Vanuatu
  WF: "XPF", // Wallis & Futuna
  WS: "WST", // Samoa
  XK: "EUR", // Kosovo
  YE: "YER", // Yemen
  ZA: "ZAR", // South Africa
  ZM: "ZMW", // Zambia
  ZW: "ZWG", // Zimbabwe
};

/**
 * Get the default currency for a country
 */
export function getDefaultCurrencyForCountry(countryCode: string): CurrencyCode {
  return COUNTRY_DEFAULT_CURRENCY[countryCode] || "EUR";
}

/** The display properties of the currencies an instance offers (`storeRegions`). */
export function currenciesByCode(codes: readonly CurrencyCode[]): Currency[] {
  return SUPPORTED_CURRENCIES.filter((currency) => codes.includes(currency.code));
}

/**
 * Get currency by code
 */
export function getCurrencyByCode(code: CurrencyCode): Currency | undefined {
  return SUPPORTED_CURRENCIES.find((c) => c.code === code);
}

/**
 * Gets the country code represented by a currency's primary locale.
 */
export function getCurrencyFlagCountry(currency: Currency): string {
  return currency.locale.split("-").at(-1) || "FR";
}

/**
 * Get currency symbol by code
 */
export function getCurrencySymbol(code: CurrencyCode): string {
  const currency = getCurrencyByCode(code);
  return currency?.symbol || code;
}

/**
 * Get currencies sorted by name
 */
export function getCurrenciesSortedByName(): Currency[] {
  return [...SUPPORTED_CURRENCIES].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Format currency with dynamic currency code
 * @param amount - The amount to format
 * @param currency - The currency code (defaults to EUR)
 * @param locale - The BCP 47 locale for formatting
 */
export function formatCurrencyValue(
  amount: number,
  currency: CurrencyCode = "EUR",
  locale?: string,
): string {
  const formatLocale = locale ?? resolveFormatLocale(undefined).intl;

  return new Intl.NumberFormat(formatLocale, {
    style: "currency",
    currency: currency,
  }).format(amount);
}

/**
 * Format currency for display in charts (compact format like "10k€")
 */
export function formatCurrencyCompact(amount: number, currency: CurrencyCode = "EUR"): string {
  const symbol = getCurrencySymbol(currency);

  if (amount >= 1000000) {
    return `${(amount / 1000000).toFixed(1)}M${symbol}`;
  }
  if (amount >= 1000) {
    return `${(amount / 1000).toFixed(0)}k${symbol}`;
  }
  return `${amount.toFixed(0)}${symbol}`;
}

/**
 * Format a number with currency symbol suffix (e.g., "10.50€")
 * Useful for input displays and tables
 */
export function formatAmountWithSymbol(
  amount: number,
  currency: CurrencyCode = "EUR",
  decimals: number = 2,
): string {
  const symbol = getCurrencySymbol(currency);
  return `${amount.toFixed(decimals)}${symbol}`;
}
