"use client";

import { useClerk, useSignUp } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import PasswordInput from "./password-input";

const schoolDomain = "@st.kanazawa-it.ac.jp";

export default function AuthenticationSignup() {
  const router = useRouter();
  const { signUp, fetchStatus } = useSignUp();
  const { signOut } = useClerk();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = fetchStatus === "fetching" || busy;

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    const normalized = email.trim().toLowerCase();
    if (!normalized.endsWith(schoolDomain)) {
      setError("学校のメールアドレスを入力してください。");
      return;
    }
    if (password.length < 8 || password !== confirmation) {
      setError("パスワードは8文字以上で入力し、確認用の欄にも同じものを入力してください。");
      return;
    }

    setBusy(true);
    try {
      if (signUp.status === "complete") await signOut(async () => {});
      const result = await signUp.password({
        emailAddress: normalized,
        password,
      });
      if (result.error) throw new Error("signup_failed");
      const verification = await signUp.verifications.sendEmailCode();
      if (verification.error) throw new Error("verification_failed");
      setVerifying(true);
    } catch {
      setError("登録できませんでした。入力内容を確認して、もう一度お試しください。");
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setBusy(true);
    setError("");
    try {
      const result = await signUp.verifications.verifyEmailCode({
        code: code.trim(),
      });
      if (result.error || signUp.status !== "complete") {
        throw new Error("verification_failed");
      }
      const finalized = await signUp.finalize({
        navigate: ({ session, decorateUrl }) => {
          if (session.currentTask) throw new Error("finalize_task_required");
          const destination = decorateUrl("/studio");
          if (destination.startsWith("/") && !destination.startsWith("//")) {
            router.replace(destination);
          } else {
            window.location.assign(destination);
          }
        },
      });
      if (finalized.error) throw new Error("finalize_failed");
    } catch {
      setError("確認コードが一致しません。メールに届いたコードを確認してください。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="auth-system-card"
      onSubmit={(event) => void (verifying ? verify(event) : register(event))}
    >
      <div className="auth-system-mark">Data Dreamers メンバー</div>
      <h1>{verifying ? "メールを確認する" : "DataDreamersに参加する"}</h1>
      <p>
        {verifying
          ? `${email} に届いた確認コードを入力してください。`
          : "学校メールアドレスで登録します。"}
      </p>
      {!verifying ? (
        <>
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
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>
          <label>
            パスワード（確認）
            <PasswordInput
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>
          <div id="clerk-captcha" />
        </>
      ) : (
        <label>
          確認コード
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            required
          />
        </label>
      )}
      {error && (
        <p className="auth-system-error" role="alert">
          {error}
        </p>
      )}
      <button className="button primary" disabled={pending}>
        {pending
          ? "確認しています…"
          : verifying
            ? "メールを確認する →"
            : "確認コードを送信 →"}
      </button>
    </form>
  );
}
