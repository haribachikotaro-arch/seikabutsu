"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type Message = { role: "user" | "assistant"; content: string };

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [inFooter, setInFooter] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const apiUrl = process.env.NEXT_PUBLIC_CHAT_API_URL;

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy, open]);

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
        const overlaps = launcherRect.bottom > footerRect.top
          && launcherRect.top < footerRect.bottom
          && launcherRect.right > footerRect.left
          && launcherRect.left < footerRect.right;
        setInFooter((current) => current === overlaps ? current : overlaps);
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
      setMessages([...next, { role: "assistant", content: "チャット機能は現在準備中です。もうしばらくお待ちください。" }]);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next }),
      });
      if (!response.ok) throw new Error("chat request failed");
      const data: { reply?: string; message?: string } = await response.json();
      const reply = data.reply ?? data.message;
      if (!reply) throw new Error("empty chat reply");
      setMessages([...next, { role: "assistant", content: reply }]);
    } catch {
      setMessages([...next, { role: "assistant", content: "回答を取得できませんでした。少し時間をおいて、もう一度お試しください。" }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chat-widget">
      {open && (
        <section className="chat-panel" aria-label="AIチャット">
          <header className="chat-header">
            <div className="chat-brand"><div><strong>DataDreamers 相談窓口</strong><small>お気軽にご質問ください</small></div></div>
          </header>
          <div className="chat-messages" ref={listRef} aria-live="polite">
            {messages.length === 0 && <div className="chat-welcome"><span className="chat-welcome-icon" aria-hidden="true">?</span><h2>ご質問をどうぞ</h2><p>DataDreamersについて、気になることを聞いてください。</p><div className="chat-suggestions"><button type="button" onClick={() => setInput("DataDreamersについて教えて")}>DataDreamersについて</button><button type="button" onClick={() => setInput("参加方法を教えて")}>参加方法を知りたい</button></div></div>}
            {messages.map((message, i) => <div className={`chat-message chat-${message.role}`} key={`${i}-${message.role}`}><span>{message.content}</span></div>)}
            {busy && <div className="chat-message chat-assistant"><span className="chat-typing" aria-label="回答を作成中"><i/><i/><i/></span></div>}
          </div>
          <form className="chat-composer" onSubmit={send}><textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} placeholder="メッセージを入力..." aria-label="メッセージ" rows={1} /><div className="chat-composer-footer"><span>Enterで送信・Shift + Enterで改行</span><button type="submit" disabled={!input.trim() || busy} aria-label="送信">↑</button></div></form>
          <div className="chat-powered">AIアシスタントの回答は誤りを含む場合があります</div>
        </section>
      )}
      <button ref={launcherRef} className={`chat-launcher${open ? " is-open" : ""}${inFooter ? " is-footer" : ""}`} type="button" onClick={() => setOpen(!open)} aria-label={open ? "チャットを閉じる" : "チャットを開く"} aria-expanded={open}>
        <span className="chat-launcher-glyph" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z"/>
            <path d="M8 11h.01M12 11h.01M16 11h.01"/>
          </svg>
          <span className="chat-launcher-x"><i/><i/></span>
        </span>
      </button>
    </div>
  );
}
