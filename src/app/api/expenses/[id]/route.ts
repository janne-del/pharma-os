import { z } from "zod";
import { api } from "@/server/http";
import { expenseAction, expenseInput, saveExpense } from "@/server/services/expenses";

export const PUT = api({ perm: "expenses.edit", schema: expenseInput }, async (ctx) => saveExpense(ctx.body, ctx.user, ctx.branchId, ctx.params.id));
const PERM = { submit: "expenses.create", approve: "expenses.approve", reject: "expenses.approve", pay: "expenses.pay" } as const;
export const POST = api({ perm: ["expenses.create", "expenses.approve", "expenses.pay"], schema: z.object({ action: z.enum(["submit", "approve", "reject", "pay"]), reason: z.string().max(300).nullish() }) }, async (ctx) => {
  ctx.require(PERM[ctx.body.action]);
  return expenseAction(ctx.params.id, ctx.body.action, ctx.user, ctx.body.reason);
});
