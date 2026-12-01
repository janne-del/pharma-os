import { api } from "@/server/http";
import { cashMove, cashMoveInput } from "@/server/services/cash";

export const POST = api({ perm: "cash.create", schema: cashMoveInput }, async (ctx) => cashMove(ctx.params.id, ctx.body, ctx.user));
