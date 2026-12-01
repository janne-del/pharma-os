import { NextRequest, NextResponse } from "next/server";
import { ZodError, ZodType, z } from "zod";
import { Prisma } from "@prisma/client";
import { AppError } from "./errors";
import { resolveSession, SESSION_COOKIE, type AuthUser } from "./auth";
import { hasPerm } from "@/lib/permissions";

export type Ctx<B = unknown> = {
  req: NextRequest;
  user: AuthUser;
  sessionId: string;
  branchId: string;
  body: B;
  query: URLSearchParams;
  params: Record<string, string>;
  ip: string | null;
  can: (p: string | string[]) => boolean;
  require: (p: string | string[]) => void;
};

type Opts<S extends ZodType | undefined> = {
  perm?: string | string[]; // any-of
  schema?: S;
  public?: boolean;
};

function jsonSafe(_k: string, v: unknown) {
  return typeof v === "bigint" ? v.toString() : v;
}

export function ok(data: unknown, init?: ResponseInit) {
  return new NextResponse(JSON.stringify({ ok: true, data }, jsonSafe), {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
}

export function fail(status: number, code: string, params?: unknown, fields?: unknown) {
  return NextResponse.json({ ok: false, error: { code, params, fields } }, { status });
}

export function clientIp(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? req.headers.get("x-real-ip") ?? null;
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function handleError(e: unknown) {
  if (e instanceof AppError) return fail(e.status, e.code, e.params);
  if (e instanceof ZodError) {
    return fail(422, "validation", undefined, e.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002") return fail(409, "duplicate", { fields: (e.meta?.target as string[]) ?? [] });
    if (e.code === "P2025") return fail(404, "not_found");
    if (e.code === "P2003") return fail(409, "in_use");
    if (e.code === "P2034") return fail(409, "concurrency_retry");
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (msg.includes("batch_qty_nonneg")) return fail(409, "insufficient_stock");
  console.error("[api] unhandled error:", msg);
  return fail(500, "server_error");
}

/**
 * Wraps a route handler with: session auth, CSRF check on mutations, permission enforcement,
 * zod validation and uniform error responses. Permissions are ALWAYS checked here (server-side).
 */
export function api<S extends ZodType | undefined = undefined>(
  opts: Opts<S>,
  fn: (ctx: Ctx<S extends ZodType ? z.infer<S> : undefined>) => Promise<unknown>,
) {
  return async (req: NextRequest, route: { params: Promise<any> }) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    try {
      const params: Record<string, string> = (route?.params ? await route.params : {}) ?? {};
      const resolved = await resolveSession(req.cookies.get(SESSION_COOKIE)?.value);
      if (!resolved && !opts.public) return fail(401, "unauthenticated");
      if (resolved && MUTATING.has(req.method)) {
        const header = req.headers.get("x-csrf-token");
        if (!header || header !== resolved.session.csrfToken) return fail(403, "csrf");
      }
      const user = resolved?.user as AuthUser;
      const can = (p: string | string[]) => !!user && hasPerm(user.permissions, p);
      if (opts.perm && !can(opts.perm)) return fail(403, "forbidden", { perm: opts.perm });
      let body: unknown = undefined;
      if (MUTATING.has(req.method)) {
        const text = await req.text();
        body = text ? JSON.parse(text) : {};
      }
      if (opts.schema) body = opts.schema.parse(body);
      const ctx = {
        req,
        user,
        sessionId: resolved?.session.id ?? "",
        branchId: resolved?.session.branchId ?? "",
        body,
        query: req.nextUrl.searchParams,
        params,
        ip: clientIp(req),
        can,
        require: (p: string | string[]) => {
          if (!can(p)) throw new AppError("forbidden", 403, { perm: p });
        },
      } as Ctx<S extends ZodType ? z.infer<S> : undefined>;
      const out = await fn(ctx);
      if (out instanceof Response) return out;
      return ok(out);
    } catch (e) {
      return handleError(e);
    }
  };
}

/** Parse ?page=&pageSize=&sort=&dir= */
export function paging(q: URLSearchParams, allowedSort: string[], defaultSort = "createdAt") {
  const page = Math.max(1, Number(q.get("page") ?? 1) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(q.get("pageSize") ?? 25) || 25));
  const sortParam = q.get("sort") ?? defaultSort;
  const sort = allowedSort.includes(sortParam) ? sortParam : defaultSort;
  const dir: "asc" | "desc" = q.get("dir") === "asc" ? "asc" : "desc";
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize, sort, dir, orderBy: { [sort]: dir } };
}

export function paged<T>(rows: T[], total: number, p: { page: number; pageSize: number }) {
  return { rows, total, page: p.page, pageSize: p.pageSize, pages: Math.max(1, Math.ceil(total / p.pageSize)) };
}

/** Date range from ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive). */
export function dateRange(q: URLSearchParams) {
  const from = q.get("from");
  const to = q.get("to");
  const range: { gte?: Date; lt?: Date } = {};
  if (from) range.gte = new Date(`${from}T00:00:00`);
  if (to) {
    const d = new Date(`${to}T00:00:00`);
    d.setDate(d.getDate() + 1);
    range.lt = d;
  }
  return Object.keys(range).length ? range : undefined;
}

// Common zod helpers
export const zId = z.string().min(1).max(64);
export const zMoney = z.coerce.number().finite().min(0).max(1e10);
export const zQty = z.coerce.number().int().positive().max(1_000_000);
export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date");
export const zOptStr = (max = 500) =>
  z
    .string()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === "" ? null : v ?? null));
