import { api } from "@/server/http";
import { REPORTS } from "@/server/services/reports";

export const GET = api({ perm: "reports.view" }, async (ctx) => Object.entries(REPORTS).filter(([, r]) => ctx.can(r.perm)).map(([key, r]) => ({ key, ...r })));
