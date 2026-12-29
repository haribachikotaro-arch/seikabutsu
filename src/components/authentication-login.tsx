"use client";

import { useClerk, useSignIn } from "@clerk/nextjs";
import { type FormEvent, useRef, useState } from "react";
import PasswordInput from "./password-input";

const failureMessage = "メールアドレス、パスワード、メンバーコードを確認してください。";

export default function AuthenticationLogin({ onPendingChange }: { onPendingChange: (pending: boolean) => void }) {
  const { signIn, fetchStatus } = useSignIn();
  const clerk = useClerk();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const lock = useRef(false);
  const pending = submitting || fetchStatus === "fetching";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || lock.current) return;
    lock.current = true;
    setSubmitting(true);
    onPendingChange(true);
    setError("");
    let sessionStarted = false;
    let authenticationCompleted = false;

    try {
      if (
        clerk.session ||
        clerk.client?.sessions.some((session) => session.status === "active")
      ) {
        await clerk.signOut(async () => {});
      }

      const passwordResult = await signIn.password({
        emailAddress: email.trim().toLowerCase(),
        password,
      });
      if (passwordResult.error || signIn.status !== "complete") {
        setError(failureMessage);
        return;
      }

      sessionStarted = true;
      const finalizeResult = await signIn.finalize({ navigate: async () => {} });
      if (finalizeResult.error) {
        setError(failureMessage);
        return;
      }

      const response = await fetch("/api/invite/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ code }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!response.ok || result.ok !== true) {
        setError(
          response.status === 401
            ? "ログイン状態を確認できませんでした。もう一度ログインしてください。"
            : response.status === 403
              ? "学校メールの確認が済んでいるか、メンバーコードが正しいか確認してください。"
              : failureMessage,
        );
        return;
      }

      authenticationCompleted = true;
    } catch {
      setError(failureMessage);
    } finally {
      if (sessionStarted && !authenticationCompleted) {
        await clerk.signOut(async () => {}).catch(() => undefined);
      }
      lock.current = false;
      setSubmitting(false);
      onPendingChange(false);
    }
  }

  return (
    <form className="auth-system-card" onSubmit={(event) => void submit(event)}>
      <div className="auth-system-mark">Data Dreamers メンバー</div>
      <h1>メンバーログイン</h1>
      <p>学校メールアドレス、パスワード、メンバーコードを入力してください。</p>
      <label>
        学校メールアドレス
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          required
        />
      </label>
      <label>
        パスワード
        <PasswordInput
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          required
        />
      </label>
      <label>
        メンバーコード
        <PasswordInput
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="one-time-code"
          minLength={8}
          maxLength={128}
          required
        />
      </label>
      {error && (
        <p className="auth-system-error" role="alert">
          {error}
        </p>
      )}
      <button className="button primary" disabled={pending}>
        {pending ? "確認しています…" : "ログイン →"}
      </button>
    </form>
  );
}
