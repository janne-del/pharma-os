"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";
import { Bell, ChevronsLeft, ChevronsRight, LogOut, Menu, Search, Languages, UserCircle2, X, Building2, Cross } from "lucide-react";
import { Providers, type ShellProps } from "./providers";
import { useApp } from "@/lib/client/app-context";
import { NAV, ROUTE_PERMS } from "@/lib/nav";
import { api } from "@/lib/client/api";
import { EmptyState } from "@/components/ui/feedback";
import { ShieldOff } from "lucide-react";

export function Shell({ children, branches, ...p }: ShellProps & { children: React.ReactNode; branches: { id: string; name: string; nameAr: string | null }[] }) {
  return (
    <Providers {...p}>
      <Frame branches={branches}>{children}</Frame>
    </Providers>
  );
}

function Logo({ collapsed }: { collapsed?: boolean }) {
  const { pharmacyName } = useApp();
  return (
    <div className="flex items-center gap-2.5 overflow-hidden">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-white shadow-sm"><Cross className="h-5 w-5" strokeWidth={2.5} /></div>
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <p className="text-sm font-bold tracking-wide text-white">PHARMA OS</p>
          <p className="truncate text-[11px] text-brand-200/80">{pharmacyName}</p>
        </div>
      )}
    </div>
  );
}

