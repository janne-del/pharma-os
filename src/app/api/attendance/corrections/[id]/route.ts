import { z } from "zod";
import { api } from "@/server/http";
import { decideCorrection } from "@/server/services/hr";

export const POST = api({ perm: "attendance.approve", schema: z.object({ approve: z.boolean() }) }, async (ctx) => decideCorrection(ctx.params.id, ctx.body.approve, ctx.user));
