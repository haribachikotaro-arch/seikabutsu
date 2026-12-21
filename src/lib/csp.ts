/**
 * Content-Security-Policy for HTML responses.
 *
 * `src/proxy.ts` builds it per request with a fresh nonce (Next.js reads the
 * nonce from the request's CSP header and applies it to its own scripts).
 * `next.config.ts` imports this module too, so a misconfigured Clerk or chat
 * origin fails the build instead of producing a broken policy.
 *
 * Keep this file free of imports: next.config.ts loads it outside the bundler.
 */

function clerkFrontendOrigin(): string {
  const publicKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const origin =
    process.env.CLERK_FRONTEND_ORIGIN ||
    (publicKey
      ? "https://" +
        Buffer.from(publicKey.split("_").slice(2).join("_"), "base64")
          .toString()
          .replace(/\$$/, "")
      : "");
  if (
    origin &&
    (!origin.startsWith("https://") || new URL(origin).origin !== origin)
  )
    throw new Error("CLERK_FRONTEND_ORIGIN must be an HTTPS origin");
  return origin;
}

function chatApiOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_CHAT_API_URL;
  if (!raw) return "";
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw new Error("NEXT_PUBLIC_CHAT_API_URL must be an HTTP(S) URL");
  return url.origin;
}

/** Clerk Frontend API origin (serves clerk-js / @clerk/ui and its API). */
export const CLERK_ORIGIN = clerkFrontendOrigin();
const CHAT_API_ORIGIN = chatApiOrigin();
const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

export function contentSecurityPolicy(nonce: string): string {
  const dev = process.env.NODE_ENV === "development";
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // Only scripts carrying this request's nonce may run; 'strict-dynamic'
    // extends that trust to scripts they insert (Next.js chunks, clerk-js
    // loading @clerk/ui, Turnstile via next/script). Browsers that support
    // 'strict-dynamic' ignore 'self' and the host sources, which remain only
    // as a fallback for older browsers. 'unsafe-eval' is needed by React's
    // dev tooling only.
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(dev ? ["'unsafe-eval'"] : []),
      CLERK_ORIGIN,
      TURNSTILE_ORIGIN,
    ],
    "worker-src": ["'self'", "blob:"],
    // React inline `style` attributes are used throughout the UI.
    "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    "font-src": ["'self'", "https://fonts.gstatic.com"],
    // Eyecatch and body images are arbitrary public HTTPS URLs (microCMS,
    // external hosts), so any HTTPS image source is allowed.
    "img-src": ["'self'", "https:", "data:", "blob:"],
    "connect-src": [
      "'self'",
      CLERK_ORIGIN,
      TURNSTILE_ORIGIN,
      CHAT_API_ORIGIN,
      "https://clerk-telemetry.com",
    ],
    // Work apps are embedded from arbitrary public HTTPS origins; the embed is
    // only rendered for origins on the admin allowlist and always sandboxed.
    "frame-src": ["'self'", TURNSTILE_ORIGIN, "https:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => [name, ...sources.filter(Boolean)].join(" "))
    .join("; ");
}
