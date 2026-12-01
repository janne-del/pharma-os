import { api } from "@/server/http";
import { generatePayroll, payrollGenerateInput } from "@/server/services/hr";

export const POST = api({ perm: "payroll.create", schema: payrollGenerateInput }, async (ctx) => generatePayroll(ctx.body, ctx.user));
