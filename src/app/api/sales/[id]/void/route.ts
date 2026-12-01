import { z } from "zod";
import { api } from "@/server/http";
import { voidSale } from "@/server/services/sales";

export const POST = api({ perm: "sales.void", schema: z.object({ reason: z.string().min(3).max(300) }) }, async (ctx) => voidSale(ctx.params.id, ctx.body.reason, ctx.user, ctx.ip));
