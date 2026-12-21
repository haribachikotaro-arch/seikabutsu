import {
  allowedRoles,
  getAuthConfig,
  getInviteSessionSecret,
} from "./auth-config";
import { authorizePortalUser } from "./authorization";
import { getClerkSession } from "./clerk-session";
import {
  INVITE_SESSION_COOKIE,
  verifyInviteSessionToken,
} from "./invite-session";
import type { Member } from "./model";

export async function getPortalMember(
  request: Request,
): Promise<Member | null> {
  // Fail closed when the dedicated invite-session key is not configured.
  const inviteSecret = getInviteSessionSecret();
  if (!inviteSecret) return null;

  const session = await getClerkSession(request);
  if (!session) return null;

  const { user, sessionId } = session;
  const access = authorizePortalUser(user, {
    allowedEmailDomains: getAuthConfig().domains,
    allowedRoles: [...allowedRoles],
  });
  if (!access.allowed) return null;

  const cookie = (request.headers.get("cookie") || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(INVITE_SESSION_COOKIE + "="));
  const token = cookie?.slice(INVITE_SESSION_COOKIE.length + 1);
  if (!verifyInviteSessionToken(token, sessionId, inviteSecret)) return null;

  return {
    id: user.id,
    name:
      [user.firstName, user.lastName].filter(Boolean).join(" ") || access.email,
    role: access.role,
  };
}
