"use client";
import { AppProvider } from "@/lib/client/app-context";
import { OverlayProvider } from "@/components/ui/overlay";
import type { AuthUser } from "@/server/auth";
import type { Locale } from "@/i18n";

export type ShellProps = { locale: Locale; user: AuthUser; branchId: string; dateFormat: string; multiBranch: boolean; customersEnabled: boolean; pharmacyName: string };

export function Providers({ children, ...p }: ShellProps & { children: React.ReactNode }) {
  return (
    <AppProvider {...p}>
      <OverlayProvider>{children}</OverlayProvider>
    </AppProvider>
  );
}
