import { api } from "@/server/http";
import { confirmReceipt } from "@/server/services/purchasing";

export const POST = api({ perm: ["purchases.approve", "purchases.create"] }, async (ctx) => confirmReceipt(ctx.params.id, ctx.user, ctx.ip));
