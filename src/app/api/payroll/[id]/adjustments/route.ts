import { api } from "@/server/http";
import { addPayrollAdjustment, payrollAdjInput } from "@/server/services/hr";

export const POST = api({ perm: "payroll.edit", schema: payrollAdjInput }, async (ctx) => addPayrollAdjustment(ctx.params.id, ctx.body, ctx.user));
