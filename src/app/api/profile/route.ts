import { clerkClient } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { authFailure, isSameOrigin } from "@/lib/auth-failure";
import { getPortalMember } from "@/lib/portal-member";
import {
  displayNameError,
  normalizeDisplayName,
  profileImageError,
} from "@/lib/profile";
import { AttemptLimiter } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

declare global {
  var dataDreamersProfileLimiter: AttemptLimiter | undefined;
}
// Each change counts as an attempt: at most 10 profile updates per 15 minutes.
const profileLimiter =
  globalThis.dataDreamersProfileLimiter ?? new AttemptLimiter(10);
if (process.env.NODE_ENV !== "production")
  globalThis.dataDreamersProfileLimiter = profileLimiter;

function json(body: object, status = 200, headers?: HeadersInit) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

/** Same-origin, fully authorised member (school email + role + secret code), rate limited. */
async function authorise(request: Request) {
  if (!isSameOrigin(request)) return { error: authFailure() };
  const member = await getPortalMember(request);
  if (!member) return { error: authFailure(401) };
  const rate = profileLimiter.status(member.id);
  if (rate.limited)
    return {
      error: json(
        { message: "変更の回数が多すぎます。しばらくしてから再度お試しください。" },
        429,
        { "Retry-After": String(rate.retryAfterSeconds) },
      ),
    };
  profileLimiter.recordFailure(member.id);
  return { member };
}

async function currentMember(request: Request) {
  return json({ member: await getPortalMember(request) });
}

/** Update the display name. Stored in publicMetadata so only the server can write it. */
export async function PATCH(request: Request) {
  const { member, error } = await authorise(request);
  if (error) return error;
  const body = (await request.json().catch(() => null)) as {
    displayName?: unknown;
  } | null;
  const message = displayNameError(body?.displayName);
  if (message) return json({ message, fields: { displayName: message } }, 400);
  try {
    const client = await clerkClient();
    await client.users.updateUserMetadata(member.id, {
      publicMetadata: { displayName: normalizeDisplayName(body?.displayName) },
    });
  } catch {
    return json({ message: "ユーザー名を保存できませんでした。" }, 502);
  }
  return currentMember(request);
}

/** Upload a new profile image (multipart field "file"). */
export async function POST(request: Request) {
  const { member, error } = await authorise(request);
  if (error) return error;
  // Reject oversized bodies before parsing them.
  if (Number(request.headers.get("content-length") || 0) > 3 * 1024 * 1024)
    return json({ message: "画像は2MB以下にしてください。" }, 413);
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const message = await profileImageError(file);
  if (message) return json({ message }, 400);
  try {
    const client = await clerkClient();
    await client.users.updateUserProfileImage(member.id, { file: file as Blob });
  } catch {
    return json({ message: "プロフィール画像を保存できませんでした。" }, 502);
  }
  return currentMember(request);
}

/** Remove the profile image and go back to the default avatar. */
export async function DELETE(request: Request) {
  const { member, error } = await authorise(request);
  if (error) return error;
  try {
    const client = await clerkClient();
    await client.users.deleteUserProfileImage(member.id);
  } catch {
    return json({ message: "プロフィール画像を削除できませんでした。" }, 502);
  }
  return currentMember(request);
}
