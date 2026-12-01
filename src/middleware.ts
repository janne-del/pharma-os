import { NextResponse, type NextRequest } from "next/server";

// Lightweight gate: real session validation happens server-side (layout + every API route).
const PUBLIC = ["/login", "/forgot-password", "/reset-password", "/api/auth/login", "/api/auth/forgot", "/api/auth/reset", "/api/health", "/api/i18n"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname.startsWith(p)) || pathname.startsWith("/_next") || pathname === "/favicon.ico") return NextResponse.next();
  if (!req.cookies.get("pos_session")) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ ok: false, error: { code: "unauthenticated" } }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
