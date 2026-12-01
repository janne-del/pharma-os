import { api } from "@/server/http";
import { prisma } from "@/lib/db";

export const DELETE = api({ perm: "sales.hold" }, async (ctx) => {
  await prisma.heldCart.deleteMany({ where: { id: ctx.params.id, userId: ctx.user.id } });
  return { ok: true };
});
