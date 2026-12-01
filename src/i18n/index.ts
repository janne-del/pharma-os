import { en } from "./en";
import { ar } from "./ar";

export type Locale = "ar" | "en";
export const LOCALES: Locale[] = ["ar", "en"];
export const dictionaries = { en, ar } as const;

type Dict = { [k: string]: string | Dict };

function flatten(d: Dict, prefix = "", out: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(d)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out[key] = v;
    else flatten(v, key, out);
  }
  return out;
}

const flat = { en: flatten(en as Dict), ar: flatten(ar as Dict) };
export const flatDictionaries = flat;

export function translator(locale: Locale) {
  const d = flat[locale] ?? flat.ar;
  return (key: string, params?: Record<string, unknown>) => {
    let s = d[key] ?? flat.en[key] ?? key;
    if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v ?? ""));
    return s.replace(/\s?\{[a-zA-Z_]+\}/g, "").trim();
  };
}

export const isRtl = (l: Locale) => l === "ar";
