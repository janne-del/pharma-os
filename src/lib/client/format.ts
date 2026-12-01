import type { Locale } from "@/i18n";

const nf = new Map<string, Intl.NumberFormat>();
function numFmt(locale: Locale, opts: Intl.NumberFormatOptions) {
  const key = locale + JSON.stringify(opts);
  if (!nf.has(key)) nf.set(key, new Intl.NumberFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-EG", opts));
  return nf.get(key)!;
}

export function formatMoney(v: unknown, locale: Locale, withCurrency = true) {
  const n = Number(v ?? 0);
  const s = numFmt(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number.isFinite(n) ? n : 0);
  return withCurrency ? (locale === "ar" ? `${s} ج.م` : `EGP ${s}`) : s;
}

export function formatNumber(v: unknown, locale: Locale, digits = 0) {
  return numFmt(locale, { maximumFractionDigits: digits }).format(Number(v ?? 0));
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Dates are stored as UTC timestamps (or date-only); formatted in the configured pattern. */
export function formatDate(v: unknown, pattern = "dd/MM/yyyy", dateOnly = false) {
  if (!v) return "—";
  const d = new Date(v as string);
  if (isNaN(d.getTime())) return "—";
  const [y, m, day] = dateOnly ? [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()] : [d.getFullYear(), d.getMonth() + 1, d.getDate()];
  return pattern.replace("yyyy", String(y)).replace("MM", pad(m)).replace("dd", pad(day));
}

export function formatTime(v: unknown) {
  if (!v) return "—";
  const d = new Date(v as string);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateTime(v: unknown, pattern = "dd/MM/yyyy") {
  if (!v) return "—";
  return `${formatDate(v, pattern)} ${formatTime(v)}`;
}

export function ymd(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
