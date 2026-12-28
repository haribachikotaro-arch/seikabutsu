import type { Metadata } from "next";
import { headers } from "next/headers";
import { ClerkProvider } from "@clerk/nextjs";
import ChatWidget from "@/components/chat-widget";
import { AccountAvatarProvider } from "@/components/profile";
import "./globals.css";
import "./design-system.css";
export const metadata: Metadata = {
  title: {
    default: "DataDreamers — 学生がつくったものと、その過程。",
    template: "%s | DataDreamers",
  },
  description:
    "学生ITコミュニティ DataDreamers の制作物と活動記録。つくって、試して、学んだことを公開しています。",
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Per-request CSP nonce set by src/proxy.ts. Reading headers() also keeps
  // every route dynamically rendered, which nonces require.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const body = (
    <html lang="ja" data-scroll-behavior="smooth">
      <body>
        <AccountAvatarProvider>{children}</AccountAvatarProvider>
        <ChatWidget nonce={nonce} />
      </body>
    </html>
  );
  return process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ? (
    <ClerkProvider nonce={nonce}>{body}</ClerkProvider>
  ) : (
    body
  );
}
