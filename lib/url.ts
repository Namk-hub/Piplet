// Purpose: Normalizes URLs into a canonical form for deduplicating articles across sources.

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "twclid",
  "yclid",
  "mkt_tok",
  "_hsenc",
  "_hsmi",
  "hsctatracking",
  "vero_id",
  "oly_enc_id",
  "oly_anon_id",
  "wickedid",
  "ref",
  "ref_src",
  "ref_url",
  "si",
  "spm",
  "sc_cid",
  "ncid",
  "sr_share",
  "guccounter",
  "guce_referrer",
  "guce_referrer_sig",
]);

/**
 * Normalizes a URL into a consistent canonical form by lowercasing the host,
 * stripping tracking query parameters, sorting remaining params, and removing
 * the fragment and trailing slash.
 */
export function normalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);

    parsed.hash = "";

    for (const key of [...parsed.searchParams.keys()]) {
      const lowerKey = key.toLowerCase();
      if (lowerKey.startsWith("utm_") || TRACKING_PARAMS.has(lowerKey)) {
        parsed.searchParams.delete(key);
      }
    }

    parsed.searchParams.sort();

    const pathname = parsed.pathname.replace(/\/+$/, "");
    const base =
      parsed.origin !== "null"
        ? parsed.origin
        : `${parsed.protocol}//${parsed.host.toLowerCase()}`;

    return `${base}${pathname}${parsed.search}`;
  } catch {
    return trimmed.split("#")[0].replace(/\/+$/, "");
  }
}
