import { api } from "@/server/http";
import { dashboard } from "@/server/services/dashboard";
import { resolveRange } from "@/server/services/reports";
import { runAlerts } from "@/server/services/notifications";

export const GET = api({ perm: "dashboard.view" }, async (ctx) => {
  const { start, end } = resolveRange({ from: ctx.query.get("from") ?? undefined, to: ctx.query.get("to") ?? undefined });
  runAlerts().catch((e) => console.error("[alerts]", e)); // throttled background refresh of stock/expiry alerts
  return dashboard(ctx.user, start, end);
});
