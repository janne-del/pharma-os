import { api } from "@/server/http";
import { removePayrollAdjustment } from "@/server/services/hr";

export const DELETE = api({ perm: "payroll.edit" }, async (ctx) => removePayrollAdjustment(ctx.params.id, ctx.params.adjId, ctx.user));
