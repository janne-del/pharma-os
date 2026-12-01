import { z } from "zod";
import { api } from "@/server/http";
import { closeSession } from "@/server/services/cash";

export const POST = api({ perm: "cash.create", schema: z.object({ counted: z.number().min(0).max(1e9), notes: z.string().max(500).nullish() }) }, async (ctx) => closeSession(ctx.params.id, ctx.body.counted, ctx.body.notes, ctx.user));
