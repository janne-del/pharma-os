import { api } from "@/server/http";
import { returnToSupplier, supplierReturnInput } from "@/server/services/purchasing";

export const POST = api({ perm: ["expiry.manage", "batches.manage"], schema: supplierReturnInput }, async (ctx) => returnToSupplier(ctx.body, ctx.user, ctx.ip));
