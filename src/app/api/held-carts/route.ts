import { z } from "zod";
import { Prisma } from "@prisma/client";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { AppError } from "@/server/errors";

export const GET = api({ perm: "sales.hold" }, async (ctx) => prisma.heldCart.findMany({ where: { userId: ctx.user.id, branchId: ctx.branchId }, orderBy: { createdAt: "desc" } }));
export const POST = api({ perm: "sales.hold", schema: z.object({ label: z.string().min(1).max(60), payload: z.object({ items: z.array(z.record(z.unknown())).max(200), customerId: z.string().nullish() }) }) }, async (ctx) => {
  const count = await prisma.heldCart.count({ where: { userId: ctx.user.id } });
  if (count >= 20) throw new AppError("held_cart_limit", 409);
  return prisma.heldCart.create({ data: { userId: ctx.user.id, branchId: ctx.branchId, label: ctx.body.label, payload: ctx.body.payload as Prisma.InputJsonValue } });
});