function Sidebar({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { t, can, multiBranch, customersEnabled } = useApp();
  const pathname = usePathname();
  const [q, setQ] = useState("");
  const groups = useMemo(
    () =>
      NAV.map((g) => ({
        ...g,
        items: g.items.filter((i) => can(i.perm) && (i.feature !== "multiBranch" || multiBranch) && (i.feature !== "customers" || customersEnabled) && (!q || t(`nav.${i.key}`).toLowerCase().includes(q.toLowerCase()))),
      })).filter((g) => g.items.length),
    [can, multiBranch, customersEnabled, q, t],
  );
  return (
    <nav className="flex h-full flex-col" aria-label={t("nav.main")}>
      {!collapsed && (
        <div className="px-3 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-brand-200/60" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("nav.search")} className="h-8 w-full rounded-lg border border-white/10 bg-white/5 ps-8 pe-2 text-xs text-white placeholder:text-brand-200/50 focus:border-brand-400 focus:outline-none" />
          </div>
        </div>
      )}
      <div className="flex-1 space-y-4 overflow-y-auto px-3 pb-4">
        {groups.map((g) => (
          <div key={g.key}>
            {!collapsed && <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-brand-200/50">{t(`navgroup.${g.key}`)}</p>}
            <ul className="space-y-0.5">
              {g.items.map((i) => {
                const active = pathname === i.href || pathname.startsWith(i.href + "/");
                const Icon = i.icon;
                return (
                  <li key={i.href}>
                    <Link href={i.href} onClick={onNavigate} title={collapsed ? t(`nav.${i.key}`) : undefined} aria-current={active ? "page" : undefined}
                      className={clsx("group relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors", active ? "bg-white/10 text-white" : "text-brand-100/75 hover:bg-white/5 hover:text-white", collapsed && "justify-center")}>
                      {active && <span className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-brand-300" />}
                      <Icon className={clsx("h-[18px] w-[18px] shrink-0", active ? "text-brand-300" : "text-brand-200/60 group-hover:text-brand-200")} />
                      {!collapsed && <span className="truncate">{t(`nav.${i.key}`)}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}

function Frame({ children, branches }: { children: React.ReactNode; branches: { id: string; name: string; nameAr: string | null }[] }) {
  const { t, user, locale, can, branchId, multiBranch, name, dir } = useApp();
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [unread, setUnread] = useState(0);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    try { setCollapsed(localStorage.getItem("sidebar") === "1"); } catch {}
  }, []);
  useEffect(() => {
    let alive = true;
    const poll = () => api<{ unread: number }>("/api/notifications/count").then((r) => alive && setUnread(r.unread)).catch(() => {});
    poll();
    const id = setInterval(poll, 60_000);
    return () => { alive = false; clearInterval(id); };
  }, [pathname]);

  const toggle = () => {
    setCollapsed((c) => {
      try { localStorage.setItem("sidebar", c ? "0" : "1"); } catch {}
      return !c;
    });
  };
  const setPref = async (body: Record<string, string>) => {
    await api("/api/auth/preferences", { body });
    router.refresh();
    if (body.locale) window.location.reload();
  };
  const logout = async () => {
    await api("/api/auth/logout", { body: {} }).catch(() => {});
    window.location.href = "/login";
  };
  // Server-enforced anyway; this gives a clear message for direct URL access.
  const routePerm = ROUTE_PERMS.find(([href]) => pathname === href || pathname.startsWith(href + "/"))?.[1];
  const allowed = !routePerm || can(routePerm) || pathname === "/profile";
  const Collapse = (dir === "rtl") !== collapsed ? ChevronsRight : ChevronsLeft;

  return (
    <div className="min-h-screen">
      {/* Desktop sidebar */}
      <aside className={clsx("no-print fixed inset-y-0 start-0 z-40 hidden flex-col bg-gradient-to-b from-brand-950 to-[#04261d] pt-4 transition-[width] duration-200 lg:flex", collapsed ? "w-[72px]" : "w-64")}>
        <div className={clsx("mb-4 flex items-center px-4", collapsed ? "justify-center" : "justify-between")}>
          <Logo collapsed={collapsed} />
        </div>
        <Sidebar collapsed={collapsed} />
        <button onClick={toggle} className="m-3 flex items-center justify-center gap-2 rounded-lg py-2 text-xs text-brand-200/70 hover:bg-white/5 hover:text-white" aria-label={t("nav.collapse")}>
          <Collapse className="h-4 w-4" />
          {!collapsed && t("nav.collapse")}
        </button>
      </aside>
      {/* Mobile drawer */}
      {mobile && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/50" onClick={() => setMobile(false)} />
          <aside className="absolute inset-y-0 start-0 flex w-72 flex-col bg-brand-950 pt-4 animate-in">
            <div className="mb-4 flex items-center justify-between px-4">
              <Logo />
              <button onClick={() => setMobile(false)} className="rounded-lg p-1.5 text-brand-100 hover:bg-white/10" aria-label={t("common.close")}><X className="h-5 w-5" /></button>
            </div>
            <Sidebar collapsed={false} onNavigate={() => setMobile(false)} />
          </aside>
        </div>
      )}
      <div className={clsx("transition-[padding] duration-200", collapsed ? "lg:ps-[72px]" : "lg:ps-64")}>
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-ink-200/70 bg-white/85 px-4 backdrop-blur sm:px-6">
          <button className="rounded-lg p-2 text-ink-600 hover:bg-ink-100 lg:hidden" onClick={() => setMobile(true)} aria-label={t("nav.menu")}><Menu className="h-5 w-5" /></button>
          <div className="flex-1" />
          {multiBranch && branches.length > 1 && (
            <label className="hidden items-center gap-1.5 text-xs text-ink-600 sm:flex">
              <Building2 className="h-4 w-4" />
              <select value={branchId} onChange={(e) => setPref({ branchId: e.target.value })} className="h-8 rounded-md border border-ink-200 bg-white px-2 text-xs" aria-label={t("common.branch")}>
                {branches.map((b) => <option key={b.id} value={b.id}>{name(b)}</option>)}
              </select>
            </label>
          )}
          <button onClick={() => setPref({ locale: locale === "ar" ? "en" : "ar" })} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-ink-600 hover:bg-ink-100" aria-label={t("common.language")}>
            <Languages className="h-4 w-4" />{locale === "ar" ? "English" : "العربية"}
          </button>
          <Link href="/notifications" className="relative rounded-lg p-2 text-ink-600 hover:bg-ink-100" aria-label={t("nav.notifications")}>
            <Bell className="h-5 w-5" />
            {unread > 0 && <span className="absolute -top-0.5 end-0 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[10px] font-semibold leading-[18px] text-white">{unread > 99 ? "99+" : unread}</span>}
          </Link>
          <div className="relative">
            <button onClick={() => setMenu(!menu)} className="flex items-center gap-2 rounded-lg py-1 ps-1 pe-2 hover:bg-ink-100" aria-haspopup="menu" aria-expanded={menu}>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800">{user.displayName.replace(/^\[DEMO\]\s*/, "").charAt(0)}</span>
              <span className="hidden text-start leading-tight sm:block">
                <span className="block max-w-[140px] truncate text-xs font-semibold text-ink-900">{user.displayName}</span>
                <span className="block text-[11px] text-ink-500">{locale === "ar" ? user.roleNameAr : user.roleName}</span>
              </span>
            </button>
            {menu && (
              <div className="absolute end-0 z-40 mt-1 w-52 overflow-hidden rounded-xl border border-ink-200 bg-white py-1 shadow-pop" onMouseLeave={() => setMenu(false)} role="menu">
                <Link href="/profile" onClick={() => setMenu(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-ink-700 hover:bg-ink-50" role="menuitem"><UserCircle2 className="h-4 w-4" />{t("nav.profile")}</Link>
                <button onClick={logout} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-700 hover:bg-red-50" role="menuitem"><LogOut className="h-4 w-4" />{t("auth.logout")}</button>
              </div>
            )}
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
          {allowed ? children : <EmptyState icon={<ShieldOff className="h-5 w-5" />} title={t("errors.forbidden")} description={t("common.no_access_desc")} />}
        </main>
      </div>
    </div>
  );
}
