import { z } from "zod";
import { api } from "@/server/http";
import { decideAdjustment } from "@/server/services/adjustments";

export const POST = api({ perm: "adjustments.approve", schema: z.object({ approve: z.boolean() }) }, async (ctx) => decideAdjustment(ctx.params.id, ctx.body.approve, ctx.user, ctx.ip));
