import { clerkClient } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { authFailure, isSameOrigin } from "@/lib/auth-failure";
import { getAuthConfig } from "@/lib/auth-config";
import { checkSchoolIdentity, readPortalRole } from "@/lib/authorization";
import { getPortalMember } from "@/lib/portal-member";

function json(body: object, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return authFailure();
  const admin = await getPortalMember(request);
  if (admin?.role !== "admin") return authFailure();

  const input = await request.json().catch(() => null);
  const { id, operation, confirmedId } = input || {};
  if (
    typeof id !== "string" ||
    !/^user_[a-zA-Z0-9]{1,123}$/.test(id) ||
    (operation !== "preview" && operation !== "apply") ||
    (operation === "apply" && confirmedId !== id)
  ) {
    return json({ message: "対象IDと確認内容を確認してください。" }, 400);
  }
  if (id === admin.id) return authFailure();

  try {
    const client = await clerkClient();
    const target = await client.users.getUser(id);
    const identity = checkSchoolIdentity(target, getAuthConfig().domains);
    if (readPortalRole(target.publicMetadata) !== "editor" || !identity.valid) {
      return json(
        { message: "利用停止の対象は学校メールを確認済みの編集者です。" },
        403,
      );
    }
    if (operation === "preview")
      return json({ email: identity.email, banned: target.banned });
    if (!target.banned) await client.users.banUser(id);
    return json({ ok: true });
  } catch {
    return json(
      {
        message:
          "Clerkで処理を確認できませんでした。ユーザーIDとアカウントの状態を確認してください。",
      },
      502,
    );
  }
}
