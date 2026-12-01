import { z } from "zod";
import { api } from "@/server/http";
import { transferAction } from "@/server/services/transfers";

const PERM = { approve: "transfers.approve", dispatch: "transfers.manage", receive: "transfers.manage", cancel: "transfers.manage" } as const;
export const POST = api({ perm: ["transfers.approve", "transfers.manage"], schema: z.object({ action: z.enum(["approve", "dispatch", "receive", "cancel"]), received: z.array(z.object({ itemId: z.string(), receivedQuantity: z.number().int().min(0), note: z.string().max(300).nullish() })).optional() }) }, async (ctx) => {
  ctx.require(PERM[ctx.body.action]);
  return transferAction(ctx.params.id, ctx.body.action, ctx.user, ctx.body.received);
});
