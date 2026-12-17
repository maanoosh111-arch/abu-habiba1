// Time parsing and timezone-aware open/close evaluation.
const toLatin = (s: string) =>
  s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

/** Returns minutes since midnight, or null if unparsable. Supports 12h/24h, AM/PM, ص/م. */
export function parseTime(input: string): number | null {
  if (!input) return null;
  const s = toLatin(String(input)).trim().toLowerCase();
  const m = s.match(/(\d{1,2})(?:\s*[:.]\s*(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|ص|م|صباحا|صباحاً|مساء|مساءً|مساءا)?/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  const suf = (m[3] || "").replace(/\./g, "");
  if (min > 59 || h > 24) return null;
  if (suf) {
    const pm = suf === "pm" || suf.startsWith("م") || suf === "مساء" || suf.startsWith("مساء");
    const isAm = suf === "am" || suf.startsWith("ص");
    if (h < 1 || h > 12) return null;
    if (pm && !isAm) h = h === 12 ? 12 : h + 12;
    else if (isAm) h = h === 12 ? 0 : h;
  }
  if (h === 24) h = 0;
  return h * 60 + min;
}

export function nowMinutesInTz(tz: string, date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const h = parseInt(parts.find((p) => p.type === "hour")?.value || "0", 10) % 24;
    const m = parseInt(parts.find((p) => p.type === "minute")?.value || "0", 10);
    return h * 60 + m;
  } catch {
    return date.getUTCHours() * 60 + date.getUTCMinutes();
  }
}

export function isWithinHours(openTime: string, closeTime: string, tz: string, date = new Date()): boolean {
  const o = parseTime(openTime);
  const c = parseTime(closeTime);
  if (o === null || c === null) return true;
  if (o === c) return true;
  const now = nowMinutesInTz(tz, date);
  if (o < c) return now >= o && now < c;
  return now >= o || now < c; // overnight
}
