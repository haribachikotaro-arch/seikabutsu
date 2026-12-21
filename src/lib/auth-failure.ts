import { NextResponse } from "next/server";
import { siteOrigin } from "./site-origin";

export function authFailure(status = 403, headers?: HeadersInit) {
  const response = NextResponse.json(
    { ok: false, error: "authentication_failed" },
    { status, headers },
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}

/**
 * True only when the Origin header matches the canonical site origin. The
 * request URL (derived from the Host header) is used only in development;
 * production without a valid SITE_ORIGIN always fails closed.
 */
export function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const expected = siteOrigin(request.url);
  return expected !== null && origin === expected;
}
