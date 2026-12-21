/**
 * Canonical origin of this site.
 *
 * In production `SITE_ORIGIN` is required, so Origin checks and Clerk
 * authorized parties never depend on the client-controlled Host header.
 * During development the request origin is accepted as a fallback.
 */
export function configuredSiteOrigin(): string | null {
  const raw = process.env.SITE_ORIGIN?.trim().replace(/\/$/, "");
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin === raw ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Returns the origin that same-origin checks must compare against, or null
 * when it cannot be determined safely (production without a valid
 * `SITE_ORIGIN`). Callers must fail closed on null.
 */
export function siteOrigin(requestUrl: string): string | null {
  const configured = configuredSiteOrigin();
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") return null;
  try {
    return new URL(requestUrl).origin;
  } catch {
    return null;
  }
}
