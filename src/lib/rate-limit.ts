import { isIP } from "node:net";

export const INVITE_FAILURE_WINDOW_MS = 15 * 60 * 1000;
export const INVITE_USER_FAILURE_LIMIT = 5;
export const INVITE_IP_FAILURE_LIMIT = 20;
/** Key in the Clerk user's `privateMetadata` holding recent attempts. */
export const INVITE_FAILURES_KEY = "inviteFailures";

export type LimitStatus = { limited: boolean; retryAfterSeconds: number };

export const NOT_LIMITED: LimitStatus = {
  limited: false,
  retryAfterSeconds: 0,
};

/** Timestamps (epoch ms) still inside the window, oldest first. */
export function pruneFailures(
  timestamps: readonly number[],
  now: number,
  windowMs = INVITE_FAILURE_WINDOW_MS,
) {
  return timestamps
    .filter((timestamp) => Number.isFinite(timestamp))
    .map((timestamp) => Math.min(timestamp, now))
    .filter((timestamp) => now - timestamp < windowMs)
    .sort((a, b) => a - b);
}

/**
 * Limit status for failures already pruned with `pruneFailures`. The key
 * stays limited until enough failures leave the window to drop below the
 * maximum.
 */
export function limitStatus(
  failures: readonly number[],
  now: number,
  maximumAttempts: number,
  windowMs = INVITE_FAILURE_WINDOW_MS,
): LimitStatus {
  if (failures.length < maximumAttempts) return NOT_LIMITED;
  const releasedAt = failures[failures.length - maximumAttempts] + windowMs;
  return {
    limited: true,
    retryAfterSeconds: Math.max(1, Math.ceil((releasedAt - now) / 1000)),
  };
}

/** Limited when any layer is limited; waits for the slowest layer. */
export function combineLimitStatus(...statuses: LimitStatus[]): LimitStatus {
  const limited = statuses.filter((status) => status.limited);
  if (limited.length === 0) return NOT_LIMITED;
  return {
    limited: true,
    retryAfterSeconds: Math.max(
      ...limited.map((status) => status.retryAfterSeconds),
    ),
  };
}

type Entry = { failures: number[] };

/**
 * Per-instance limiter. It is only a fast first layer: it resets on restart
 * and is not shared between serverless instances.
 */
export class AttemptLimiter {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly maximumAttempts = INVITE_USER_FAILURE_LIMIT,
    private readonly windowMs = INVITE_FAILURE_WINDOW_MS,
    private readonly maximumKeys = 10_000,
  ) {}

  status(key: string, now = Date.now()) {
    const failures = pruneFailures(
      this.entries.get(key)?.failures ?? [],
      now,
      this.windowMs,
    );
    if (failures.length === 0) this.entries.delete(key);
    else this.entries.set(key, { failures });
    return limitStatus(failures, now, this.maximumAttempts, this.windowMs);
  }

  recordFailure(key: string, now = Date.now()) {
    const current = this.entries.get(key)?.failures ?? [];
    // Re-insert so the least recently failing keys are evicted first.
    this.entries.delete(key);
    this.entries.set(key, { failures: [...current, now] });
    if (this.entries.size > this.maximumKeys) this.sweep(now);
    return this.status(key, now);
  }

  /** Removes one failure recorded at `timestamp`, e.g. a reserved attempt. */
  forgetFailure(key: string, timestamp: number) {
    const current = this.entries.get(key)?.failures ?? [];
    const index = current.indexOf(timestamp);
    if (index < 0) return;
    const failures = current.filter((_, i) => i !== index);
    if (failures.length === 0) this.entries.delete(key);
    else this.entries.set(key, { failures });
  }

  clear(key: string) {
    this.entries.delete(key);
  }

  get size() {
    return this.entries.size;
  }

  // Keeps memory bounded when keys are attacker-chosen (e.g. spoofed IPs).
  private sweep(now: number) {
    for (const [key, entry] of this.entries) {
      if (pruneFailures(entry.failures, now, this.windowMs).length === 0)
        this.entries.delete(key);
    }
    for (const key of this.entries.keys()) {
      if (this.entries.size <= this.maximumKeys) break;
      this.entries.delete(key);
    }
  }
}

declare global {
  var dataDreamersInviteLimiter: AttemptLimiter | undefined;
  var dataDreamersInviteIpLimiter: AttemptLimiter | undefined;
}

export const inviteLimiter =
  globalThis.dataDreamersInviteLimiter ?? new AttemptLimiter();

export const inviteIpLimiter =
  globalThis.dataDreamersInviteIpLimiter ??
  new AttemptLimiter(INVITE_IP_FAILURE_LIMIT);

