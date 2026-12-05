"use client";
import { useCallback, useEffect, useRef } from "react";

/** Cloudflare Turnstile の JS API（使う部分だけ） */
interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    },
  ): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    if (!script) {
      script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", () => resolve());
    script.addEventListener("error", () => reject(new Error("Turnstile のスクリプトを読み込めません")));
  });
}

/**
 * Turnstile のウィジェットを表示し、「新しいトークンを1つ受け取る」関数を返す。
 * トークンは1回しか使えないので、渡したらウィジェットをリセットして次のトークンを用意する。
 */
export function useTurnstile(siteKey: string) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  const waiters = useRef<Array<(token: string) => void>>([]);

  const resetSoon = useCallback(() => {
    setTimeout(() => {
      if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
    }, 0);
  }, []);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        widgetId.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          callback: (t) => {
            const waiter = waiters.current.shift();
            if (waiter) {
              waiter(t);
              resetSoon();
            } else {
              token.current = t;
            }
          },
          "expired-callback": () => {
            token.current = null;
          },
          "error-callback": () => {
            token.current = null;
          },
        });
      })
      .catch((e) => console.error(e));
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey, resetSoon]);

  const getToken = useCallback(
    () =>
      new Promise<string>((resolve) => {
        const t = token.current;
        if (t) {
          token.current = null;
          resolve(t);
          resetSoon();
        } else {
          // まだ用意できていなければ、ウィジェットが成功するまで待つ
          waiters.current.push(resolve);
        }
      }),
    [resetSoon],
  );

  return { containerRef, getToken };
}
