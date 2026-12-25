/**
 * Free-form number-prefix search parsing for Phone setup.
 * Lee types just a calling code / area prefix — "1", "+1", "84",
 * "+84", "+1 415", "1415", "+84 24" — and the country + remaining
 * prefix digits are derived. The country dropdown stays as an
 * alternative and syncs two ways in the dashboard.
 */

export interface ParsedNumberPrefix {
  country: string;
  callingCode: string;
  /** Digits after the calling code (area code / prefix filter). */
  prefix: string;
}

/** Common calling codes -> ISO country. "1" is US (CA via dropdown). */
export const CALLING_CODES: Record<string, string> = {
  "1": "US", "20": "EG", "27": "ZA", "31": "NL", "32": "BE",
  "33": "FR", "34": "ES", "39": "IT", "41": "CH", "43": "AT",
  "44": "GB", "45": "DK", "46": "SE", "47": "NO", "48": "PL",
  "49": "DE", "52": "MX", "55": "BR", "60": "MY", "61": "AU",
  "62": "ID", "63": "PH", "64": "NZ", "65": "SG", "66": "TH",
  "81": "JP", "82": "KR", "84": "VN", "86": "CN", "90": "TR",
  "91": "IN", "92": "PK", "94": "LK", "95": "MM",
  "234": "NG", "254": "KE", "351": "PT", "353": "IE", "358": "FI",
  "420": "CZ", "852": "HK", "855": "KH", "856": "LA", "880": "BD",
  "886": "TW", "966": "SA", "968": "OM", "971": "AE", "972": "IL",
  "973": "BH", "974": "QA", "965": "KW",
  "7": "RU", "30": "GR", "36": "HU", "40": "RO", "51": "PE",
  "54": "AR", "56": "CL", "57": "CO", "58": "VE", "212": "MA",
  "213": "DZ", "216": "TN", "233": "GH", "237": "CM", "244": "AO",
  "251": "ET", "255": "TZ", "256": "UG", "258": "MZ", "260": "ZM",
  "263": "ZW", "380": "UA", "593": "EC", "595": "PY", "598": "UY",
  "673": "BN", "853": "MO", "960": "MV", "961": "LB", "962": "JO",
  "963": "SY", "964": "IQ", "967": "YE", "970": "PS", "975": "BT",
  "976": "MN", "977": "NP", "992": "TJ", "993": "TM", "994": "AZ",
  "995": "GE", "996": "KG", "998": "UZ",
};

export const COUNTRY_CALLING_CODE: Record<string, string> = {
  US: "1", CA: "1", VN: "84", GB: "44", AU: "61", SG: "65", JP: "81",
  KR: "82", CN: "86", IN: "91", FR: "33", DE: "49", ES: "34", IT: "39",
  BR: "55", MX: "52", ID: "62", PH: "63", TH: "66", MY: "60", HK: "852",
  TW: "886", AE: "971", NZ: "64", IE: "353", NL: "31", BE: "32",
  SE: "46", NO: "47", DK: "45", FI: "358", CH: "41", AT: "43",
  PL: "48", TR: "90", ZA: "27", NG: "234", KE: "254", EG: "20",
  IL: "972", SA: "966", QA: "974", KW: "965", BH: "973", OM: "968",
  LK: "94", BD: "880", PK: "92", MM: "95", KH: "855", LA: "856",
  PT: "351", CZ: "420",
};

/**
 * Parse a typed prefix. `fallbackCountry` is the dropdown value,
 * used when the input is empty or a bare 3-digit US/CA area code.
 * Returns { ok:false, error } for unsupported calling codes.
 */
export function parseNumberPrefix(
  input: string,
  fallbackCountry = "US",
): { ok: true; value: ParsedNumberPrefix } | { ok: false; error: string } {
  const raw = String(input ?? "").trim();
  const fallback = /^[A-Z]{2}$/.test(fallbackCountry) ? fallbackCountry : "US";
  if (!raw) {
    return {
      ok: true,
      value: { country: fallback, callingCode: COUNTRY_CALLING_CODE[fallback] ?? "", prefix: "" },
    };
  }
  const explicitPlus = raw.startsWith("+");
  const digits = raw.replace(/[\s().-]/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits) || digits.length > 15) {
    return { ok: false, error: `Invalid number prefix "${raw}". Type a calling code like +1, +84 or +1 415.` };
  }
  // Bare 3-digit input with US/CA selected is an area code (415),
  // not calling code 41 + "5".
  if (!explicitPlus && digits.length === 3 && (fallback === "US" || fallback === "CA")) {
    return { ok: true, value: { country: fallback, callingCode: "1", prefix: digits } };
  }
  // Longest calling-code match wins (852 before 85-none, 84 before 8-none).
  for (const len of [3, 2, 1]) {
    const code = digits.slice(0, len);
    const country = CALLING_CODES[code];
    if (country) {
      // "+1" with Canada selected stays Canada.
      const resolved = code === "1" && fallback === "CA" ? "CA" : country;
      return { ok: true, value: { country: resolved, callingCode: code, prefix: digits.slice(len) } };
    }
  }
  return {
    ok: false,
    error: `Calling code +${digits.slice(0, 3)} is not supported yet. Try +1 (US), +84 (Vietnam) or pick a country.`,
  };
}

