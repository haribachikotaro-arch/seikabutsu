"use client";

import Script from "next/script";
import { useEffect, useRef, useState, type FormEvent } from "react";

type Article = { id: string; title: string; url: string; excerpt: string };
type Message = {
  role: "user" | "assistant";
  content: string;
  articles?: Article[];
  degraded?: boolean;
};
type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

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
function withCitationLinks(text: string, articles: Article[]) {
  return text.split(/(\[\d+\]|\*\*[^*\n]+\*\*)/g).map((piece, i) => {
    const bold = /^\*\*([^*\n]+)\*\*$/.exec(piece)?.[1];
    if (bold) return <strong key={i}>{bold}</strong>;
    const n = /^\[(\d+)\]$/.exec(piece)?.[1];
    const a = n ? articles[Number(n) - 1] : undefined;
    if (!a || !/^https?:\/\//.test(a.url)) return piece;
    return (
      <sup key={i}>
        <a
          href={a.url}
          target="_blank"
          rel="noreferrer"
          title={a.title}
          style={{ textDecoration: "none" }}
        >
          [{n}]
        </a>
      </sup>
    );
  });
}

function AssistantMessage({
  message,
  streaming,
}: {
  message: Message;
  streaming: boolean;
}) {
  const articles = message.articles ?? [];
  const numbers = message.degraded
    ? articles.map((_, index) => index + 1)
    : citedNumbers(message.content, articles.length);
  const sources = numbers.filter((number) =>
    /^https?:\/\//.test(articles[number - 1].url),
  );
  return (
    <div className="chat-answer">
      <div className="chat-answer-label">AI</div>
      <p className="chat-answer-text">
        {message.content ? withCitationLinks(message.content, articles) : "…"}
      </p>
      {!streaming && sources.length > 0 && (
        <div className="chat-sources">
          <div>{message.degraded ? "関連しそうな記事" : "出典"}</div>
          <ol>
            {sources.map((number) => {
              const article = articles[number - 1];
              return (
                <li key={number}>
                  [{number}]{" "}
                  <a
                    href={article.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {article.title}
                  </a>
                  <div className="chat-source-url">{article.url}</div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}

export default function ChatWidget({ nonce }: { nonce?: string }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [inFooter, setInFooter] = useState(false);
  const [input, setInput] = useState("");
  // On touch keyboards Enter inserts a newline; sending is done with the button.
  const [touchInput, setTouchInput] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(pointer: coarse)");
    const update = () => setTouchInput(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const apiUrl = process.env.NEXT_PUBLIC_CHAT_API_URL?.replace(/\/$/, "");
  const challengeRef = useRef<HTMLDivElement>(null);
  const session = useRef<{ token: string; expires: number } | null>(null);
  const [challengeToken, setChallengeToken] = useState("");
  const [error, setError] = useState("");
  const widget = useRef<string | null>(null);
  const [challengeReady, setChallengeReady] = useState(false);
  useEffect(() => {
    if (!open || !challengeReady || !challengeRef.current) return;
    const turnstile = (window as unknown as { turnstile: Turnstile }).turnstile;
    widget.current = turnstile.render(challengeRef.current, {
      sitekey:
        process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
        "1x00000000000000000000AA",
      callback: (token: string) => setChallengeToken(token),
      "expired-callback": () => setChallengeToken(""),
      "error-callback": () => {
        setChallengeToken("");
        setError("認証できませんでした。もう一度お試しください。");
      },
    });
    return () => {
      if (widget.current) turnstile.remove(widget.current);
      widget.current = null;
      setChallengeToken("");
    };
  }, [open, challengeReady]);

  useEffect(() => {
    listRef.current?.scrollTo({
      top: listRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, busy, open, expanded]);

  useEffect(() => {
    if (!expanded) return;
    function restore(event: KeyboardEvent) {
      if (event.key === "Escape") setExpanded(false);
    }
    window.addEventListener("keydown", restore);
    return () => window.removeEventListener("keydown", restore);
  }, [expanded]);

  useEffect(() => {
    let frame: number | null = null;
    const updateFooterState = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        const footer = document.querySelector<HTMLElement>(".site-footer");
        const launcher = launcherRef.current;
        if (!footer || !launcher) return;
        const footerRect = footer.getBoundingClientRect();
        const launcherRect = launcher.getBoundingClientRect();
        const overlaps =
          launcherRect.bottom > footerRect.top &&
          launcherRect.top < footerRect.bottom &&
          launcherRect.right > footerRect.left &&
          launcherRect.left < footerRect.right;
        setInFooter((current) => (current === overlaps ? current : overlaps));
      });
    };
    window.addEventListener("scroll", updateFooterState, { passive: true });
    window.addEventListener("resize", updateFooterState);
    updateFooterState();
    return () => {
      window.removeEventListener("scroll", updateFooterState);
      window.removeEventListener("resize", updateFooterState);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, []);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim();
    if (!content || busy) return;
    const next = [...messages, { role: "user" as const, content }];
    setMessages(next);
    setInput("");
    if (!apiUrl) {
      setMessages([
        ...next,
        {
          role: "assistant",
          content: "この環境ではチャットを利用できません。",
        },
      ]);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!session.current || session.current.expires - Date.now() < 60000) {
        if (!challengeToken) throw new Error("??????????????????");
        const response = await fetch(`${apiUrl}/session`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ turnstileToken: challengeToken }),
        });
        setChallengeToken("");
        if (widget.current)
          (window as unknown as { turnstile: Turnstile }).turnstile.reset(
            widget.current,
          );
        if (!response.ok)
          throw new Error(
            response.status === 429 ? "???????????????" : "?????????????",
          );
        const data = await response.json();
        session.current = {
          token: data.sessionToken,
          expires: Date.parse(data.expiresAt),
        };
      }
      const response = await fetch(`${apiUrl}/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.current.token}`,
        },
        body: JSON.stringify({
          id: "site-chat",
          messages: next.map((message, i) => ({
            id: String(i),
            role: message.role,
            parts: [{ type: "text", text: message.content }],
          })),
        }),
      });
      if (response.status === 401) {
        session.current = null;
        throw new Error("????????????????????");
      }
      if (!response.ok || !response.body)
        throw new Error(
          response.status === 429
            ? "???????????????"
            : "????????????????????????",
        );
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let answer: Message = { role: "assistant", content: "" };
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data: ") || line.trim() === "data: [DONE]")
            continue;
          const part = JSON.parse(line.slice(6));
          if (part.type === "text-delta")
            answer = { ...answer, content: answer.content + part.delta };
          if (part.messageMetadata)
            answer = {
              ...answer,
              degraded: part.messageMetadata.degraded ?? answer.degraded,
            };
          if (part.type === "data-articles")
            answer = { ...answer, articles: part.data };
          if (part.type === "error") throw new Error("???????????????????????");
          setMessages([...next, answer]);
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "送信できませんでした。時間をおいて、もう一度お試しください。");
      setInput(content);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={expanded ? "chat-widget chat-widget-expanded" : "chat-widget"}
    >
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        nonce={nonce}
        onReady={() => setChallengeReady(true)}
      />
      {open && (
        <section className="chat-panel" aria-label="AIチャット">
          <header className="chat-header">
            <div className="chat-brand">
              <div>
                <strong>DataDreamers 相談窓口</strong>
              </div>
            </div>
            <button
              className="chat-expand"
              type="button"
              onClick={() => setExpanded(!expanded)}
              aria-label={expanded ? "全画面を終了" : "全画面表示"}
              title={expanded ? "全画面を終了（Esc）" : "全画面表示"}
            >
              <svg
                viewBox="0 0 24 24"
                width="24"
                height="24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path
                  d={
                    expanded
                      ? "M4 9h5V4m11 5h-5V4M4 15h5v5m11-5h-5v5"
                      : "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"
                  }
                />
              </svg>
            </button>
          </header>
          <div className="chat-messages" ref={listRef} aria-live="polite">
            {messages.length === 0 && (
              <div className="chat-welcome">
                <span className="chat-welcome-icon" aria-hidden="true">
                  ?
                </span>
                <h2>何を知りたいですか？</h2>
                <p>DataDreamersについて、気になることを聞いてください。</p>
                <div className="chat-suggestions">
                  <button
                    type="button"
                    onClick={() => setInput("DataDreamersについて教えて")}
                  >
                    DataDreamersについて
                  </button>
                  <button
                    type="button"
                    onClick={() => setInput("参加方法を教えて")}
                  >
                    参加方法を知りたい
                  </button>
                </div>
              </div>
            )}
            {messages.map((message, i) =>
              message.content.trim() || (!busy && message.articles?.length) ? (
                <div
                  className={`chat-message chat-${message.role}`}
                  key={`${i}-${message.role}`}
                >
                  {message.role === "assistant" ? (
                    <AssistantMessage
                      message={message}
                      streaming={busy && message === messages.at(-1)}
                    />
                  ) : (
                    <span>{message.content}</span>
                  )}
                </div>
              ) : null,
            )}
            {busy &&
              !(
                messages.at(-1)?.role === "assistant" &&
                messages.at(-1)?.content.trim()
              ) && (
                <div className="chat-message chat-assistant">
                  <span
                    className="chat-typing"
                    role="status"
                    aria-label="回答を作成中"
                  >
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              )}
          </div>
          <div ref={challengeRef} className="chat-challenge" />
          {error && (
            <p role="alert" className="chat-error">
              {error}
            </p>
          )}
          <form className="chat-composer" onSubmit={send}>
            <textarea
              maxLength={500}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !touchInput &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder="メッセージを入力..."
              aria-label="メッセージ"
              rows={1}
            />
            <div className="chat-composer-footer">
              <span>
                {touchInput
                  ? "改行で次の行へ・↑ボタンで送信"
                  : "Enterで送信・Shift + Enterで改行"}
              </span>
              <button
                type="submit"
                disabled={!input.trim() || busy}
                aria-label="送信"
              >
                ↑
              </button>
            </div>
          </form>
          <div className="chat-powered">
            AIの回答には誤りが含まれることがあります。大切な情報は元ページもご確認ください。
          </div>
        </section>
      )}
      <button
        ref={launcherRef}
        className={`chat-launcher${open ? " is-open" : ""}${inFooter ? " is-footer" : ""}`}
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={open ? "チャットを閉じる" : "チャットを開く"}
        aria-expanded={open}
      >
        <span className="chat-launcher-glyph" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z" />
            <path d="M8 11h.01M12 11h.01M16 11h.01" />
          </svg>
          <span className="chat-launcher-x">
            <i />
            <i />
          </span>
        </span>
      </button>
    </div>
  );
}
