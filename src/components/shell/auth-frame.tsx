"use client";
import { useMemo, useState } from "react";
import { Cross, Languages } from "lucide-react";
import { translator, type Locale } from "@/i18n";

export function useAuthT(locale: Locale) {
  return useMemo(() => translator(locale), [locale]);
}

export function AuthFrame({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const t = useAuthT(locale);
  const [l] = useState(locale);
  const switchLang = () => {
    document.cookie = `locale=${l === "ar" ? "en" : "ar"}; path=/; max-age=31536000; samesite=lax`;
    window.location.reload();
  };
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-brand-900 via-brand-950 to-[#03201a] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20"><Cross className="h-6 w-6" strokeWidth={2.5} /></div>
          <span className="text-lg font-bold tracking-wide">PHARMA OS</span>
        </div>
        <div className="max-w-md">
          <h2 className="text-3xl font-semibold leading-snug">{t("auth.hero_title")}</h2>
          <p className="mt-4 text-brand-100/80">{t("auth.hero_text")}</p>
        </div>
        <p className="text-xs text-brand-200/60">© {new Date().getFullYear()} PHARMA OS</p>
        <div className="pointer-events-none absolute -bottom-32 -end-32 h-96 w-96 rounded-full bg-brand-500/10 blur-3xl" />
      </div>
      <div className="flex flex-col p-6 sm:p-10">
        <div className="flex justify-end">
          <button onClick={switchLang} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-ink-600 hover:bg-ink-100"><Languages className="h-4 w-4" />{locale === "ar" ? "English" : "العربية"}</button>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function authErrorText(t: (k: string, p?: Record<string, unknown>) => string, code: string, params?: Record<string, unknown>) {
  const key = `errors.${code}`;
  const s = t(key, params);
  return s === key ? t("errors.server_error") : s;
}
