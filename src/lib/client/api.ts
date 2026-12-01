"use client";

export class ApiError extends Error {
  constructor(public code: string, public status: number, public params?: Record<string, unknown>, public fields?: { path: string; message: string }[]) {
    super(code);
  }
}

function csrf() {
  if (typeof document === "undefined") return "";
  return document.cookie.split("; ").find((c) => c.startsWith("pos_csrf="))?.split("=")[1] ?? "";
}

export async function api<T = unknown>(url: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined ? "POST" : "GET");
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { "content-type": "application/json", ...(method !== "GET" ? { "x-csrf-token": decodeURIComponent(csrf()) } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
      credentials: "same-origin",
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError("network_error", 0);
  }
  if (res.status === 401 && typeof window !== "undefined" && !url.startsWith("/api/auth/login")) {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    const err = json?.error ?? {};
    throw new ApiError(err.code ?? "server_error", res.status, err.params, err.fields);
  }
  return json.data as T;
}

/** Download a server-generated export (csv/xlsx) via the authenticated session. */
export function downloadUrl(url: string, format: "csv" | "xlsx") {
  const u = new URL(url, window.location.origin);
  u.searchParams.set("format", format);
  const a = document.createElement("a");
  a.href = u.toString();
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function qs(params: Record<string, unknown>) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : "";
}
