import { randomBytes } from "node:crypto";
import { clerkClient } from "@clerk/nextjs/server";
import type { User } from "@clerk/backend";
import { NextResponse } from "next/server";
import {
  getAuthConfig,
  getInviteSessionSecret,
  isAuthConfigured,
  isInviteCodeConfigured,
} from "@/lib/auth-config";
import { checkSchoolIdentity, readPortalRole } from "@/lib/authorization";
import { authFailure, isSameOrigin } from "@/lib/auth-failure";
import { getClerkSession } from "@/lib/clerk-session";
import {
  createInviteSessionToken,
  INVITE_SESSION_COOKIE,
  INVITE_SESSION_MAX_AGE_SECONDS,
} from "@/lib/invite-session";
import { verifyInviteCode } from "@/lib/invite-code";
import {
  clientIp,
  combineLimitStatus,
  INVITE_FAILURES_KEY,
  inviteIpLimiter,
  inviteLimiter,
  type LimitStatus,
  NOT_LIMITED,
  persistedFailureStatus,
  persistedFailureUpdate,
  readPersistedFailures,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clearInviteCookie(response: NextResponse) {
  response.cookies.set({
    name: INVITE_SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}

function denied(status = 403, headers?: HeadersInit) {
  return clearInviteCookie(authFailure(status, headers));
}

function tooManyAttempts(status: LimitStatus) {
  return denied(429, { "Retry-After": String(status.retryAfterSeconds) });
}

export async function POST(request: Request) {
  try {
    return await verifyInvitation(request);
  } catch {
    return denied();
  }
}

async function verifyInvitation(request: Request) {
  if (!isSameOrigin(request)) return authFailure();
  const inviteSecret = getInviteSessionSecret();
  if (!isAuthConfigured() || !isInviteCodeConfigured() || !inviteSecret)
    return denied(500);

  const session = await getClerkSession(request);
  if (!session) return denied(401);

  const { userId, sessionId, user } = session;
  const now = Date.now();
  const ip = clientIp(request);
  const persisted = readPersistedFailures(user.privateMetadata, now);
  const rateStatus = combineLimitStatus(
    inviteLimiter.status(userId, now),
    ip ? inviteIpLimiter.status(ip, now) : NOT_LIMITED,
    persistedFailureStatus(persisted, now),
  );
  if (rateStatus.limited) return tooManyAttempts(rateStatus);

  // Every attempt counts as a failure until the code is accepted. Recording
  // it synchronously right after the check stops concurrent requests on this
  // instance from all passing the check.
  inviteLimiter.recordFailure(userId, now);
  if (ip) inviteIpLimiter.recordFailure(ip, now);

  // Persist the attempt before checking the code so that restarts and other
  // instances see it. The returned user includes attempts merged in by
  // concurrent requests. If it cannot be stored, deny.
  const client = await clerkClient();
  const attemptId = randomBytes(9).toString("base64url");
  let current: User;
  try {
    current = await client.users.updateUserMetadata(userId, {
      privateMetadata: {
        [INVITE_FAILURES_KEY]: persistedFailureUpdate(
          persisted,
          attemptId,
          now,
        ),
      },
    });
  } catch {
    return denied(503);
  }
  const concurrentStatus = persistedFailureStatus(
    readPersistedFailures(current.privateMetadata, now),
    now,
    { excludeId: attemptId },
  );
  if (concurrentStatus.limited) return tooManyAttempts(concurrentStatus);

  let code: unknown;
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      throw new Error("invalid content type");
    }
    const body = (await request.json()) as { code?: unknown };
    code = body.code;
  } catch {
    return denied();
  }

  if (typeof code !== "string" || code.trim().length < 8 || code.length > 128) {
    return denied();
  }

  const config = getAuthConfig();
  if (current.banned || !checkSchoolIdentity(current, config.domains).valid) {
    return denied();
  }

  if (!verifyInviteCode(code, config.inviteCodeHash)) return denied();

  const role = readPortalRole(current.publicMetadata);
  if (!role && current.publicMetadata?.role != null) return denied();
  // Grant the role (if needed) and clear the recorded attempts in one update.
  await client.users.updateUserMetadata(
    userId,
    role
      ? { privateMetadata: { [INVITE_FAILURES_KEY]: null } }
      : {
          publicMetadata: { role: "editor", inviteVerified: true },
          privateMetadata: {
            inviteVerifiedAt: new Date().toISOString(),
            [INVITE_FAILURES_KEY]: null,
          },
        },
  );

  inviteLimiter.clear(userId);
  // Successes should not use up the shared per-IP budget (e.g. school NAT).
  if (ip) inviteIpLimiter.forgetFailure(ip, now);
  const response = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set({
    name: INVITE_SESSION_COOKIE,
    value: createInviteSessionToken(sessionId, inviteSecret),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: INVITE_SESSION_MAX_AGE_SECONDS,
  });
  return response;
}