if (process.env.NODE_ENV !== "production") {
  globalThis.dataDreamersInviteLimiter = inviteLimiter;
  globalThis.dataDreamersInviteIpLimiter = inviteIpLimiter;
}

function normalizeIp(value: string | null | undefined) {
  let ip = (value || "").trim();
  if (!ip || ip.length > 64) return null;
  // Strip "[v6]:port" and "v4:port" forms some proxies send.
  const bracketed = ip.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracketed) ip = bracketed[1];
  else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(ip)) ip = ip.split(":")[0];
  const version = isIP(ip);
  if (version === 4) return ip;
  if (version !== 6) return null;

  const mapped = ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mapped) return mapped[1];
  // One IPv6 client usually controls a whole /64, so limit by that prefix.
  const [head, tail] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = (parts: string[]) =>
    parts.reduce((count, part) => count + (part.includes(".") ? 2 : 1), 0);
  const zeros =
    tail === undefined ? [] : Array(8 - groups(left) - groups(right)).fill("0");
  const prefix = [...left, ...zeros, ...right]
    .slice(0, 4)
    .map((part) => parseInt(part, 16).toString(16));
  return `${prefix.join(":")}::/64`;
}

/**
 * Client IP used as a coarse rate-limit key, or null when unknown.
 *
 * `x-forwarded-for` / `x-real-ip` are only trustworthy when the app runs
 * behind a proxy that sets (overwrites) them. Without such a proxy, or when
 * the proxy appends to a client-supplied `x-forwarded-for`, a client can
 * choose this value, so the per-IP limit is defence in depth only; the
 * persisted per-user limit is the real control.
 */
export function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0];
  return (
    normalizeIp(forwarded) ?? normalizeIp(request.headers.get("x-real-ip"))
  );
}

/** Recent invite attempts persisted in Clerk `privateMetadata`. */
export type PersistedFailures = {
  /** Attempt id and timestamp pairs inside the window, oldest first. */
  entries: Array<[string, number]>;
  /** Stored keys that are expired or invalid and should be removed. */
  stale: string[];
};

/**
 * Reads `privateMetadata.inviteFailures`, an object mapping a random attempt
 * id to its epoch ms timestamp. An object (not an array) is used so that
 * concurrent writes from several instances are merged by Clerk's deep merge
 * instead of overwriting each other.
 */
export function readPersistedFailures(
  metadata: Record<string, unknown> | null | undefined,
  now: number,
  windowMs = INVITE_FAILURE_WINDOW_MS,
): PersistedFailures {
  const raw = metadata?.[INVITE_FAILURES_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return { entries: [], stale: [] };

  const entries: Array<[string, number]> = [];
  const stale: string[] = [];
  for (const [id, value] of Object.entries(raw)) {
    const [timestamp] =
      typeof value === "number" ? pruneFailures([value], now, windowMs) : [];
    if (timestamp === undefined) stale.push(id);
    else entries.push([id, timestamp]);
  }
  entries.sort((a, b) => a[1] - b[1]);
  return { entries, stale };
}

export function persistedFailureStatus(
  failures: PersistedFailures,
  now: number,
  options: { excludeId?: string; maximumAttempts?: number } = {},
) {
  const timestamps = failures.entries
    .filter(([id]) => id !== options.excludeId)
    .map(([, timestamp]) => timestamp);
  return limitStatus(
    timestamps,
    now,
    options.maximumAttempts ?? INVITE_USER_FAILURE_LIMIT,
  );
}

/**
 * Value to write to `privateMetadata.inviteFailures` to record a new attempt.
 * Keeps at most `maximumEntries` recent entries, which is enough to compute
 * the limit exactly, and sets every other known key to null so Clerk deletes
 * it. Known entries are written again so the result is also correct if the
 * field were replaced instead of merged.
 */
export function persistedFailureUpdate(
  failures: PersistedFailures,
  attemptId: string,
  now: number,
  maximumEntries = INVITE_USER_FAILURE_LIMIT,
): Record<string, number | null> {
  const others = failures.entries.filter(([id]) => id !== attemptId);
  const keep = others.slice(Math.max(0, others.length - (maximumEntries - 1)));
  const kept = new Set(keep.map(([id]) => id));
  const update: Record<string, number | null> = {};
  for (const id of failures.stale) update[id] = null;
  for (const [id] of failures.entries) if (!kept.has(id)) update[id] = null;
  for (const [id, timestamp] of keep) update[id] = timestamp;
  update[attemptId] = now;
  return update;
}
