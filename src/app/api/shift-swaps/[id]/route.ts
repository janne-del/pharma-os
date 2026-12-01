import { z } from "zod";
import { api } from "@/server/http";
import { decideSwap } from "@/server/services/hr";

export const POST = api({ perm: "shifts.approve", schema: z.object({ approve: z.boolean() }) }, async (ctx) => decideSwap(ctx.params.id, ctx.body.approve, ctx.user));
