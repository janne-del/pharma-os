"use client";
import { createContext, useCallback, useContext, useMemo } from "react";
import { translator, type Locale } from "@/i18n";
import { formatDate, formatDateTime, formatMoney, formatNumber } from "./format";
import type { AuthUser } from "@/server/auth";
import { ApiError } from "./api";

type Ctx = {
  locale: Locale;
  dir: "rtl" | "ltr";
  t: (key: string, params?: Record<string, unknown>) => string;
  user: AuthUser;
  can: (p: string | string[]) => boolean;
  branchId: string;
  dateFormat: string;
  multiBranch: boolean;
  customersEnabled: boolean;
  pharmacyName: string;
  money: (v: unknown, withCurrency?: boolean) => string;
  num: (v: unknown, digits?: number) => string;
  date: (v: unknown, dateOnly?: boolean) => string;
  dateTime: (v: unknown) => string;
  errorText: (e: unknown) => string;
  name: (o: { name?: string | null; nameAr?: string | null } | null | undefined) => string;
};

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider(props: {
  locale: Locale;
  user: AuthUser;
  branchId: string;
  dateFormat: string;
  multiBranch: boolean;
  customersEnabled: boolean;
  pharmacyName: string;
  children: React.ReactNode;
}) {
  const { locale, user } = props;
  const t = useMemo(() => translator(locale), [locale]);
  const perms = useMemo(() => new Set(user.permissions), [user.permissions]);
  const can = useCallback((p: string | string[]) => (Array.isArray(p) ? p : [p]).some((x) => perms.has(x)), [perms]);
  const value = useMemo<Ctx>(() => ({
    locale,
    dir: locale === "ar" ? "rtl" : "ltr",
    t,
    user,
    can,
    branchId: props.branchId,
    dateFormat: props.dateFormat,
    multiBranch: props.multiBranch,
    customersEnabled: props.customersEnabled,
    pharmacyName: props.pharmacyName,
    money: (v, c = true) => formatMoney(v, locale, c),
    num: (v, d = 0) => formatNumber(v, locale, d),
    date: (v, d = false) => formatDate(v, props.dateFormat, d),
    dateTime: (v) => formatDateTime(v, props.dateFormat),
    errorText: (e) => errorText(e, t),
    name: (o) => (o ? (locale === "ar" ? o.nameAr || o.name || "" : o.name || o.nameAr || "") : ""),
  }), [locale, t, user, can, props.branchId, props.dateFormat, props.multiBranch, props.customersEnabled, props.pharmacyName]);
  return <AppCtx.Provider value={value}>{props.children}</AppCtx.Provider>;
}

export function errorText(e: unknown, t: (k: string, p?: Record<string, unknown>) => string) {
  if (e instanceof ApiError) {
    const key = `errors.${e.code}`;
    const msg = t(key, e.params);
    return msg === key ? t("errors.server_error") : msg;
  }
  return t("errors.server_error");
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}
