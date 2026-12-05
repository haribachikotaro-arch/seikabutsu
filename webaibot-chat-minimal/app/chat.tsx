"use client";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useState } from "react";
import { API_URL, clearSession, getSessionToken } from "@/lib/chatSession";
import { useTurnstile } from "@/lib/turnstile";

/** API が返す記事カード */
type ArticleCard = {
  id: string;
  title: string;
  url: string;
  excerpt: string;
  publishedAt: string | null;
  category: string | null;
};

/** metadata と data パーツの型を付けたメッセージ */
type ChatMessage = UIMessage<{ logId: string; model?: string | null; degraded?: boolean }, { articles: ArticleCard[] }>;

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

export function Chat() {
  const { containerRef, getToken } = useTurnstile(SITE_KEY);
  const [input, setInput] = useState("");

  const { messages, sendMessage, status, error, regenerate } = useChat<ChatMessage>({
    transport: new DefaultChatTransport({
      api: `${API_URL}/chat`,
      // 送信のたびに有効なセッションを用意する（期限切れなら Turnstile → /session で取り直す）
      headers: async () => ({ Authorization: `Bearer ${await getSessionToken(getToken)}` }),
    }),
    onError: (e) => {
      if (e.message.includes("invalid_session")) clearSession();
    },
  });

  if (!API_URL || !SITE_KEY) {
    return <p>.env.local に NEXT_PUBLIC_CHAT_API_URL と NEXT_PUBLIC_TURNSTILE_SITE_KEY を設定してください（.env.example を参照）。</p>;
  }

  const busy = status === "submitted" || status === "streaming";

  return (
    <div>
      {messages.map((m) => (
        <div
          key={m.id}
          style={{ margin: "1rem 0", padding: "0.75rem", borderRadius: 8, background: m.role === "user" ? "#eef3ff" : "#f5f5f5" }}
        >
          <strong>{m.role === "user" ? "あなた" : "AI"}</strong>
          {m.role === "user" ? <p style={{ whiteSpace: "pre-wrap" }}>{textOf(m)}</p> : <AssistantMessage message={m} />}
        </div>
      ))}

      {error && (
        <p style={{ color: "#c00" }}>
          エラーが発生しました。 <button onClick={() => regenerate()}>もう一度送る</button>
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim() || busy) return;
          sendMessage({ text: input });
          setInput("");
        }}
        style={{ display: "flex", gap: "0.5rem" }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={500}
          placeholder="例: スポーツ班はどんな活動をしていますか？"
          style={{ flex: 1, padding: "0.5rem" }}
        />
        <button disabled={busy || !input.trim()}>{busy ? "回答中…" : "送信"}</button>
      </form>

      {/* Turnstile（ボット対策）のウィジェット */}
      <div ref={containerRef} style={{ marginTop: "1rem" }} />

      <p style={{ fontSize: "0.8em", color: "#666" }}>
        質問内容は回答の作成のために外部の AI サービスに送信されます。個人情報は入力しないでください。
      </p>
    </div>
  );
}

/** メッセージの文章（text パーツ）をつなげる */
function textOf(m: ChatMessage): string {
  return m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
}

/** 記事カード（data-articles パーツ） */
function articlesOf(m: ChatMessage): ArticleCard[] {
  for (const p of m.parts) if (p.type === "data-articles") return p.data;
  return [];
}

/** 回答中の [1] [2] から、引用された記事の番号を出てきた順に取り出す */
function citedNumbers(text: string, count: number): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/\[(\d+)\]/g)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= count && !out.includes(n)) out.push(n);
  }
  return out;
}

/**
 * 文章中の [n] を出典へのリンク（上付き）にし、**太字** を太字にする。
 * 回答は Markdown で届くことがある。本格的に表示するなら react-markdown などを使う
 */
function withCitationLinks(text: string, articles: ArticleCard[]) {
  return text.split(/(\[\d+\]|\*\*[^*\n]+\*\*)/g).map((piece, i) => {
    const bold = /^\*\*([^*\n]+)\*\*$/.exec(piece)?.[1];
    if (bold) return <strong key={i}>{bold}</strong>;
    const n = /^\[(\d+)\]$/.exec(piece)?.[1];
    const a = n ? articles[Number(n) - 1] : undefined;
    if (!a) return piece;
    return (
      <sup key={i}>
        <a href={a.url} target="_blank" rel="noreferrer" title={a.title} style={{ textDecoration: "none" }}>
          [{n}]
        </a>
      </sup>
    );
  });
}

/**
 * AI の回答。チャット AI のように文章を先に出し、その下に引用した記事の URL を並べる。
 * 引用（[n]）のない記事は出さない。混雑で回答を作れなかったとき（degraded）だけ、関連しそうな記事を全部出す。
 */
function AssistantMessage({ message }: { message: ChatMessage }) {
  const text = textOf(message);
  const articles = articlesOf(message);
  const degraded = message.metadata?.degraded === true;
  const sources = degraded
    ? articles.map((a, i) => ({ n: i + 1, a }))
    : citedNumbers(text, articles.length).map((n) => ({ n, a: articles[n - 1]! }));

  return (
    <div>
      <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.7 }}>{text ? withCitationLinks(text, articles) : "…"}</p>
      {sources.length > 0 && (
        <div style={{ borderTop: "1px solid #ddd", paddingTop: "0.5rem", fontSize: "0.85em" }}>
          <div style={{ color: "#666", marginBottom: "0.25rem" }}>{degraded ? "関連しそうな記事" : "出典"}</div>
          <ol style={{ margin: 0, paddingLeft: 0, listStyle: "none" }}>
            {sources.map(({ n, a }) => (
              <li key={a.id} style={{ marginBottom: "0.25rem" }}>
                <span style={{ color: "#666" }}>[{n}] </span>
                <a href={a.url} target="_blank" rel="noreferrer">
                  {a.title}
                </a>
                <div style={{ color: "#888", wordBreak: "break-all" }}>{a.url}</div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
