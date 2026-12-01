import { z } from "zod";
import { api } from "@/server/http";
import { reviewSession } from "@/server/services/cash";

export const POST = api({ perm: "cash.approve", schema: z.object({ notes: z.string().max(500).nullish() }) }, async (ctx) => reviewSession(ctx.params.id, ctx.user, ctx.body.notes));
