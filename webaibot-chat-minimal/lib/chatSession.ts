/**
 * チャット API のセッション（30分有効）を管理する。
 * 送信のたびに getSessionToken を呼べば、期限が近いときだけ取り直す。
 */
export const API_URL = (process.env.NEXT_PUBLIC_CHAT_API_URL ?? "").replace(/\/+$/, "");

let session: { token: string; expiresAt: number } | null = null;

export async function getSessionToken(getTurnstileToken: () => Promise<string>): Promise<string> {
  if (session && session.expiresAt - Date.now() > 60_000) return session.token;
  const res = await fetch(`${API_URL}/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ turnstileToken: await getTurnstileToken() }),
  });
  if (!res.ok) throw new Error(`セッションを取得できません（${res.status}）: ${await res.text()}`);
  const data = (await res.json()) as { sessionToken: string; expiresAt: string };
  session = { token: data.sessionToken, expiresAt: Date.parse(data.expiresAt) };
  return session.token;
}

/** 401（invalid_session）を受け取ったときに呼ぶ。次の送信で取り直す */
export function clearSession(): void {
  session = null;
}
