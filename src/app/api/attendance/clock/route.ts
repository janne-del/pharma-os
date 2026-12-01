import { z } from "zod";
import { api } from "@/server/http";
import { clock } from "@/server/services/hr";
import { AppError } from "@/server/errors";

/** Self check-in/out (linked employee) or on behalf of another employee with attendance.create. */
export const POST = api({ schema: z.object({ kind: z.enum(["in", "out"]), employeeId: z.string().nullish(), notes: z.string().max(300).nullish() }) }, async (ctx) => {
  const target = ctx.body.employeeId ?? ctx.user.employeeId;
  if (!target) throw new AppError("no_employee_profile", 422);
  if (target !== ctx.user.employeeId) ctx.require("attendance.create");
  return clock(target, ctx.body.kind, ctx.user, ctx.body.notes);
});