/** Primary spoken language by calling code (Lee 22/12/2026):
 * the agent's DEFAULT language is English, distinguished by the
 * phone prefix — +1 English (Quebec area codes French-Canadian),
 * +84 Vietnamese, +81 Japanese, and so on. Unknown prefixes return
 * "" and the caller falls back to English / the explicit setup.
 * The language the customer actually speaks always wins over this
 * default during the call. */
const PREFIX_LANGUAGE: Array<[string, string]> = [
  ["84", "vi-VN"], ["81", "ja-JP"], ["82", "ko-KR"], ["86", "zh-CN"],
  ["886", "zh-TW"], ["852", "zh-HK"], ["66", "th-TH"], ["62", "id-ID"],
  ["60", "ms-MY"], ["63", "fil-PH"], ["855", "km-KH"], ["856", "lo-LA"],
  ["95", "my-MM"], ["91", "hi-IN"], ["92", "ur-PK"], ["880", "bn-BD"],
  ["94", "si-LK"], ["33", "fr-FR"], ["49", "de-DE"], ["34", "es-ES"],
  ["39", "it-IT"], ["351", "pt-PT"], ["55", "pt-BR"], ["52", "es-MX"],
  ["31", "nl-NL"], ["32", "nl-BE"], ["41", "de-CH"], ["43", "de-AT"],
  ["44", "en-GB"], ["353", "en-IE"], ["61", "en-AU"], ["64", "en-NZ"],
  ["65", "en-SG"], ["45", "da-DK"], ["46", "sv-SE"], ["47", "nb-NO"],
  ["358", "fi-FI"], ["48", "pl-PL"], ["420", "cs-CZ"], ["90", "tr-TR"],
  ["20", "ar-EG"], ["966", "ar-SA"], ["971", "ar-AE"], ["974", "ar-QA"],
  ["965", "ar-KW"], ["973", "ar-BH"], ["968", "ar-OM"], ["972", "he-IL"],
  ["27", "en-ZA"], ["234", "en-NG"], ["254", "en-KE"],
];

export function phonePrefixLanguage(phone: string): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("1")) {
    // North America: Quebec area codes speak French, else English.
    return /^1(514|438|418|581|450|579|819|873)/.test(digits)
      ? "fr-CA" : "en-US";
  }
  for (const [code, lang] of PREFIX_LANGUAGE) {
    if (digits.startsWith(code)) return lang;
  }
  return "";
}

/** Outbound variant: the prefix language always wins over setup.
 * Target customers speak English (Lee 22/12/2026): +1 is always
 * English even if a campaign/contact/profile is set to Vietnamese;
 * Vietnamese is only for Lee's own testing — a +84 number, or
 * actually speaking Vietnamese on the call. */
export function phoneCountryLanguage(phone: string): string {
  return phonePrefixLanguage(phone);
}

/** Canadian area codes under +1 (NANP), so contacts export can tell
 * Canada from the United States instead of labelling every +1 US. */
const CANADA_AREA_CODES = new Set([
  "204", "226", "236", "249", "250", "263", "289", "306", "343", "365",
  "367", "368", "403", "416", "418", "428", "431", "437", "438", "450",
  "468", "474", "506", "514", "519", "548", "579", "581", "587", "604",
  "613", "639", "647", "672", "683", "705", "709", "742", "753", "778",
  "780", "782", "807", "819", "825", "867", "873", "902", "905",
]);

/** Country (ISO) + calling code from an E.164 number, longest
 * calling-code match; null when the code is not recognised. */
export function countryFromE164(
  phone: string,
): { country: string; callingCode: string } | null {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 7) return null;
  if (digits.startsWith("1")) {
    return {
      country: CANADA_AREA_CODES.has(digits.slice(1, 4)) ? "CA" : "US",
      callingCode: "1",
    };
  }
  for (const len of [3, 2, 1]) {
    const code = digits.slice(0, len);
    const country = CALLING_CODES[code];
    if (country) return { country, callingCode: code };
  }
  return null;
}
