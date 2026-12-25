import Site from "@/components/site";
import { GET as readApi } from "@/app/api/[...path]/route";
import { configuredSiteOrigin } from "@/lib/site-origin";
import { getClerkSession } from "@/lib/clerk-session";
import { getPortalMember } from "@/lib/portal-member";
import { headers } from "next/headers";
import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}) {
  const { path = [] } = await params;
  const demo = !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "";
  const localOrigin = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
    ? `http://${host}`
    : "http://localhost:3000";
  const origin = configuredSiteOrigin() ?? localOrigin;
  const read = async (endpoint: "public" | "me") => {
    const apiHeaders = new Headers();
    const cookie = requestHeaders.get("cookie");
    if (endpoint === "me" && cookie) apiHeaders.set("cookie", cookie);
    const response = await readApi(
      new NextRequest(new URL(`/api/${endpoint}`, origin), { headers: apiHeaders }),
      { params: Promise.resolve({ path: [endpoint] }) },
    );
    return response.ok ? response.json() : undefined;
  };
  const accountRequest = new NextRequest(new URL("/api/me", origin), {
    headers: new Headers(requestHeaders),
  });
  const [initialPublic, session, demoAccount] = await Promise.all([
    read("public"),
    demo ? null : getClerkSession(accountRequest),
    demo ? read("me") : undefined,
  ]);
  const initialMember = session
    ? await getPortalMember(accountRequest, session)
    : demoAccount?.member ?? null;
  return (
    <Site
      path={path}
      demo={demo}
      initialPublic={initialPublic}
      initialMember={initialMember}
      initialSessionId={session?.sessionId ?? null}
      localWrite={
        process.env.NODE_ENV === "development" && !process.env.WORKER_API_URL
      }
    />
  );
}
