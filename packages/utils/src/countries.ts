// Countries, their time zones and their names

export interface Country {
  code: string; // ISO 3166-1 alpha-2
  timezone: string; // Primary IANA timezone
}

/**
 * Every country and territory a store, a customer or a pickup point can be in, by code,
 * each with one time zone: its main one where it has several. The overseas territories
 * whose companies are registered in France (Guadeloupe, Réunion…) are France here: its
 * company number, legal notices and invoices are theirs. Where an instance takes stores is
 * narrower on Louez Cloud (`storeRegions`, store-regions.ts).
 */
export const SUPPORTED_COUNTRIES: Country[] = [
  { code: "AD", timezone: "Europe/Andorra" }, // Andorra
  { code: "AE", timezone: "Asia/Dubai" }, // United Arab Emirates
  { code: "AF", timezone: "Asia/Kabul" }, // Afghanistan
  { code: "AG", timezone: "America/Antigua" }, // Antigua & Barbuda
  { code: "AI", timezone: "America/Anguilla" }, // Anguilla
  { code: "AL", timezone: "Europe/Tirane" }, // Albania
  { code: "AM", timezone: "Asia/Yerevan" }, // Armenia
  { code: "AO", timezone: "Africa/Luanda" }, // Angola
  { code: "AR", timezone: "America/Buenos_Aires" }, // Argentina
  { code: "AS", timezone: "Pacific/Pago_Pago" }, // American Samoa
  { code: "AT", timezone: "Europe/Vienna" }, // Austria
  { code: "AU", timezone: "Australia/Sydney" }, // Australia
  { code: "AW", timezone: "America/Aruba" }, // Aruba
  { code: "AX", timezone: "Europe/Mariehamn" }, // Åland Islands
  { code: "AZ", timezone: "Asia/Baku" }, // Azerbaijan
  { code: "BA", timezone: "Europe/Sarajevo" }, // Bosnia & Herzegovina
  { code: "BB", timezone: "America/Barbados" }, // Barbados
  { code: "BD", timezone: "Asia/Dhaka" }, // Bangladesh
  { code: "BE", timezone: "Europe/Brussels" }, // Belgium
  { code: "BF", timezone: "Africa/Ouagadougou" }, // Burkina Faso
  { code: "BG", timezone: "Europe/Sofia" }, // Bulgaria
  { code: "BH", timezone: "Asia/Bahrain" }, // Bahrain
  { code: "BI", timezone: "Africa/Bujumbura" }, // Burundi
  { code: "BJ", timezone: "Africa/Porto-Novo" }, // Benin
  { code: "BM", timezone: "Atlantic/Bermuda" }, // Bermuda
  { code: "BN", timezone: "Asia/Brunei" }, // Brunei
  { code: "BO", timezone: "America/La_Paz" }, // Bolivia
  { code: "BQ", timezone: "America/Kralendijk" }, // Caribbean Netherlands
  { code: "BR", timezone: "America/Sao_Paulo" }, // Brazil
  { code: "BS", timezone: "America/Nassau" }, // Bahamas
  { code: "BT", timezone: "Asia/Thimphu" }, // Bhutan
  { code: "BW", timezone: "Africa/Gaborone" }, // Botswana
  { code: "BY", timezone: "Europe/Minsk" }, // Belarus
  { code: "BZ", timezone: "America/Belize" }, // Belize
  { code: "CA", timezone: "America/Toronto" }, // Canada
  { code: "CC", timezone: "Indian/Cocos" }, // Cocos (Keeling) Islands
  { code: "CD", timezone: "Africa/Kinshasa" }, // Congo - Kinshasa
  { code: "CF", timezone: "Africa/Bangui" }, // Central African Republic
  { code: "CG", timezone: "Africa/Brazzaville" }, // Congo - Brazzaville
  { code: "CH", timezone: "Europe/Zurich" }, // Switzerland
  { code: "CI", timezone: "Africa/Abidjan" }, // Côte d’Ivoire
  { code: "CK", timezone: "Pacific/Rarotonga" }, // Cook Islands
  { code: "CL", timezone: "America/Santiago" }, // Chile
  { code: "CM", timezone: "Africa/Douala" }, // Cameroon
  { code: "CN", timezone: "Asia/Shanghai" }, // China
  { code: "CO", timezone: "America/Bogota" }, // Colombia
  { code: "CR", timezone: "America/Costa_Rica" }, // Costa Rica
  { code: "CU", timezone: "America/Havana" }, // Cuba
  { code: "CV", timezone: "Atlantic/Cape_Verde" }, // Cape Verde
  { code: "CW", timezone: "America/Curacao" }, // Curaçao
  { code: "CX", timezone: "Indian/Christmas" }, // Christmas Island
  { code: "CY", timezone: "Asia/Nicosia" }, // Cyprus
  { code: "CZ", timezone: "Europe/Prague" }, // Czechia
  { code: "DE", timezone: "Europe/Berlin" }, // Germany
  { code: "DJ", timezone: "Africa/Djibouti" }, // Djibouti
  { code: "DK", timezone: "Europe/Copenhagen" }, // Denmark
  { code: "DM", timezone: "America/Dominica" }, // Dominica
  { code: "DO", timezone: "America/Santo_Domingo" }, // Dominican Republic
  { code: "DZ", timezone: "Africa/Algiers" }, // Algeria
  { code: "EC", timezone: "America/Guayaquil" }, // Ecuador
  { code: "EE", timezone: "Europe/Tallinn" }, // Estonia
  { code: "EG", timezone: "Africa/Cairo" }, // Egypt
  { code: "EH", timezone: "Africa/El_Aaiun" }, // Western Sahara
  { code: "ER", timezone: "Africa/Asmara" }, // Eritrea
  { code: "ES", timezone: "Europe/Madrid" }, // Spain
  { code: "ET", timezone: "Africa/Addis_Ababa" }, // Ethiopia
  { code: "FI", timezone: "Europe/Helsinki" }, // Finland
  { code: "FJ", timezone: "Pacific/Fiji" }, // Fiji
  { code: "FK", timezone: "Atlantic/Stanley" }, // Falkland Islands
  { code: "FM", timezone: "Pacific/Pohnpei" }, // Micronesia
  { code: "FO", timezone: "Atlantic/Faroe" }, // Faroe Islands
  { code: "FR", timezone: "Europe/Paris" }, // France
  { code: "GA", timezone: "Africa/Libreville" }, // Gabon
  { code: "GB", timezone: "Europe/London" }, // United Kingdom
  { code: "GD", timezone: "America/Grenada" }, // Grenada
  { code: "GE", timezone: "Asia/Tbilisi" }, // Georgia
  { code: "GG", timezone: "Europe/Guernsey" }, // Guernsey
  { code: "GH", timezone: "Africa/Accra" }, // Ghana
  { code: "GI", timezone: "Europe/Gibraltar" }, // Gibraltar
  { code: "GL", timezone: "America/Nuuk" }, // Greenland
  { code: "GM", timezone: "Africa/Banjul" }, // Gambia
  { code: "GN", timezone: "Africa/Conakry" }, // Guinea
  { code: "GQ", timezone: "Africa/Malabo" }, // Equatorial Guinea
  { code: "GR", timezone: "Europe/Athens" }, // Greece
  { code: "GT", timezone: "America/Guatemala" }, // Guatemala
  { code: "GU", timezone: "Pacific/Guam" }, // Guam
  { code: "GW", timezone: "Africa/Bissau" }, // Guinea-Bissau
  { code: "GY", timezone: "America/Guyana" }, // Guyana
  { code: "HK", timezone: "Asia/Hong_Kong" }, // Hong Kong SAR China
  { code: "HN", timezone: "America/Tegucigalpa" }, // Honduras
  { code: "HR", timezone: "Europe/Zagreb" }, // Croatia
  { code: "HT", timezone: "America/Port-au-Prince" }, // Haiti
  { code: "HU", timezone: "Europe/Budapest" }, // Hungary
  { code: "ID", timezone: "Asia/Jakarta" }, // Indonesia
  { code: "IE", timezone: "Europe/Dublin" }, // Ireland
  { code: "IL", timezone: "Asia/Jerusalem" }, // Israel
  { code: "IM", timezone: "Europe/Isle_of_Man" }, // Isle of Man
  { code: "IN", timezone: "Asia/Kolkata" }, // India
  { code: "IO", timezone: "Indian/Chagos" }, // British Indian Ocean Territory
  { code: "IQ", timezone: "Asia/Baghdad" }, // Iraq
  { code: "IR", timezone: "Asia/Tehran" }, // Iran
  { code: "IS", timezone: "Atlantic/Reykjavik" }, // Iceland
  { code: "IT", timezone: "Europe/Rome" }, // Italy
  { code: "JE", timezone: "Europe/Jersey" }, // Jersey
  { code: "JM", timezone: "America/Jamaica" }, // Jamaica
  { code: "JO", timezone: "Asia/Amman" }, // Jordan
  { code: "JP", timezone: "Asia/Tokyo" }, // Japan
  { code: "KE", timezone: "Africa/Nairobi" }, // Kenya
  { code: "KG", timezone: "Asia/Bishkek" }, // Kyrgyzstan
  { code: "KH", timezone: "Asia/Phnom_Penh" }, // Cambodia
  { code: "KI", timezone: "Pacific/Tarawa" }, // Kiribati
  { code: "KM", timezone: "Indian/Comoro" }, // Comoros
  { code: "KN", timezone: "America/St_Kitts" }, // St. Kitts & Nevis
  { code: "KP", timezone: "Asia/Pyongyang" }, // North Korea
  { code: "KR", timezone: "Asia/Seoul" }, // South Korea
  { code: "KW", timezone: "Asia/Kuwait" }, // Kuwait
  { code: "KY", timezone: "America/Cayman" }, // Cayman Islands
  { code: "KZ", timezone: "Asia/Almaty" }, // Kazakhstan
  { code: "LA", timezone: "Asia/Vientiane" }, // Laos
  { code: "LB", timezone: "Asia/Beirut" }, // Lebanon
  { code: "LC", timezone: "America/St_Lucia" }, // St. Lucia
  { code: "LI", timezone: "Europe/Vaduz" }, // Liechtenstein
  { code: "LK", timezone: "Asia/Colombo" }, // Sri Lanka
  { code: "LR", timezone: "Africa/Monrovia" }, // Liberia
  { code: "LS", timezone: "Africa/Maseru" }, // Lesotho
  { code: "LT", timezone: "Europe/Vilnius" }, // Lithuania
  { code: "LU", timezone: "Europe/Luxembourg" }, // Luxembourg
  { code: "LV", timezone: "Europe/Riga" }, // Latvia
  { code: "LY", timezone: "Africa/Tripoli" }, // Libya
  { code: "MA", timezone: "Africa/Casablanca" }, // Morocco
  { code: "MC", timezone: "Europe/Monaco" }, // Monaco
  { code: "MD", timezone: "Europe/Chisinau" }, // Moldova
  { code: "ME", timezone: "Europe/Podgorica" }, // Montenegro
  { code: "MG", timezone: "Indian/Antananarivo" }, // Madagascar
  { code: "MH", timezone: "Pacific/Majuro" }, // Marshall Islands
  { code: "MK", timezone: "Europe/Skopje" }, // North Macedonia
  { code: "ML", timezone: "Africa/Bamako" }, // Mali
  { code: "MM", timezone: "Asia/Yangon" }, // Myanmar (Burma)
  { code: "MN", timezone: "Asia/Ulaanbaatar" }, // Mongolia
  { code: "MO", timezone: "Asia/Macau" }, // Macao SAR China
  { code: "MP", timezone: "Pacific/Saipan" }, // Northern Mariana Islands
  { code: "MR", timezone: "Africa/Nouakchott" }, // Mauritania
  { code: "MS", timezone: "America/Montserrat" }, // Montserrat
  { code: "MT", timezone: "Europe/Malta" }, // Malta
  { code: "MU", timezone: "Indian/Mauritius" }, // Mauritius
  { code: "MV", timezone: "Indian/Maldives" }, // Maldives
  { code: "MW", timezone: "Africa/Blantyre" }, // Malawi
  { code: "MX", timezone: "America/Mexico_City" }, // Mexico
  { code: "MY", timezone: "Asia/Kuala_Lumpur" }, // Malaysia
  { code: "MZ", timezone: "Africa/Maputo" }, // Mozambique
  { code: "NA", timezone: "Africa/Windhoek" }, // Namibia
  { code: "NC", timezone: "Pacific/Noumea" }, // New Caledonia
  { code: "NE", timezone: "Africa/Niamey" }, // Niger
  { code: "NF", timezone: "Pacific/Norfolk" }, // Norfolk Island
  { code: "NG", timezone: "Africa/Lagos" }, // Nigeria
  { code: "NI", timezone: "America/Managua" }, // Nicaragua
  { code: "NL", timezone: "Europe/Amsterdam" }, // Netherlands
  { code: "NO", timezone: "Europe/Oslo" }, // Norway
  { code: "NP", timezone: "Asia/Kathmandu" }, // Nepal
  { code: "NR", timezone: "Pacific/Nauru" }, // Nauru
  { code: "NU", timezone: "Pacific/Niue" }, // Niue
  { code: "NZ", timezone: "Pacific/Auckland" }, // New Zealand
  { code: "OM", timezone: "Asia/Muscat" }, // Oman
  { code: "PA", timezone: "America/Panama" }, // Panama
  { code: "PE", timezone: "America/Lima" }, // Peru
  { code: "PF", timezone: "Pacific/Tahiti" }, // French Polynesia
  { code: "PG", timezone: "Pacific/Port_Moresby" }, // Papua New Guinea
  { code: "PH", timezone: "Asia/Manila" }, // Philippines
  { code: "PK", timezone: "Asia/Karachi" }, // Pakistan
  { code: "PL", timezone: "Europe/Warsaw" }, // Poland
  { code: "PR", timezone: "America/Puerto_Rico" }, // Puerto Rico
  { code: "PS", timezone: "Asia/Hebron" }, // Palestinian Territories
  { code: "PT", timezone: "Europe/Lisbon" }, // Portugal
  { code: "PW", timezone: "Pacific/Palau" }, // Palau
  { code: "PY", timezone: "America/Asuncion" }, // Paraguay
  { code: "QA", timezone: "Asia/Qatar" }, // Qatar
  { code: "RO", timezone: "Europe/Bucharest" }, // Romania
  { code: "RS", timezone: "Europe/Belgrade" }, // Serbia
  { code: "RU", timezone: "Europe/Moscow" }, // Russia
  { code: "RW", timezone: "Africa/Kigali" }, // Rwanda
  { code: "SA", timezone: "Asia/Riyadh" }, // Saudi Arabia
  { code: "SB", timezone: "Pacific/Guadalcanal" }, // Solomon Islands
  { code: "SC", timezone: "Indian/Mahe" }, // Seychelles
  { code: "SD", timezone: "Africa/Khartoum" }, // Sudan
  { code: "SE", timezone: "Europe/Stockholm" }, // Sweden
  { code: "SG", timezone: "Asia/Singapore" }, // Singapore
  { code: "SH", timezone: "Atlantic/St_Helena" }, // St. Helena
  { code: "SI", timezone: "Europe/Ljubljana" }, // Slovenia
  { code: "SJ", timezone: "Arctic/Longyearbyen" }, // Svalbard & Jan Mayen
  { code: "SK", timezone: "Europe/Bratislava" }, // Slovakia
  { code: "SL", timezone: "Africa/Freetown" }, // Sierra Leone
  { code: "SM", timezone: "Europe/San_Marino" }, // San Marino
  { code: "SN", timezone: "Africa/Dakar" }, // Senegal
  { code: "SO", timezone: "Africa/Mogadishu" }, // Somalia
  { code: "SR", timezone: "America/Paramaribo" }, // Suriname
  { code: "SS", timezone: "Africa/Juba" }, // South Sudan
  { code: "ST", timezone: "Africa/Sao_Tome" }, // São Tomé & Príncipe
  { code: "SV", timezone: "America/El_Salvador" }, // El Salvador
  { code: "SX", timezone: "America/Lower_Princes" }, // Sint Maarten
  { code: "SY", timezone: "Asia/Damascus" }, // Syria
  { code: "SZ", timezone: "Africa/Mbabane" }, // Eswatini
  { code: "TC", timezone: "America/Grand_Turk" }, // Turks & Caicos Islands
  { code: "TD", timezone: "Africa/Ndjamena" }, // Chad
  { code: "TG", timezone: "Africa/Lome" }, // Togo
  { code: "TH", timezone: "Asia/Bangkok" }, // Thailand
  { code: "TJ", timezone: "Asia/Dushanbe" }, // Tajikistan
  { code: "TK", timezone: "Pacific/Fakaofo" }, // Tokelau
  { code: "TL", timezone: "Asia/Dili" }, // Timor-Leste
  { code: "TM", timezone: "Asia/Ashgabat" }, // Turkmenistan
  { code: "TN", timezone: "Africa/Tunis" }, // Tunisia
  { code: "TO", timezone: "Pacific/Tongatapu" }, // Tonga
  { code: "TR", timezone: "Europe/Istanbul" }, // Türkiye
  { code: "TT", timezone: "America/Port_of_Spain" }, // Trinidad & Tobago
  { code: "TV", timezone: "Pacific/Funafuti" }, // Tuvalu
  { code: "TW", timezone: "Asia/Taipei" }, // Taiwan
  { code: "TZ", timezone: "Africa/Dar_es_Salaam" }, // Tanzania
  { code: "UA", timezone: "Europe/Kyiv" }, // Ukraine
  { code: "UG", timezone: "Africa/Kampala" }, // Uganda
  { code: "US", timezone: "America/New_York" }, // United States
  { code: "UY", timezone: "America/Montevideo" }, // Uruguay
  { code: "UZ", timezone: "Asia/Tashkent" }, // Uzbekistan
  { code: "VA", timezone: "Europe/Vatican" }, // Vatican City
  { code: "VC", timezone: "America/St_Vincent" }, // St. Vincent & Grenadines
  { code: "VE", timezone: "America/Caracas" }, // Venezuela
  { code: "VG", timezone: "America/Tortola" }, // British Virgin Islands
  { code: "VI", timezone: "America/St_Thomas" }, // U.S. Virgin Islands
  { code: "VN", timezone: "Asia/Ho_Chi_Minh" }, // Vietnam
  { code: "VU", timezone: "Pacific/Efate" }, // Vanuatu
  { code: "WF", timezone: "Pacific/Wallis" }, // Wallis & Futuna
  { code: "WS", timezone: "Pacific/Apia" }, // Samoa
  { code: "XK", timezone: "Europe/Belgrade" }, // Kosovo
  { code: "YE", timezone: "Asia/Aden" }, // Yemen
  { code: "ZA", timezone: "Africa/Johannesburg" }, // South Africa
  { code: "ZM", timezone: "Africa/Lusaka" }, // Zambia
  { code: "ZW", timezone: "Africa/Harare" }, // Zimbabwe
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

export function getTimezoneForCountry(countryCode: string): string {
  const country = getCountryByCode(countryCode);
  return country?.timezone || "Europe/Paris"; // Default to Paris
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
