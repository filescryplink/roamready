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
