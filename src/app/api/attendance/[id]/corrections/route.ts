import { api } from "@/server/http";
import { correctionInput, requestCorrection } from "@/server/services/hr";

export const POST = api({ perm: ["attendance.edit", "attendance.approve"], schema: correctionInput }, async (ctx) => requestCorrection(ctx.params.id, ctx.body, ctx.user));
