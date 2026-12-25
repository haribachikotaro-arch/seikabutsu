import {
  allowedRoles,
  getAuthConfig,
  getInviteSessionSecret,
} from "./auth-config";
import { authorizePortalUser } from "./authorization";
import { getClerkSession, type ClerkSession } from "./clerk-session";
import {
  INVITE_SESSION_COOKIE,
  verifyInviteSessionToken,
} from "./invite-session";
import type { Member } from "./model";
import { storedDisplayName } from "./profile";

export async function getPortalMember(
  request: Request,
  verifiedSession?: ClerkSession,
): Promise<Member | null> {
  // Fail closed when the dedicated invite-session key is not configured.
  const inviteSecret = getInviteSessionSecret();
  if (!inviteSecret) return null;

  const session = verifiedSession ?? await getClerkSession(request);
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
    // Never fall back to the email address: it would be published as the author name.
    name:
      storedDisplayName(user.publicMetadata) ||
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      "メンバー",
    role: access.role,
    imageUrl: user.hasImage ? user.imageUrl : "",
  };
}
