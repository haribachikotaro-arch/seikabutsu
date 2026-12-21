import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/lib/csp";
import { configuredSiteOrigin } from "@/lib/site-origin";

// HSTS only when the canonical origin is HTTPS: the site may also be served
// over plain HTTP on a LAN, where the header must not be sent.
const hsts =
  process.env.NODE_ENV === "production" &&
  !!configuredSiteOrigin()?.startsWith("https://");

export default function proxy(request: NextRequest) {
  // Clerk is handled by the client SDK and by explicit token verification in
  // route handlers. This proxy deliberately does not run Clerk's middleware
  // (it would recursively proxy /api/me to the Next dev server); it only adds
  // the per-request security headers.
  const nonce = Buffer.from(
    crypto.getRandomValues(new Uint8Array(16)),
  ).toString("base64");
  const csp = contentSecurityPolicy(nonce);

  // Next.js extracts the nonce from the request's CSP header and applies it to
  // its own scripts; `x-nonce` is read by the root layout for Clerk/next/script.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  if (hsts)
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=63072000; includeSubDomains",
    );
  return response;
}
export const config = {
  matcher: [
    // Every page and API route, but not /_next (framework assets) or files
    // with static extensions (public/ images, fonts, demo HTML).
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico)).*)",
    "/(api)(.*)",
  ],
};
