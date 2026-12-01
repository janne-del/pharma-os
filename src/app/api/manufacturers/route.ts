import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";

export const GET = api({}, async () => prisma.manufacturer.findMany({ orderBy: { name: "asc" } }));
export const POST = api({ perm: ["medicines.create", "medicines.edit"], schema: z.object({ name: z.string().trim().min(1).max(120), country: z.string().max(60).nullish() }) }, async (ctx) => prisma.manufacturer.create({ data: ctx.body }));
